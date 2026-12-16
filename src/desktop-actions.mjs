import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { native } from './ask-windows.mjs';

export async function openChrome(url,signal){
  const exe=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]
    .filter(Boolean).map(dir=>join(dir,'Google','Chrome','Application','chrome.exe')).find(existsSync);
  if(!exe) throw new Error('Chrome unavailable');
  const before=(await native('chrome',['before'],signal)).trim().split(' ');
  const args=['--start-maximized'];
  if(before[1]==='0'||!url) args.push('--new-window');
  if(url) args.push(url);
  await new Promise((resolve,reject)=>{
    const child=spawn(exe,args,{stdio:'ignore',detached:true});
    child.once('error',reject);
    child.once('spawn',()=>{child.unref();resolve();});
  });
  const handle=await native('chrome',['present',...before],signal);
  return {handle,requester:before[2]};
}

const messages={
  browser:'Bring Chrome to the front',opened:'New tab opened',switched:'Tab selected',
  shorttab:'No such tab',player:'No supported timeline',players:'Multiple players here',
  pastend:'Past the end of the video',unchecked:'Couldn’t verify that',
  typed:'Typed',clicked:'Clicked',focused:'Field focused',scrolled:'Scrolled',
  field:'Focus a text field first',changed:'Window changed. Nothing sent.',
  missing:'I couldn’t find that control',ambiguous:'Which one? Say the full label',
  hidden:'That control is hidden',point:'That control can’t be opened',
  chrome:'YouTube isn’t in front',page:'No YouTube list here',invalid:'Check the request',
  empty:'No regular videos found',short:'Not that many videos'
};

export function desktopActions({launch=openChrome,control=native}={}){
  let youtubeUntil=0, pending, youtubeWindow;
  function cancel(){ pending?.abort(); pending=null; }
  function exists(){return Date.now()<youtubeUntil;}
  async function tabs(hwnd,signal){
    if(!hwnd || hwnd==='0') return null;
    const reply=(await control('desktop',['tabs',hwnd],signal)).trim();
    const match=/^tabs (\d+) (-?\d+)$/.exec(reply);
    return match?{count:+match[1],index:+match[2]}:null;
  }
  async function results(hwnd){
    if(!hwnd || hwnd==='0') return null;
    try{
      const reply=(await control('desktop',['results',hwnd])).trim();
      return /^results ([A-Za-z0-9+/]{43}=)$/.exec(reply)?.[1]??null;
    }catch{return null;}
  }
  async function run(request,feedback,target){
    if(!request) return feedback(messages.invalid);
    cancel();
    const task=pending=new AbortController();
    const {signal}=task;
    const done=text=>{ if(!signal.aborted) feedback(text); };
    try{
      if(['chrome','open','search','google'].includes(request.kind)){
        const query=encodeURIComponent(request.query??'');
        const urls={chrome:null,open:'https://www.youtube.com/',
          search:'https://www.youtube.com/results?search_query='+query,
          google:query?'https://www.google.com/search?q='+query:'https://www.google.com/'};
        let win;
        if(request.newTab && ['open','google'].includes(request.kind) && !request.query){
          if(!target || target==='0') return done(messages.changed);
          const result=(await control('desktop',['sitetab',target],signal,request.kind)).trim();
          if(signal.aborted) return;
          if(result==='opened') win={handle:target,requester:target};
          else if(result!=='browser') return done(messages[result]??'Couldn’t verify the new tab');
        }
        win??=await launch(urls[request.kind],signal);
        if(signal.aborted) return;
        if(win?.handle==='missing'||win?.handle==='unmaximized') return done('Couldn’t maximize Chrome');
        youtubeUntil=['open','search'].includes(request.kind)?Date.now()+120000:0;
        youtubeWindow=exists()?win:null;
        done(request.query?'Searching · '+request.query:request.kind==='open'?'YouTube':request.kind==='google'?'Google':'Chrome');
        return win;
      }
      if(!target || target==='0') return done(messages.changed);
      const cmd=request.kind==='play'?'video':request.kind;
      if(!['type','named','up','down','video','newtab','switchtab','seek'].includes(cmd)) return done(messages.invalid);
      const arg=String(request.text??request.index??request.tab??request.seconds??'');
      const args=[cmd,target];
      if(cmd==='seek' && request.relative) args[0]='relative';
      // Windows sometimes leaves focus with the requesting app. Only a video
      // request can consult the Chrome window we just opened in that case.
      if(cmd==='video' && request.page) args.splice(0,2,'pick',target,request.page);
      else if(cmd==='video' && exists() && target===youtubeWindow?.requester &&
         target!==youtubeWindow.handle && /^\d+$/.test(youtubeWindow.handle)) args.push(youtubeWindow.handle);
      const result=(await control('desktop',args,signal,arg)).trim();
      if(signal.aborted) return;
      if(['opened','switched'].includes(result)){
        youtubeUntil=0;
        youtubeWindow=null;
      }
      if(cmd==='seek' && /^time \d+$/.test(result)){
        const t=Number(result.slice(5));
        return done('At '+Math.floor(t/60)+':'+String(t%60).padStart(2,'0'));
      }
      if(cmd==='video' && /^video [A-Za-z0-9_-]{11}$/.test(result)){
        await launch('https://www.youtube.com/watch?v='+result.slice(6),signal);
        return done('Video '+(request.index+1));
      }
      done(messages[result]??'Control unavailable');
    }catch{done(['chrome','open','search','google'].includes(request.kind)?'Chrome unavailable':'Couldn’t reach that control');}
    finally{ if(pending===task) pending=null; }
  }
  return {run,exists,cancel,results,tabs};
}
