import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as next} from 'node:timers/promises';
import {desktopRequest} from '../src/voice-actions.mjs';
import {desktopActions} from '../src/desktop-actions.mjs';
import {browserRequest,duration} from '../src/browser-intent.mjs';
import {browserDialogue,correctedMediaRequest,correctedTabRequest} from '../src/browser-dialogue.mjs';
import {createTargetModel,learnedPreview} from '../src/screen-intent.mjs';
import {createEncoder} from '../src/intent.mjs';
import {existsSync} from 'node:fs';

test('Chrome tab commands, aliases and noncommands',()=>{
  for(const phrase of ['open a new tab','Hey Mochi, could you please go ahead and open up another tab in Google Chrome for me?','create a fresh tab','new tab','add a tab','make one more tab']){
    assert.deepEqual(desktopRequest(phrase,true),{kind:'newtab'},phrase);
  }
  for(const phrase of ['the plus sign at the top','click on the little plus icon up top','press the plus side at the top of the screen','hit that plus button','click the new tab button']){
    assert.deepEqual(desktopRequest(phrase,true),{kind:'named',text:'new tab'},phrase);
  }
  for(const [phrase,tab] of [['go to the next tab','next'],['previous tab','previous'],['switch to the last tab','last'],['go to tab number eight','8'],['switch to the third tab','3']]){
    assert.deepEqual(desktopRequest(phrase,true),{kind:'switchtab',tab},phrase);
  }
  for(const phrase of ['i was going to open a new tab','do not open another tab','open a new job','go to the next job','close my tab','how long is the video','what is two plus two','skip to 1:86','skip to the next video','skip to five minutes or ten minutes','do not skip ahead thirty seconds','play the second video','open a new tab and delete it','skip ahead -30 seconds','skip to 1:20 and then go back']){
    assert.equal(browserRequest(phrase),null,phrase);
  }
});
test('spoken timestamps preserve magnitude and direction',()=>{
  for(const [phrase,seconds,relative=false] of [
    ['could you skip to two minutes and thirty seconds',150],['skip to 2:30',150],['jump to one twenty three',83],
    ['jumped to one twenty three',83],['seek to one hour two minutes and five seconds',3725],
    ['go to the beginning of the video',0],['go to 1:04:53',3893],['take me to the three minute mark',180],
    ['fast forward ten seconds',10,true],['skip ahead by forty five seconds',45,true],['skip 15 seconds',15,true],
    ['rewind a minute',-60,true],['go back ten seconds',-10,true],['jump two minutes forward',120,true]
  ]) assert.deepEqual(desktopRequest(phrase,true),{kind:'seek',seconds,relative},phrase);
  for(let i=0;i<3600;i++) assert.equal(duration(Math.floor(i/60)+':'+String(i%60).padStart(2,'0')),i);
});
test('desktop dispatch requires foreground and reports verified times',async()=>{
  const called=[],messages=[];
  const actions=desktopActions({control:async(cmd,args,signal,input)=>{
    called.push([cmd,args,input]);
    return args[0]==='relative'?'time 73':'opened';
  }});
  for(const [text,hwnd] of [['open a new tab','0'],['open a new tab','1'],['go back ten seconds','1']])
    await actions.run(desktopRequest(text),m=>messages.push(m),hwnd);
  assert.deepEqual(called,[['desktop',['newtab','1'],''],['desktop',['relative','1'],'-10']]);
  assert.deepEqual(messages,['Window changed. Nothing sent.','New tab opened','At 1:13']);
});
test('alternative transcript needs same-window confirmation and a missing time gets a follow-up',()=>{
  const actions=[];
  const d=browserDialogue({say(){},execute:r=>actions.push(r)});
  d.respond('open a new tab','2',{alternative:true});
  assert.deepEqual(actions,[]);
  d.respond('yes','4');
  assert.deepEqual(actions,[]);
  d.respond('go to the previous tab','4',{alternative:true});
  d.respond('yes','4');
  d.offerTime('4');
  d.respond('three minutes fifteen seconds','4');
  assert.deepEqual(actions,[{kind:'switchtab',tab:'previous'},{kind:'seek',seconds:195,relative:false}]);
});
test('completed tab switches can flip direction on a later utterance',()=>{
  assert.deepEqual(correctedTabRequest('the other tab',{kind:'switchtab',tab:'next'}),{kind:'switchtab',tab:'previous'});
  assert.deepEqual(correctedTabRequest('no that tab',{kind:'switchtab',tab:'3'}),{kind:'switchtab',tab:'next'});
  assert.deepEqual(correctedTabRequest('a different tab',{kind:'newtab'}),{kind:'switchtab',tab:'next'});
  assert.equal(correctedTabRequest('the other tab',{kind:'seek',seconds:10}),null);
  assert.equal(correctedTabRequest('scroll down',{kind:'switchtab',tab:'next'}),null);
});
test('completed video picks and relative seeks accept the same-window corrections',()=>{
  const page='a'.repeat(43)+'=';
  assert.deepEqual(correctedMediaRequest('the other one',{kind:'play',index:0,page}),
    {kind:'play',index:1,page});
  assert.deepEqual(correctedMediaRequest('wrong video',{kind:'play',index:1,page}),
    {kind:'play',index:0,page});
  assert.equal(correctedMediaRequest('the other one',{kind:'play',index:2,page}),null);
  assert.equal(correctedMediaRequest('the other tab',{kind:'play',index:0}),null);
  assert.deepEqual(correctedMediaRequest('undo that',{kind:'seek',seconds:45,relative:true}),
    {kind:'seek',seconds:-45,relative:true});
  assert.deepEqual(correctedMediaRequest('the other way',{kind:'seek',seconds:-10,relative:true}),
    {kind:'seek',seconds:10,relative:true});
  assert.equal(correctedMediaRequest('undo that',{kind:'seek',seconds:120,relative:false}),null);
  assert.equal(correctedMediaRequest('go back ten seconds',{kind:'seek',seconds:30,relative:true}),null);
  assert.deepEqual(correctedMediaRequest('two thirty',{kind:'seek',seconds:150,relative:false}),
    {kind:'seek',seconds:150,relative:false});
  assert.deepEqual(correctedMediaRequest('no wrong time three minutes fifteen seconds',{kind:'seek',seconds:83,relative:false}),
    {kind:'seek',seconds:195,relative:false});
  assert.equal(correctedMediaRequest('two thirty',{kind:'seek',seconds:45,relative:true}),null);
  assert.equal(correctedMediaRequest('skip ahead ten seconds',{kind:'seek',seconds:150,relative:false}),null);
});
test('pending site confirmation still accepts yes when idle leaves browser memory alone',()=>{
  const actions=[],messages=[];
  const d=browserDialogue({say:m=>messages.push(m),execute:r=>actions.push(r)});
  assert.ok(d.offerSite('8',{kind:'open',newTab:true}));
  assert.match(messages.at(-1),/Yes or no/);
  assert.ok(d.respond('yes','8'));
  assert.deepEqual(actions,[{kind:'open',newTab:true}]);
});
test('tab confirmation accepts the other tab as a same-window correction',()=>{
  const actions=[];
  const d=browserDialogue({say(){},execute:r=>actions.push(r)});
  d.respond('switch to the third tab','7',{alternative:true});
  assert.deepEqual(actions,[]);
  d.respond('the other tab','7');
  assert.deepEqual(actions,[{kind:'switchtab',tab:'next'}]);
  d.respond('go to the next tab','7',{alternative:true});
  d.respond('no that tab','7');
  assert.deepEqual(actions,[{kind:'switchtab',tab:'next'},{kind:'switchtab',tab:'previous'}]);
  d.respond('open a new tab','7',{alternative:true});
  d.respond('the other one','7');
  assert.deepEqual(actions,[{kind:'switchtab',tab:'next'},{kind:'switchtab',tab:'previous'},{kind:'switchtab',tab:'next'}]);
});
test('tab lesson is bounded and requires observation, same-window approval and an explicit teaching phrase',async()=>{
  let count=0;
  const learned=[],say=[];
  const d=browserDialogue({controls:{tabs:async()=>({count:++count,index:count-1})},pause:next,say:t=>say.push(t),teach:(...args)=>learned.push(args)});
  assert.equal(count,0);
  d.respond('watch me','7',{previous:'type secret'});
  assert.equal(count,0);
  for(const answer of ['no','yes']){
    d.respond('watch me when i say open a clean slate','7');
    await next();await next();
    assert.equal(learned.length,0);
    assert.match(say.at(-1),/Learn new tab/);
    d.respond(answer,'7');
  }
  assert.deepEqual(learned,[['open a clean slate','tab']]);
  assert.equal(count,4);
});
test('local model generalizes a new-tab demonstration without granting automatic clicks',
  {skip:!existsSync(new URL('../out/minilm/model.onnx',import.meta.url))},async()=>{
    const model=await createTargetModel(await createEncoder());
    const text='please open a clean slate';
    await model.teach('open a clean slate','tab');
    assert.equal(learnedPreview(text,await model(text))?.label,'new tab');
    for(const bad of ['please do not open a clean slate','delete the tab','do a spin','close this tab']){
      assert.equal(learnedPreview(bad,await model(bad)),null);
    }
  });
