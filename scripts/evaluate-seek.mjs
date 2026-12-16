import {isDeepStrictEqual} from 'node:util';
import {cases} from '../test/seek-holdout.mjs';
import {createEncoder} from '../src/intent.mjs';
import {createSeekClassifier,seekCandidate} from '../src/seek-intent.mjs';
import {browserRequest} from '../src/browser-intent.mjs';
import {requestBody} from '../src/navigation.mjs';
const model=await createSeekClassifier(await createEncoder());
let direct=0,correct=0,wrongActions=0,wrongQuestions=0;
for(const {text,expected} of cases){
  const command=requestBody(text);
  const parsed=browserRequest(command);
  const action=parsed?.kind==='seek'?parsed:null;
  const proposal=!parsed && seekCandidate(command);
  const result=action || (proposal && await model(proposal.text)?proposal.request:null);
  if(isDeepStrictEqual(action,expected)) direct++;
  if(isDeepStrictEqual(result,expected)) correct++;
  else{
    if(action) wrongActions++;
    else if(result) wrongQuestions++;
    console.log(text,expected,'=>',result);
  }
}
const seek={total:cases.length,direct,correct,wrongActions,wrongQuestions};
console.log(seek);
console.log('GATE '+JSON.stringify({seek}));
if(wrongActions || correct<direct) process.exitCode=1;
