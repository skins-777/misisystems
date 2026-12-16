import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createEncoder} from '../src/intent.mjs';
import {siteRequest,siteSuggestion,suggestTab} from '../src/navigation.mjs';
import {desktopRequest} from '../src/voice-actions.mjs';

const head=JSON.parse(await readFile(new URL('../src/navigation-head.json',import.meta.url),'utf8'));
const answers=process.argv.slice(2);
const expected=['open','open','open','google',null];
assert.equal(answers.length,expected.length);
let encode;
const outcomes=[];
for(const [i,answer] of answers.entries()){
  const [,mode,text]=/^(speech|unclear|alternative) (.+)$/.exec(answer)??[];
  assert.ok(text,answer);
  let direct=siteRequest(text);
  let confirm=mode!=='speech';
  if(!direct){
    assert.equal(desktopRequest(text,true),null,answer);
    const proposal=siteSuggestion(text);
    if(proposal){
      encode??=await createEncoder();
      if(suggestTab(head,proposal.text,(await encode([proposal.text]))[0])){
        direct=proposal.request;
        confirm=true;
      }
    }
  }
  assert.deepEqual(direct,expected[i]?{kind:expected[i],newTab:true}:null,answer);
  outcomes.push(!direct?'ignored':confirm?'ask':'open');
}
console.log(outcomes.join(' | '));
