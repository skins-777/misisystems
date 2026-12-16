import test from 'node:test';
import assert from 'node:assert/strict';
import { explain,resolveAnswer } from '../src/vision.mjs';
import { buildAsk,native } from '../src/ask-windows.mjs';
import { randomUUID } from 'node:crypto';
import { speechEnd } from '../src/ui/endpoint.mjs';

test('hands-free mode waits through pauses, then ends on silence',()=>{
  const sample=speechEnd(0);
  for(let t=20;t<=2000;t+=20) assert.equal(sample(t,t<400 || t===900 ? .05 : .002),null);
  assert.equal(sample(2060,.001),null);
  assert.equal(sample(2400,.001),'submit');
});
test('silence and isolated clicks cancel without submission',()=>{
  const sample=speechEnd(0);
  for(let t=20;t<6000;t+=20) assert.equal(sample(t,t%600===0 ? .12 : 0),null);
  assert.equal(sample(6000,0),'discard');
});

const frame={x:-1200,y:100,width:800,height:600,jpeg:'fake'};
const reply={file:null,line:null,confidence:.9,explanation:'Download a copy.'};
test('screen edges, negative origins and uncertainty',()=>{
  assert.deepEqual(resolveAnswer({target:{x:1,y:0},reply},frame).point,{x:-401,y:100});
  assert.equal(resolveAnswer({target:null,reply},frame).point,null);
  assert.equal(resolveAnswer({target:{x:.5,y:.5},reply:{...reply,confidence:.4}},frame).point,null);
  assert.throws(()=>resolveAnswer({target:{x:-.1,y:.5},reply},frame));
});
test('cancel after transcription prevents screenshot upload',async()=>{
  const abort=new AbortController();
  let calls=0;
  await assert.rejects(explain({audio:new Uint8Array(50),frame,key:'test',signal:abort.signal,cursor:{x:0,y:0}},
    async()=>{calls++; abort.abort(); return Response.json({text:'Hi'});}),{name:'AbortError'});
  assert.equal(calls,1);
});
test('provider rejects key without echoing sensitive response',async()=>{
  await assert.rejects(explain({key:'test',signal:new AbortController().signal,audio:[]},
    async()=>new Response('private',{status:401})),/rejected the key/);
});
test('Windows credential round trip with an isolated test entry',{skip:process.platform!=='win32'},async()=>{
  await buildAsk();
  const args=[randomUUID()];
  assert.equal(await native('has',args),'');
  await native('save',args,undefined,'synthetic-test-key');
  try {
    assert.equal(await native('has',args),'yes');
    assert.equal(await native('read',args),'synthetic-test-key');
  } finally { await native('remove',args); }
  assert.equal(await native('has',args),'');
});
