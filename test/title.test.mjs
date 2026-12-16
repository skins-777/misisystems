import test from 'node:test';
import assert from 'node:assert/strict';
import {videoCandidate,videoTitleRequest} from '../src/result-intent.mjs';
import {desktopRequest} from '../src/voice-actions.mjs';
import {pointControl} from '../src/point-control.mjs';

const title='i spent five years building the game i actually wanted to play';
test('years inside a video title never become a result index',()=>{
  for(const text of [title,title.replace('five','5'),'why i spent 3 years on this project','five ways to organize your studio']){
    for(const prefix of ['can you click the video ','open the video called ','watch the clip titled ','click on the one that says ']){
      const request=prefix+text;
      assert.deepEqual(desktopRequest(request),{kind:'videoTitle',title:text},request);
      assert.equal(videoCandidate(request,true),null,request);
    }
  }
  for(const phrase of ['play the third video','open video number two','click the top video','play the video on the left','skip to two minutes','do not click the video '+title,'click the search button','what is the video called','open a new tab','play the video','type click the video '+title]){
    assert.equal(videoTitleRequest(phrase,true),null,phrase);
  }
});
function setup(result){
  const calls=[],messages=[],searches=[];
  const dock={getBounds:()=>({x:0,y:0}),isDestroyed:()=>false,setIgnoreMouseEvents(){},setPosition(){}};
  const screen={getCursorScreenPoint:()=>({x:10,y:10}),getDisplayNearestPoint:()=>({workArea:{x:0,y:0,width:700,height:500}}),screenToDipPoint:p=>p};
  const p=pointControl({dock,screen,send:(c,id)=>messages.push(id),reduced:()=>true,
    searchVideo:(q,w)=>searches.push([q,w]),call:async(_,args,signal,text)=>{
      calls.push([args,text]);
      return args[0]==='confirmtitle'?'clicked':result;
    }});
  return {p,calls,messages,searches};
}
test('title selection waits for a clear confirmation on the same window',async()=>{
  const key='b'.repeat(43)+'=';
  for(const [answer,hwnd,unclear,count] of [['yes','1',false,2],['yes','2',false,1],['yes','1',true,1],['no','1',false,1]]){
    const {p,calls,messages}=setup('found '+key+' 100 100');
    await p.previewVideo(title,'1');
    assert.match(messages.at(-1),/This video/);
    assert.deepEqual(calls,[[['title','1'],title]]);
    p.answer(answer,hwnd,unclear);
    assert.equal(calls.length,count);
    if(count===2) assert.deepEqual(calls[1],[['confirmtitle','1',key],title]);
  }
});
test('missing video offers a search, ambiguous matches request clarification',async()=>{
  const {p,searches,messages}=setup('missing');
  await p.previewVideo(title,'1');
  assert.match(messages.at(-1),/Search YouTube/);
  p.answer('no','1',false);
  assert.deepEqual(searches,[]);
  await p.previewVideo(title,'1');
  p.answer('yes','1',false);
  assert.deepEqual(searches,[[title,'1']]);
  const ambiguous=setup('ambiguous');
  await ambiguous.p.previewVideo('building the game','1');
  assert.match(ambiguous.messages.at(-1),/Several matches/);
  ambiguous.p.answer('the one called '+title,'1',false);
  assert.deepEqual(ambiguous.calls.at(-1),[['title','1'],title]);
  assert.deepEqual(ambiguous.searches,[]);
});
