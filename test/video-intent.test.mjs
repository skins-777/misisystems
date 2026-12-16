import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createEncoder} from '../src/intent.mjs';
import {videoCandidate,createResultClassifier} from '../src/result-intent.mjs';

test('held-out video references and counterexamples',{skip:!existsSync(new URL('../out/minilm/model.onnx',import.meta.url))},async()=>{
  const accept=await createResultClassifier(await createEncoder());
  const misses=[];
  const check=async (phrase,expected)=>{
    const slot=videoCandidate(phrase,true);
    const actual=slot && await accept(slot.text)?slot.index:null;
    if(expected!==actual) misses.push({phrase,expected,actual});
  };
  for(const [phrase,position] of [
    ['click on the first video',0],['click the top video',0],['can you play that first one',0],
    ['open up the second video please',1],['put the second one on for me',1],
    ['please play the third result for me',2],['could you click on number three',2],
    ['pick the fourth one down',3],['start video number four',3],
    ['go with the sixth one please',5],['show me the seventh clip',6],
    ['let’s watch the eighth video',7],['tap on the ninth video',8],
    ['would you play the tenth result',9],['mochi click on the first video',0],
    ['play the first video that comes up',0]
  ]) await check(phrase,position);
  for(const phrase of ['do not click the first video','the first one was funny','what is the first video',
    'click the first ad','play the second or third one','open the second tab','show me the first comment',
    'i watched the first one','type click the first video','click on the eleventh video',
    'play the first game','open the second message','show the first video description',
    'skip the first one','tell me about the first result','turn the first one off']) await check(phrase,null);
  console.log('Held-out requests and controls',32-misses.length,'/ 32');
  assert.deepEqual(misses,[]);
});
