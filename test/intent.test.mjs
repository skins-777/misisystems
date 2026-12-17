import test from 'node:test';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { mediaRequest } from '../src/voice-actions.mjs';
import { createInterpreter } from '../src/intent.mjs';

test('YouTube commands require explicit verbs and constrain searches and indexes',()=>{
  assert.deepEqual(mediaRequest('Mochi can you open YouTube?'),{kind:'open'});
  assert.deepEqual(mediaRequest('Miso can you open YouTube?'),{kind:'open'});
  assert.deepEqual(mediaRequest('could you search for pew die pie',true),{kind:'search',query:'PewDiePie'});
  assert.deepEqual(mediaRequest('look up jazz on youtube'),{kind:'search',query:'jazz'});
  assert.deepEqual(mediaRequest('click the third video',true),{kind:'play',index:2});
  assert.deepEqual(mediaRequest('please play the second one',true),{kind:'play',index:1});
  for(const phrase of ['click the third video','search for jazz']) assert.equal(mediaRequest(phrase),null);
  for(const phrase of ['please do not play the third video','click the ad','click video 14','open my files','i like youtube','open youtube and search for stuff']) assert.equal(mediaRequest(phrase,true),null);
});
test('MiniLM generalizes spoken requests and rejects noncommands',{skip:!existsSync(new URL('../out/minilm/model.onnx',import.meta.url))},async()=>{
  const predict=await createInterpreter();
  const times=[];
  for(const [text,action] of Object.entries({
    'can you scoot over a little':'away','you are covering the button':'away',
    'show me a little twirl':'spin','could you go chill in the corner':'away',
    'hop up for me':'jump','do a happy dance':'dance','come closer to the pointer':'come',
    'how is it going':'curious','please do not jump':'unknown','i love dancing':'unknown',
    'please stay where you are':'unknown','tell me about the weather':'unknown',
    'move this window':'unknown','hey can you give me some room':'away'
  })){
    const start=performance.now();
    const result=await predict(text);
    times.push(performance.now()-start);
    assert.equal(result.action,action,text);
  }
  console.log('Warm MiniLM median ms',times.sort((a,b)=>a-b)[7].toFixed(1));
});
