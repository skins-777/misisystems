import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktopRequest} from '../src/voice-actions.mjs';
import {desktopActions} from '../src/desktop-actions.mjs';
import {requestBody,siteRequest,siteSuggestion} from '../src/navigation.mjs';
import {browserDialogue} from '../src/browser-dialogue.mjs';

test('miso and mochi wake prefixes strip before desktop commands',()=>{
  assert.equal(requestBody('hey miso open chrome'),'open chrome');
  assert.equal(requestBody('mee so scroll down'),'scroll down');
  assert.equal(requestBody('hey mochi open chrome'),'open chrome');
});

test('a site and a tab stay together through voice recognition errors',()=>{
  for(const phrase of ['can we opened a you tube tab','open a YouTube tab',
    'hey Mochi, could you please open up a new tab for YouTube?',
    'can we open you tube in its own tab','open another tab and go to youtube',
    'please load youtube dot com in a separate chrome tab']){
    assert.deepEqual(desktopRequest(phrase,true),{kind:'open',newTab:true},phrase);
  }
  assert.deepEqual(desktopRequest('open a google tab'),{kind:'google',newTab:true});
  assert.deepEqual(desktopRequest('open a blank tab'),{kind:'newtab'});
  assert.deepEqual(desktopRequest('open youtube'),{kind:'open'});
  assert.deepEqual(desktopRequest('can we type i opened a you tube tab, yesterday'),{kind:'type',text:'i opened a you tube tab, yesterday'});
  assert.deepEqual(desktopRequest('search youtube for how to open a tab'),{kind:'search',query:'how to open a tab'});
});

test('negative, unrelated and compound commands cannot request a site tab',()=>{
  for(const phrase of ['i opened a youtube tab yesterday','please do not open a youtube tab',
    'can we not open a youtube tab','open youtube or google in a tab','search for a youtube tab',
    'close a youtube tab','type open a youtube tab','what is in my google tab',
    'open a new tab and then click youtube','can we open youtube in this existing tab',
    'open a tab for youtube.evil.example and google','open a new tab on another site']){
    assert.equal(siteRequest(phrase),null,phrase);
    assert.equal(siteSuggestion(phrase),null,phrase);
  }
});

test('only an explicit confirmation in the original window accepts the proposal',()=>{
  const actions=[];
  const d=browserDialogue({say(){},execute:(request,hwnd)=>actions.push([request,hwnd])});
  const request=siteSuggestion('can we fire up a tab for you tube').request;
  for(const [reply,hwnd,uncertain] of [['no','42'],['yes','17'],['yes','42',true],['yes','42']]){
    d.offerSite('42',request);
    assert.equal(d.respond(reply,hwnd,{uncertain}),true);
  }
  assert.deepEqual(actions,[[{kind:'open',newTab:true},'42']]);
});

test('simulate Chrome, a non-browser foreground app, and focus loss',async()=>{
  for(const result of ['changed','browser','opened','unchecked']){
    const events=[],urls=[];
    const controls=desktopActions({
      control:async(cmd,args,signal,value)=>{events.push([cmd,args,value]);return result;},
      launch:async url=>{urls.push(url);return {handle:'72'};}
    });
    const win=await controls.run(desktopRequest('can we opened a you tube tab'),()=>{},'42');
    assert.deepEqual(events,[['desktop',['sitetab','42'],'open']]);
    assert.deepEqual(urls,result==='browser'?['https://www.youtube.com/']:[]);
    assert.equal(win?.handle,result==='opened'?'42':result==='browser'?'72':undefined);
    assert.equal(controls.exists(),!!win);
  }
});
