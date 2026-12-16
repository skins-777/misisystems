import {fitBinary} from './fit-binary.mjs';
import {writeFile} from 'node:fs/promises';
import {createEncoder} from '../src/intent.mjs';
import {videoCandidate} from '../src/result-intent.mjs';

// No recordings or telemetry. Templates generate labeled examples for a linear
// classification head over frozen, normalized English MiniLM embeddings.
const pos=[
  'play the # video','click on the # result','open the # clip','select the # item',
  'watch the # video on youtube','put on the # one','pick the # video for me',
  'start the # one in the list','lets watch the # result','take me to the # video',
  'choose the # thumbnail','show the # video','click the # one on the page',
  'tap the # result','load the # video from the top','i want to watch the # one',
  'pull up the # video','hit the # video in the search results',
  'would you mind playing the # video','let me see the # clip','bring up the # result',
  'go with the # item','go to the # one','start playing the # video',
  'play video number @','open result @','select video @','put on number @'
];
const neg=[
  'i liked the # video','when was the # video uploaded','is the # one good',
  'close the # video','why did you play the # one','the # video is playing',
  'pause the # video','read the # video title','play the # song',
  'click the # ad','click the # button','open the # tab','open the # message',
  'select the # file','i do not want the # video','show the # video description',
  'tell me about the # clip','go to the # chapter','play the # game',
  'show the # comment','give me the # video duration','show me the # channel name',
  'look for the # video','take the # video off the list','click number @ on the keypad',
  'go to page @','put the # video in my queue','show the # video details'
];
const data=[];
for(const [templates,y] of [[pos,1],[neg,0]]){
  for(const template of templates){
    for(const [rank,num,prefix] of [['first','one',''],['third','three','can you '],['fifth','five','please '],['tenth','ten','could you ']]){
      const raw=prefix+template.replace('#',rank).replace('@',num);
      data.push({text:videoCandidate(raw,true)?.text??raw,y});
    }
  }
}
const encode=await createEncoder();
const head=await fitBinary(encode,data);
await writeFile(new URL('../src/video-head.json',import.meta.url),JSON.stringify(head)+'\n');
console.log('Trained local video intent classifier',data.length,'examples',head.weights.length,'features');
