import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectStore } from '../server/projects.mjs';

test('project keys are sealed at rest and survive a restart', t=>{
  const dir=mkdtempSync(join(tmpdir(),'widgetcraft-vault-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const directory=join(dir,'projects');
  const store=projectStore(directory);
  const project=store.create('Test','hello',[{name:'test.js',source:''}]);
  const secret='test-value-that-must-not-appear-in-the-project';
  store.setKey(project.id,'TEST_KEY',secret);
  assert.ok(!readFileSync(join(directory,project.id+'.json'),'utf8').includes(secret));
  assert.equal(projectStore(directory).get(project.id).state.keys.TEST_KEY,secret);
  assert.equal(store.list()[0].state,undefined);
  assert.equal(store.list()[0].sealedKeys,undefined);
});
test('a legacy plaintext key migrates on the next project write', t=>{
  const dir=mkdtempSync(join(tmpdir(),'widgetcraft-vault-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const directory=join(dir,'projects');
  const store=projectStore(directory);
  const project=store.create('Test','hello',[{name:'test.js',source:''}]);
  const path=join(directory,project.id+'.json');
  const legacy=JSON.parse(readFileSync(path,'utf8'));
  legacy.state.keys={LEGACY:'test-legacy-plaintext'};
  writeFileSync(path,JSON.stringify(legacy));
  store.rename(project.id,'Renamed');
  assert.equal(store.get(project.id).state.keys.LEGACY,'test-legacy-plaintext');
  assert.ok(!readFileSync(path,'utf8').includes('test-legacy-plaintext'));
});
