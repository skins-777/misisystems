import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seekCandidate} from '../src/seek-intent.mjs';
import {createSeekClassifier} from '../src/seek-intent.mjs';
import {createEncoder} from '../src/intent.mjs';

test('seek candidates retain only explicit valid direction and time',()=>{
  assert.deepEqual(seekCandidate('put the playhead to two minutes thirty seconds')?.request,{kind:'seek',seconds:150,relative:false});
  assert.deepEqual(seekCandidate('move backward thirty seconds')?.request,{kind:'seek',seconds:-30,relative:true});
  assert.deepEqual(seekCandidate('go forward ten seconds')?.request,{kind:'seek',seconds:10,relative:true});
  for(const s of ['do not go to 2:30','go to 2:99','go back 20 seconds or 30 seconds','write go to 2:30','move somewhere','jump to 90:99']){
    assert.equal(seekCandidate(s),null,s);
  }
});

test('seek intent model separates held-out commands from observations',async()=>{
  const classify=await createSeekClassifier(await createEncoder());
  for(const [phrase,expected] of [
    ['set the timeline to 2:30',true],['put playback to 2:30',true],
    ['take this video to 2:30',true],['can you advance forward thirty seconds',true],
    ['could you move the playhead to two minutes thirty seconds',true],
    ['i was listening to 2:30',false],['what happened at 2:30',false],
    ['the video reached to 2:30',false]
  ]){
    const candidate=seekCandidate(phrase);
    assert.ok(candidate,phrase);
    assert.equal(await classify(candidate.text),expected,phrase);
  }
});
