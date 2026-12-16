import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createEncoder} from '../src/intent.mjs';
import {createTargetModel} from '../src/screen-intent.mjs';
import {siteSuggestion,suggestTab} from '../src/navigation.mjs';
import {desktopRequest} from '../src/voice-actions.mjs';
import {fitBinary} from './fit-binary.mjs';
import {simulateTabs} from './simulate-tabs.mjs';

// The model only decides whether to ask a question. The destination has
// already been extracted and replaced by "site" so names cannot be learned.
const positive=[
  'pop a site tab open','load site in another tab','get a site page going',
  'pull site up in a tab','put site in a fresh tab','start a browser tab for site',
  'set up a tab with site','give me site in a new tab','make another tab with site',
  'open a tab over at site','bring up site in a browser tab','get site onto a new page',
  'launch a new site tab','get me a tab for site','add a tab showing site',
  'create a separate tab for site','get a new tab going for site','start up a site tab',
  'have site open in its own tab','put a new site tab up','bring me a fresh tab for site',
  'open the site page in another tab','open a site tab','open site in a tab'
];
const negative=[
  'i opened a site tab','there is a new site tab','that site tab is open',
  'is my site tab open','is there a tab with site','the site page looks broken',
  'tell me about the site tab','move my site tab','mute the site tab',
  'i see a site tab','where is the site tab','which tab has site',
  'do i have site in a tab','site has a new page','i like this site tab',
  'reload that site tab','read the site page','i have another site tab open',
  'the site tab was opened','is site in my browser','my site tab is stuck',
  'pin the site tab','look at the site page','can i drag the site tab'
];
const data=[];
for(const [y,templates] of [[1,positive],[0,negative]]){
  for(const text of templates) for(const suffix of ['',' now',' over there',' on the right'])
    data.push({text:text+suffix,y});
}

// Separate complete phrasings, including descriptions and requests to do
// something else. Score each normalized phrase only once.
const holdout=[
  [true,[
    'can we spin up a separate tab over on youtube','can you throw youtube in a fresh tab',
    'can i have a tab with google on it','is there any way to get youtube in a different tab',
    'could you pop youtube into its own browser tab','give us a tab dedicated to youtube',
    'i need a new tab pointing to google','would you get youtube running in a tab',
    'could we get a youtube tab going','let me have google in another browser tab',
    'can we fire up a tab for you tube','i want youtube in a tab of its own',
    'put google up in another tab','pull up a new tap for you tube',
    'bring youtube up as a separate page','can we get a fresh browser tab loaded with google'
  ]],
  [false,[
    'i opened a new tab for youtube','the google tab just froze','the browser is showing youtube',
    'where has my youtube tab gone','my google page is blank','is youtube still open in a tab',
    'i have two youtube tabs','my youtube tab disappeared','can you explain the google page',
    'i accidentally opened a google tab','move youtube to the other window','my youtube tab keeps buffering',
    'we opened a you tube tab','can you read my google tab','is this the youtube tab',
    'can you make the youtube tab quieter'
  ]]
];
const encode=await createEncoder();
const file=new URL('../src/navigation-head.json',import.meta.url);
const train=process.argv.includes('--train');
const current=await readFile(file,'utf8').then(JSON.parse).catch(error=>{
  if(error.code!=='ENOENT' || !train) throw error;
});
const candidate=train?await fitBinary(encode,data):current;
const baseline=await createTargetModel(encode);
const seen=new Set(data.map(row=>row.text));
const scores={baseline:{hits:0,falsePrompts:0},candidate:{hits:0,falsePrompts:0}};
if(current) scores.installed={hits:0,falsePrompts:0};
const misses=[];
for(const [expected,phrases] of holdout) for(const phrase of phrases){
  assert.equal(desktopRequest(phrase),null,phrase);
  const {text,request}=siteSuggestion(phrase)??{};
  assert.ok(text && !seen.has(text),phrase);
  seen.add(text);
  const old=await baseline(text.replace(/\bsite\b/,'').replace(/\s+/g,' ').trim());
  const [vector]=await encode([text]);
  const predictions={baseline:old.label==='tab'&&old.confidence>=.55,candidate:suggestTab(candidate,text,vector)};
  if(current) predictions.installed=suggestTab(current,text,vector);
  if(expected && predictions.candidate) await simulateTabs(phrase,phrase.includes('google')?'google':'open',request);
  for(const [name,answer] of Object.entries(predictions)){
    if(answer===expected) scores[name].hits++;
    else if(answer) scores[name].falsePrompts++;
  }
  if(predictions.candidate!==expected) misses.push({phrase,expected});
}
console.log('Examples',candidate.examples,'Held out',seen.size-data.length,scores,'Misses',misses);
console.log('GATE '+JSON.stringify({navigation:scores.installed??scores.candidate}));
for(const comparison of Object.values(scores)){
  assert.ok(scores.candidate.hits>=comparison.hits && scores.candidate.falsePrompts<=comparison.falsePrompts);
}

// Fast deterministic routing exercises. No native calls, real pages or voice logs.
let count=0;
for(const name of ['youtube','you tube','you-tube','youtube dot com','google','google.com']){
  const kind=name.startsWith('g')?'google':'open';
  for(const lead of ['please','can we','can you','hey mochi could you','would you','could we please']){
    for(const action of ['open','opened','open up','get me','bring up']){
      for(const shape of ['a # tab','a new # tab','# in a new tab','a tab for #','# in its own tab']){
        for(const suffix of ['',' please',' in chrome',' for me']){
          const phrase=lead+' '+action+' '+shape.replace('#',name)+suffix;
          await simulateTabs(phrase,kind);
          count++;
        }
      }
    }
  }
}
console.log('Simulated tab round trips',count);
if(train){
  await writeFile(file,JSON.stringify(candidate)+'\n');
  console.log('Saved local tab suggestion model');
}
