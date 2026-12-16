import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {routeSpeechResult} from '../src/speech-routing.mjs';

const fixture=JSON.parse(readFileSync(new URL('./fixtures/speech-routing.json',import.meta.url),'utf8'));

test('committed natural-mode transcripts keep the same action routing',()=>{
  const misses=[];
  for(const row of fixture){
    const routed=routeSpeechResult(row.result);
    if(routed!==row.expect) misses.push({phrase:row.phrase,expect:row.expect,routed,result:row.result});
  }
  assert.equal(misses.length,0,misses.slice(0,4).map(m=>`${m.phrase} => ${m.routed} (wanted ${m.expect})`).join('\n'));
});