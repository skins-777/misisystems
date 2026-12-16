import {test} from 'node:test';
import assert from 'node:assert/strict';
import {direction,destination} from '../src/glide.mjs';
import {controlLabel,pointControl} from '../src/point-control.mjs';
import {desktopRequest} from '../src/voice-actions.mjs';
import {accountClues} from '../src/screen-intent.mjs';

test('absolute movement uses the selected monitor work area',()=>{
  const box={width:144,height:180},area={x:-1000,y:100,width:1000,height:800};
  for(const [phrase,x,y] of [['move top left',-984,116],['go to the top right corner',-160,116],
    ['bottom left',-984,704],['can you move to the lower right hand corner',-160,704],
    ['middle',-572,410],['head left',-984,410],['move to the bottom',-572,704]]){
    assert.deepEqual(destination(direction(phrase),box,area),{x,y});
  }
  for(const phrase of ['scroll down','do not move left','left right','click top left']) assert.equal(direction(phrase),null);
});
test('rank and spelled labels',()=>{
  for(const [phrase,label] of [['can you click the first account','account 1'],['click on account number three','account 3'],
    ['click Gio','gio'],['click gee eye oh','gio'],['click G I O','gio'],['click letter bee','b']]){
    assert.equal(controlLabel(desktopRequest(phrase).text),label);
  }
});

test('account replies combine names, locations, ranks and corrections in natural order',()=>{
  for(const text of ['in the middle where it says geo','the one that says geo in the center',
      'in the middle of the screen where it says Geo','Geo, the one in the middle',
      'the one in the center named Geo','the middle one with the name Geo']){
    assert.deepEqual(accountClues(text),{name:'geo',location:'center'},text);
  }
  assert.deepEqual(accountClues('the second one'),{rank:'second',location:''});
  assert.deepEqual(accountClues('no i meant Mary Jane on the left'),{name:'mary jane',location:'left'});
  assert.deepEqual(accountClues('my account in the middle where it says Gio',{initial:true}),{name:'gio',location:'center'});
  for(const text of ['open youtube','move top left','cancel','yes','type hello','go to the next tab','click the plus button']){
    assert.equal(accountClues(text),null,text);
  }
});

test('a clarification survives multiple turns, spelling, misses and window changes',async()=>{
  const calls=[],replies=[];
  const p=pointControl({dock:{},send:(_,t)=>replies.push(t),call:async(_,args,signal,text)=>{
    calls.push([args,text]);return text==='account'?'ambiguous':'missing';
  }});
  await p.preview('account','7');
  assert(p.answer('in the middle','7',false));
  await Promise.resolve();
  assert(p.answer('it says geo','7',true));
  await Promise.resolve();
  assert.equal(calls.at(-1)[1],'account|center|geo|gio');
  assert(p.answer('the one that says joe in the middle','7',false));
  await Promise.resolve();
  assert.equal(calls.at(-1)[1],'account|center|joe|gio');
  assert(p.answer('no the one on the right','7',false));
  await Promise.resolve();
  assert.equal(calls.at(-1)[1],'account|right|joe|gio');
  p.beginSpelling();
  await p.spell('7','gio');
  assert.equal(calls.at(-1)[1],'account|right|gio');
  assert(p.answer('cancel','7',false));
  assert.equal(p.answer('geo','7',false),false);
  await p.preview('account','7');
  assert(p.answer('where it says geo','8',false));
  assert.match(replies.at(-1),/Window changed/);
  assert(calls.every(([args])=>args[0]==='locate'));
  await p.preview('account','7');
  assert.equal(p.answer('move top right','7',false),false);
  assert.equal(p.answer('geo','7',false),false);
});
test('click settings keeps Which one? Say where for the next utterance',async()=>{
  const calls=[],replies=[];
  const p=pointControl({dock:{},send:(_,text)=>replies.push(text),call:async(_,args,signal,text)=>{
    calls.push(text);
    return text==='settings'?'ambiguous':'missing';
  }});
  await p.preview('settings','7','','click settings');
  assert.match(replies.at(-1),/Which one\? Say where/);
  assert.equal(p.answer('the one on the left','7',false),true);
  await Promise.resolve();
  assert.equal(calls.at(-1),'settings|left');
  await p.preview('settings','7');
  assert.equal(p.answer('cancel','7',false),true);
  assert.match(replies.at(-1),/Cancelled/);
  assert.equal(p.answer('on the left','7',false),false);
});
test('confirmation binds to window and target, rejects uncertain or duplicate replies',async()=>{
  const calls=[];
  const dock={getBounds:()=>({x:30,y:30}),setPosition(){},isVisible:()=>true,isDestroyed:()=>false,setIgnoreMouseEvents(){}};
  const screen={getCursorScreenPoint:()=>({x:0,y:0}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:1000,height:800}}),screenToDipPoint:p=>p};
  const key='a'.repeat(43)+'=';
  const p=pointControl({dock,screen,send(){},reduced:()=>true,call:async(_,args,signal,text)=>{
    calls.push([args,text]);
    return text==='gio'?'found '+key+' 200 300':'missing';
  }});
  for(const [answer,hwnd,low] of [['no','1',false],['yes','2',false],['yes','1',true]]){
    await p.preview('joe','1');
    p.answer(answer,hwnd,low);
    assert.equal(calls.at(-1)[0][0],'locate');
  }
  for(const text of ['gee i all','gee iowa','t i o','geo']){
    await p.preview(text,'1');
    p.answer('yes','1',false);
    assert.deepEqual(calls.at(-1),[['confirm','1',key],'gio']);
    p.answer('yes','1',false);
  }
  assert.equal(calls.filter(([args])=>args[0]==='confirm').length,4);
});
