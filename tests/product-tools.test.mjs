import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startStudioServer} from '../server/index.mjs';

async function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'widgetcraft-tools-'));
  const {server,url}=await startStudioServer({port:0,dataDir:dir});
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    rmSync(dir,{recursive:true,force:true});
  });
  return {dir,request:(path,method='GET',body)=>fetch(url+'/api'+path,{
    method,headers:body===undefined?{}:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)
  })};
}

test('project archives contain only portable data and reject credentials embedded in source',async t=>{
  const {request}=await fixture(t);
  const p=await (await request('/projects','POST',{name:'Archive',file:{name:'hello.js',source:'console.log(5)'}})).json();
  const key='private-test-vault-value';
  assert.equal((await request('/projects/'+p.id+'/keys','PUT',{key:'TEST',value:key})).status,200);
  const exported=await (await request('/tools/project/export/'+p.id)).json();
  assert.deepEqual(exported,{format:'widgetcraft-project',version:1,name:'Archive',files:[{name:'hello.js',source:'console.log(5)'}]});
  const imported=await (await request('/tools/project/import','POST',exported)).json();
  assert.notEqual(imported.id,p.id);
  assert.equal(imported.files[0].source,exported.files[0].source);
  await request('/projects/'+p.id+'/files/'+p.files[0].id,'PATCH',{source:JSON.stringify(key)});
  assert.equal((await request('/tools/project/export/'+p.id)).status,400);
});

test('assistant key endpoints expose scope names and seal the values',async t=>{
  const {dir,request}=await fixture(t);
  const credential='ephemeral-provider-credential';
  const scope={provider:'compatible',endpoint:'https://example.com/v1'};
  const response=await request('/tools/assistant/keys','PUT',{...scope,key:credential});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),['compatible:https://example.com']);
  assert.ok(!readFileSync(join(dir,'.assistant'),'utf8').includes(credential));
  assert.deepEqual(await (await request('/tools/assistant/keys','PUT',{...scope,key:null})).json(),[]);
});

test('an opted-in matching mock is labeled and gives the widget its explicit JSON',async t=>{
  const {request}=await fixture(t);
  const p=await (await request('/projects','POST',{name:'Mock fixture'})).json();
  const url='https://example.invalid/widget.json';
  const source='const w = new ListWidget();const r = new Request('+JSON.stringify(url)+');w.addText((await r.loadJSON()).label);Script.setWidget(w);';
  const result=await (await request('/run','POST',{projectId:p.id,fileId:p.files[0].id,source,
    mock:{enabled:true,url,status:201,body:'{"label":"Fixture response"}'}})).json();
  assert.equal(result.error,null);
  assert.equal(result.widget.children[0].text,'Fixture response');
  assert.equal(result.network[0].status,201);
  assert.equal(result.network[0].mock,true);
});
