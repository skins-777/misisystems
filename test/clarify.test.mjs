import test from 'node:test';
import assert from 'node:assert/strict';
import {videoDialogue} from '../src/clarify.mjs';
import {desktopActions} from '../src/desktop-actions.mjs';

function conversation(){
  const d=videoDialogue();
  return (text,page='a',window='1',low=false,current=true)=>
    d.respond(text,window,low,async()=>page,()=>current);
}
test('ambiguous video selection only accepts a clear answer on the same page',async()=>{
  const ask=conversation();
  assert.equal(await ask('third'),null);
  for(const args of [['second','b'],['second','a','2'],['cancel'],['second','a','1',true]]){
    assert.ok((await ask('play that one')).message);
    assert.ok((await ask(...args)).message);
  }
  assert.equal((await ask('the third one')).request.index,2);
  assert.equal(await ask('play that one','a','1',false,false),null);
  assert.equal(await ask('first'),null);
  assert.ok((await ask('play it',null)).message);
});
test('only an explicitly taught and completed choice becomes a session shortcut',async()=>{
  const ask=conversation();
  const phrase='play my usual';
  await ask(phrase);
  assert.ok(!(await ask('third')).remember);
  assert.ok((await ask(phrase)).message);
  const reply=await ask('the third one and remember that');
  assert.ok((await ask(phrase)).message);
  reply.remember();
  assert.equal((await ask(phrase,'b')).request.index,2);
  assert.ok((await ask(phrase,null)).message);
  assert.ok((await conversation()(phrase)).message);
  await ask('forget video shortcuts');
  assert.ok((await ask(phrase)).message);
});
test('guarded selection passes the results fingerprint to Windows',async()=>{
  const page='a'.repeat(43)+'=';
  const actions=desktopActions({control:async(_,args,signal,input)=>{
    if(args[0]==='results') return 'results '+page;
    assert.deepEqual(args,['pick','1',page]);
    assert.equal(input,'2');
    return 'changed';
  }});
  assert.equal(await actions.results('1'),page);
  let label;
  await actions.run({kind:'play',index:2,page},s=>label=s,'1');
  assert.match(label,/Window changed/);
});
