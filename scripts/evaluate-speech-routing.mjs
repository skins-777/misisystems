import {readFileSync} from 'node:fs';
import {routeSpeechResult} from '../src/speech-routing.mjs';

const fixture=JSON.parse(readFileSync(new URL('../test/fixtures/speech-routing.json',import.meta.url),'utf8'));
let correct=0;
for(const row of fixture){
  if(routeSpeechResult(row.result)===row.expect) correct++;
}
const speechRouting={total:fixture.length,correct};
console.log(speechRouting);
console.log('GATE '+JSON.stringify({speechRouting}));
if(correct!==fixture.length) process.exitCode=1;