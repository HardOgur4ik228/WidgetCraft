import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectStore } from '../server/projects.mjs';
import { runScript } from '../server/run.mjs';
import { adapters,makeTransfer,revokeTransfer } from '../server/transfer.mjs';
import { templates } from '../shared/templates.mjs';

test('local projects survive reopening with file history and separate duplicate state', t => {
  const directory=mkdtempSync(join(tmpdir(),'scriptable-studio-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const store=projectStore(directory);
  const project=store.create('My project','hello',[{name:'first',source:'1'}]);
  const first=project.files[0];
  store.updateFile(project.id,first.id,{source:'2',name:'renamed'});
  store.addFile(project.id,'second.js','3');
  store.setKey(project.id,'API_KEY','local-only');
  const reopened=projectStore(directory);
  const [saved]=reopened.list();
  assert.equal(saved.files[0].name,'renamed.js');
  assert.equal(saved.files[0].history[0].source,'1');
  assert.equal(saved.files[1].source,'3');
  assert.equal(saved.state,undefined);
  const copy=reopened.duplicate(saved.id);
  assert.notEqual(copy.files[0].id,first.id);
  assert.equal(copy.files[0].source,'2');
  assert.deepEqual(reopened.get(copy.id).state.keys,{});
  reopened.remove(saved.id);
  assert.deepEqual(reopened.list().map(p=>p.id),[copy.id]);
});

test('broker rejects local destinations and reports the failure in Network', async () => {
  const result=await runScript({source:"await new Request('http://127.0.0.1/').loadString();"});
  assert.match(result.error.message,/Private, local and reserved/);
  assert.equal(result.network[0].status,null);
});

test('scrubs temporaries removed from Keychain and values in JSON response fields', async () => {
  const result=await runScript({
    source:"Keychain.set('secret','temporary-value'); console.log(Keychain.get('secret')); Keychain.remove('secret'); const data = await new Request('https://example.com').loadJSON(); console.log(data.password, data.nested.refresh_token);",
    request:async()=>({statusCode:200,headers:{'Set-Cookie':'session=private-cookie'},text:'{"password":"secret with spaces","nested":{"refresh_token":"private-token"}}'})
  });
  assert.equal(result.error,null);
  assert.match(result.logs[0].text,/••••••/);
  const output=JSON.stringify([result.network,result.logs]);
  for(const secret of ['secret with spaces','private-cookie','private-token']) assert.ok(!output.includes(secret));
});

test('all bundled templates produce widgets with no network in Demo Mode', async () => {
  for(const template of templates) {
    const result=await runScript({source:template.source,demo:true,request:()=>{throw new Error('Demo unexpectedly used HTTP');}});
    assert.equal(result.error,null,template.name);
    assert.ok(result.widget?.children?.length,template.name);
    assert.equal(result.network.length,0,template.name);
  }
});

test('real-data templates wait for their own inputs instead of using demo values', async () => {
  const ids=new Set(['cs2','steam','pc','codex','school']);
  for(const template of templates.filter(t=>ids.has(t.id))) {
    const result=await runScript({source:template.source});
    assert.equal(result.error,null,template.name);
    assert.equal(result.network.length,0,template.name);
    assert.match(result.widget.children.filter(n=>n.type==='text').at(-1).text,/^(?:Set|Enable|Add) /,template.name);
  }
});

test('LAN transfer delivers one copy of the exact source and rejects reuse', async t => {
  const adapter=adapters()[0];
  if(!adapter) return t.skip('No private IPv4 LAN adapter');
  const item=await makeTransfer({name:'widget.js',source:'// widget\n',address:adapter.address});
  t.after(()=>revokeTransfer(item.token));
  assert.ok(item.expires-Date.now()<=300000 && item.expires>Date.now());
  assert.match(item.qr,/^data:image\/png;base64,/);
  const head=await fetch(item.url,{method:'HEAD',signal:AbortSignal.timeout(2500)});
  assert.equal(head.status,200);
  const response=await fetch(item.url,{signal:AbortSignal.timeout(2500)});
  assert.equal(response.status,200);
  assert.equal(await response.text(),'// widget\n');
  const second=await fetch(item.url,{signal:AbortSignal.timeout(2500)});
  assert.equal(second.status,410);
});

