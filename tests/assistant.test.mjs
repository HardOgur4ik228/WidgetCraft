import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantRequest,providerParser,streamAssistant} from '../server/assistant.mjs';

test('local models only target the dedicated Ollama loopback endpoint',()=>{
  const result=assistantRequest({provider:'ollama',model:'local',prompt:'Explain this',endpoint:'http://192.168.10.1'});
  assert.equal(result.request.url,'http://127.0.0.1:11434/api/chat');
  assert.equal(result.request.headers.Authorization,undefined);
  assert.throws(()=>assistantRequest({provider:'compatible',model:'local',prompt:'Explain this',endpoint:'http://127.0.0.1:11434/v1'}),/HTTPS/);
});

test('parses split server-sent events and masks a key echoed across chunks',()=>{
  const fragments=[];
  const parser=providerParser('compatible',chunk=>fragments.push(chunk),'fake-private-credential');
  parser.push(Buffer.from('data: {"choices":[{"delta":{"content":"Привет fake-private-"}}]}\n'));
  parser.push(Buffer.from('\ndata: {"choices":[{"delta":{"content":"credential!"}}]}\n\n'));
  parser.push(Buffer.from('data: [DONE]\n\n'));
  parser.end();
  assert.equal(fragments.join(''),'Привет ••••••!');
});

test('accepts NDJSON responses from Ollama',()=>{
  const fragments=[];
  const parser=providerParser('ollama',chunk=>fragments.push(chunk));
  parser.push(Buffer.from('{"message":{"content":"one"},"done":false}\n{"message":{"content":" two"},"done":true}\n'));
  parser.end();
  assert.equal(fragments.join(''),'one two');
});

test('masks repeated-pattern keys regardless of how events are split',()=>{
  const fragments=[];
  const parser=providerParser('ollama',chunk=>fragments.push(chunk),'abab');
  for(const sentence of ['ack: ','ab','ab',' then abab','ab']) parser.push(Buffer.from(JSON.stringify({message:{content:sentence}})+'\n'));
  parser.end();
  assert.equal(fragments.join(''),'ack: •••••• then ••••••ab');
});

test('streams a compatible provider through the broker without sending a project by default',async()=>{
  const output=[];
  await streamAssistant({provider:'compatible',model:'fixture',prompt:'Explain a widget',endpoint:'https://example.com/v1',
    key:'fixture-provider-secret'},{emit:part=>output.push(part),
    broker:async(request,{onChunk})=>{
      assert.equal(request.url,'https://example.com/v1/chat/completions');
      const requestBody=JSON.parse(request.body);
      assert.equal(requestBody.messages.at(-1).content,'Explain a widget');
      assert.equal(requestBody.stream,true);
      onChunk(Buffer.from('data: {"choices":[{"delta":{"content":"Use ListWidget"}}]}\n\n'));
      return {statusCode:200};
    }});
  assert.equal(output.join(''),'Use ListWidget');
});
