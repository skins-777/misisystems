import {test} from 'node:test';
import assert from 'node:assert/strict';
import {desktopRequest} from '../src/voice-actions.mjs';
import {desktopActions} from '../src/desktop-actions.mjs';

test('explicit desktop requests recognize natural prefixes and guard against unrelated speech',()=>{
  for(const text of ['mochi can you open my google chrome','miso can you open my google chrome','hey miso open chrome','open chrome','would you open up chrome','open crow'])
    assert.deepEqual(desktopRequest(text),{kind:'chrome'});
  assert.deepEqual(desktopRequest('could you open YouTube in Chrome'),{kind:'open'});
  assert.deepEqual(desktopRequest('please click on the search button'),{kind:'named',text:'search'});
  assert.equal(desktopRequest('click here'),null);
  assert.deepEqual(desktopRequest('scroll down'),{kind:'down'});
  assert.deepEqual(desktopRequest('type hello world'),{kind:'type',text:'hello world'});
  assert.deepEqual(desktopRequest('click the third video'),{kind:'play',index:2});
  for(const text of ['no do not click','do not open chrome','never click here','type hello\nworld','i clicked here','can you run a script','open powershell'])
    assert.equal(desktopRequest(text),null,text);
});
test('the Chrome sequence opens a fixed origin and selects the foreground result',async()=>{
  const opened=[],issued=[];
  const controls=desktopActions({
    launch:async url=>opened.push(url),
    control:async(command,args,signal,text)=>{issued.push([command,args,text]);return 'video aBcd-123456';}
  });
  for(const text of ['open youtube','search for pew die pie','click the third video']){
    await controls.run(desktopRequest(text,controls.exists()),()=>{},'123');
  }
  assert.deepEqual(opened,['https://www.youtube.com/','https://www.youtube.com/results?search_query=PewDiePie','https://www.youtube.com/watch?v=aBcd-123456']);
  assert.deepEqual(issued,[['desktop',['video','123'],'2']]);
  await controls.run(desktopRequest('click the search button'),()=>{},'0');
  assert.equal(issued.length,1);
});

test('only a recent YouTube window can resolve video links when Windows keeps focus elsewhere',async()=>{
  const calls=[];
  const controls=desktopActions({
    launch:async()=>({handle:'256',requester:'42'}),
    control:async(_,args)=>{calls.push(args);return 'clicked';}
  });
  const request=(kind,target)=>controls.run({kind,index:0},()=>{},target);
  await request('open','42');
  await request('play','42');
  await request('play','555');
  await request('named','42');
  await request('google','42');
  await request('play','42');
  assert.deepEqual(calls,[['video','42','256'],['video','555'],['named','42'],['video','42']]);
});
