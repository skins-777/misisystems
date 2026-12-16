import {writeFile} from 'node:fs/promises';
import {createEncoder} from '../src/intent.mjs';

// Multiclass softmax over frozen MiniLM embeddings. No user recordings.
const labels=['account','circle','other','tab','seek'];
const data=[];
for(const [y,subjects] of [
  [0,['my account','the profile picture','my avatar','the user icon','account selector','my login','the profile for me','my personal profile','account in the middle','that profile on the right']],
  [1,['the black circle','a dark round button','that black dot','round black icon','the charcoal disk','the small dark circle','that black ball','dark circular shape','black circle on the left','the black round one']]
]){
  for(const subject of subjects) for(const verb of ['click on','please select','could you hit','press','i meant','take me to','tap','can you pick out']){
    data.push({text:verb+' '+subject,y});
  }
}
for(const subject of ['the red square','the next tab','the next result','the search bar','a blue circle','the login form','the play button','the black rectangle','the menu','a song']){
  for(const verb of ['click','show me','choose','can you open']) data.push({text:verb+' '+subject,y:2});
}
for(const text of ['turn in a circle','spin around','do a twirl','do a spin','jump up','dance for me','move over','come here','go away','turn around','hello','move top right','move to the middle','look at me','stop listening','move in a circle','circle around me','do a little spin','you are blocking the screen','go to sleep','the page is spinning','i like my account','what is my profile','i see a black circle','is that my account','the circle is black','do not click that','do not click my account','delete my profile','switch to another user','close my account','please rotate','tell me a joke','scroll up','click search','explain this change','type my name','play a video','thank you','go left']) data.push({text,y:2});
for(const [y,phrases] of [
  [0,['get to my account','open my personal account','point out my profile','tap the avatar in the center','look for my login picture','where is the account chooser','pick my account in the middle of the screen','bring up the profile menu','show my account icon','use my user picture']],
  [1,['point at the black circle','point at the dark circle in the middle','hit that dark round thing on screen','touch the small black dot','find the circular black symbol','pick out the charcoal disk','use the dark round control','select the black spot near the top','go for that black disc','find me the round dark button']],
  [3,['open another chrome tab','make a new tab','open a blank tab','get me a fresh tab','add a tab up top','create one more browser tab','give me a clean tab','open up a new browser tab','bring up a new tab in chrome','start a new tab','open a new job in google chrome','open another tap in chrome','launch a fresh page in a new tab','click the little plus sign','press plus in the tab bar','touch the plus at the top','hit that plus side up there','click the addition sign at the top','use the plus icon next to the tabs','tap the plus symbol','select the new tab button','show me the plus on the top bar','pull up another blank page in chrome','start a fresh browser page','click on the little cross to add a tab','pop open another tab for me','open a blank chrome page','push the plus button up top','click the button to add another tab','get another tab going']],
  [4,['skip to two minutes in the video','fast forward thirty seconds','move the video back ten seconds','jump to one twenty three','rewind the video','seek to a timestamp','skip ahead','go to the start of this video','move the playhead','jump ahead in this clip','take me to the five minute mark','skip to a different time','move ahead by a minute','seek to the middle of the clip','skip forward about a minute','move to another part of the video','rewind to the beginning','go back a few seconds','skip to an earlier part','fast forward in the video']],
  [2,['close the new tab','what is a new tab','read the title of this tab','do not open a new tab','switch to my second tab','go back to the previous tab','next tab','open a new window','move the tab','open a new file','find me a new job','what is two plus two','increase volume','turn the volume up','zoom in','add an account','what time is it','what is this video about','open youtube','play another video','skip the ad','skip this song','skip to the next video','show the next video','pause the video','start the first video','tell me the duration','play some music','open chrome','what is that black circle','change my profile name','delete the current account','search for jobs','do a spin','look to the right','go to the top','spin in a circle','press the minus button','show me the page','scroll down']]
]){
  for(const phrase of phrases){
    for(const prefix of ['','can you ','hey could you please ','would you ','i want you to ','please just ','can you go ahead and ','i need you to ']) data.push({text:prefix+phrase,y});
  }
}
const encode=await createEncoder();
const xs=[];
for(let i=0;i<data.length;i+=8) xs.push(...await encode(data.slice(i,i+8).map(r=>r.text)));
const weights=labels.map(()=>new Float64Array(xs[0].length));
const bias=labels.map(()=>0);
for(let epoch=0;epoch<150;epoch++){
  for(let j=0;j<data.length;j++){
    const i=(j*47+epoch)%data.length,x=xs[i];
    const logits=weights.map((w,k)=>Math.exp(w.reduce((a,v,d)=>a+v*x[d],bias[k])));
    const sum=logits.reduce((a,b)=>a+b);
    weights.forEach((w,k)=>{
      const e=(Number(data[i].y===k)-logits[k]/sum)*.12;
      bias[k]+=e;
      for(let d=0;d<w.length;d++) w[d]=w[d]*.99998+e*x[d];
    });
  }
}
await writeFile(new URL('../src/target-head.json',import.meta.url),JSON.stringify({
  examples:data.length,labels,bias,weights:weights.map(w=>Array.from(w,v=>+v.toFixed(6)))
})+'\n');
console.log('Training complete',data.length,'examples');
