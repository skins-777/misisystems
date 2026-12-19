import {setTimeout as wait} from 'node:timers/promises';
import {browserRequest,duration} from './browser-intent.mjs';
import {siteName} from './navigation.mjs';

const canTeach=text=>text && text.length<=100 && /^[a-z ]+$/.test(text) &&
  !/\b(type|enter|write|password|search|email|never|not|cancel|ignore|stop|delete|close|watch me)\b/.test(text);

// No idle observation. A spoken demonstration checks only Chrome tab count
// and selected index in the same foreground window, for at most ten seconds.
const tabCorrection=/^(?:no,? )?(?:(?:not|wrong) )?that tab|(?:the )?other(?: tab| one)?|a different tab$/;
const flipTab=tab=>tab==='next'?'previous':tab==='previous'||tab==='last'?'next':'next';

export function correctedTabRequest(text,request){
  if(!tabCorrection.test(text) || !request) return null;
  if(request.kind==='switchtab') return {kind:'switchtab',tab:flipTab(request.tab)};
  if(request.kind==='newtab') return {kind:'switchtab',tab:'next'};
  return null;
}

const videoCorrection=/^(?:no,? )?(?:(?:not|wrong) )?(?:that )?(?:one|video)|(?:the )?other(?: one| video)?$/;
const seekCorrection=/^(?:undo(?: that)?|take it back|wrong way|the other way)$/;
const absoluteSeekCorrection=/^(?:no,? )?(?:(?:wrong|not that) time|different time),? /;

export function correctedMediaRequest(text,request){
  if(!request) return null;
  if(request.kind==='play' && videoCorrection.test(text) && request.index>=0 && request.index<=1)
    return {...request,index:1-request.index};
  if(request.kind==='seek' && request.relative && seekCorrection.test(text) && request.seconds)
    return {...request,seconds:-request.seconds};
  if(request.kind==='seek' && !request.relative){
    const candidate=text.replace(absoluteSeekCorrection,'').trim();
    if(browserRequest(candidate)) return null;
    const seconds=duration(candidate);
    if(seconds!==null && seconds<=86400) return {kind:'seek',seconds,relative:false};
  }
  return null;
}

export function browserDialogue({controls,say,teach,execute,pause=wait}){
  let observation,pending,origin;
  const tell=text=>say(text,origin);
  function reset(){
    observation?.abort();
    observation=null;
    pending=null;
  }
  async function observe(hwnd,phrase){
    const jobOrigin=origin;
    const tellJob=text=>say(text,jobOrigin);
    const task=observation=new AbortController();
    const {signal}=task;
    const timer=setTimeout(()=>task.abort(),10000);
    try{
      const start=await controls.tabs(hwnd,signal);
      if(signal.aborted) return;
      if(!start) return tellJob('Bring Chrome forward');
      tellJob('Watching tabs · Open one');
      for(let i=0;i<16;i++){
        await pause(550,undefined,{signal});
        if(signal.aborted) return;
        const now=await controls.tabs(hwnd,signal);
        if(signal.aborted) return;
        if(!now || now.count<start.count || now.count>start.count+1) return tellJob('Lesson cancelled');
        if(now.count===start.count+1 && now.index>=0){
          pending={hwnd,phrase};
          return tellJob('Learn new tab? Yes or no');
        }
      }
      tellJob('No new tab seen');
    }catch{
      if(observation===task) tellJob('Lesson ended');
    }finally{
      clearTimeout(timer);
      if(observation===task) observation=null;
    }
  }
  function offerTime(hwnd){
    pending={hwnd,time:true};
    tell('What time? Say minutes and seconds');
  }
  function offerSeek(hwnd,request){
    if(request?.kind!=='seek' || !Number.isInteger(request.seconds) || Math.abs(request.seconds)>86400) return false;
    const t=Math.abs(request.seconds);
    const time=(request.relative?(request.seconds<0?'−':'+'):'')+Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
    pending={hwnd,request};
    tell('Seek '+time+'? Yes or no');
    return true;
  }
  function offerSite(hwnd,request){
    if(!siteName(request)) return false;
    pending={hwnd,request};
    tell('Open '+siteName(request)+(request.newTab?' tab':'')+'? Yes or no');
    return true;
  }
  function respond(text,hwnd,{alternative=false,uncertain=false,previous='',origin:nextOrigin}={}){
    origin=nextOrigin;
    const last=pending;
    const watching=!!observation;
    reset();
    if((last||watching) && /^(no|cancel|stop|forget it|never mind)$/.test(text)){
      tell('Cancelled');
      return true;
    }
    if(last && /^(yes|yeah|yes please|yes and learn that|go ahead|confirm)$/.test(text)){
      if(uncertain || hwnd!==last.hwnd || last.time) tell('Please ask again');
      else if(last.phrase) teach(last.phrase,'tab');
      else execute(last.request,hwnd);
      return true;
    }
    const corrected=correctedTabRequest(text,last?.request);
    if(corrected && last?.request && last.hwnd===hwnd && !uncertain && !last.time){
      execute(corrected,hwnd);
      return true;
    }
    if(last?.time && !uncertain && last.hwnd===hwnd){
      const seconds=duration(text);
      if(seconds!==null && seconds<=86400){
        execute({kind:'seek',relative:false,seconds},hwnd);
        return true;
      }
    }
    if(/^(?:skip to|seek to|jump to|go to time|seek|skip to a timestamp|skip to a different time)$/.test(text)){
      offerTime(hwnd);
      return true;
    }
    const lesson=/^(?:watch me|learn this)(?: when i say (.+))?$/.exec(text);
    if(lesson && !uncertain){
      const phrase=lesson[1]||previous;
      if(!canTeach(phrase) || !controls.tabs) tell('Say “watch me when I say…”');
      else void observe(hwnd,phrase);
      return true;
    }
    const request=browserRequest(text);
    if((alternative||uncertain) && siteName(request)) return offerSite(hwnd,request);
    if(alternative && !['newtab','switchtab'].includes(request?.kind)){
      tell('Did you mean a tab?');
      return true;
    }
    if(request && (alternative || uncertain) && request.kind!=='named'){
      if(request.kind==='seek') return offerSeek(hwnd,request);
      pending={hwnd,request};
      tell((request.kind==='newtab'?'New tab':'Tab '+request.tab)+'? Yes or no');
      return true;
    }
    return false;
  }
  function bind(nextOrigin){ origin=nextOrigin; }
  return {respond,reset,offerTime,offerSite,offerSeek,bind};
}
