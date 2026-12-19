import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {installed} from './second-listen.mjs';

const exec = promisify(execFile);
const root = join(import.meta.dirname, '..');
const sources = ['Ask','Vosk','Commands','Desktop','Chrome','Circles','BrowserActions','VideoTitles'].map(name=>join(root,'native',name+'.cs'));
const exe = join(root,'out','MisoVoice.exe');

export async function buildAsk({fixture=false}={}) {
  const output=fixture?join(root,'out','MisoVoice-test.exe'):exe;
  const built = await stat(output).catch(()=>null);
  if (built && (await Promise.all(sources.map(file=>stat(file)))).every(s=>built.mtimeMs>=s.mtimeMs)) return;
  await mkdir(join(root,'out'),{recursive:true});
  await exec(join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),
    ['/nologo','/r:System.Drawing.dll','/r:'+join(process.env.SystemRoot,'Microsoft.NET','assembly',
      'GAC_MSIL','System.Speech','v4.0_4.0.0.0__31bf3856ad364e35','System.Speech.dll'),
      ...['UIAutomationClient','UIAutomationTypes','WindowsBase'].map(name=>'/r:'+join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','WPF',name+'.dll')),
      '/r:System.Web.Extensions.dll','/platform:x64','/out:'+output,...sources],{windowsHide:true,timeout:12000});
}

export function listenForWake(onEvent,local,vosk=false,natural=false,video=false,wakeName='mochi') {
  const child=spawn(exe,[natural?'natural':vosk?'vosk':local?'local':'wake'],{
    windowsHide:true,env:{...process.env,MISO_VIDEO_VOICE:video?'1':'0',MISO_SECOND_LISTEN:natural && installed()?'1':'0',MISO_WAKE:wakeName||'mochi'}
  });
  child.stdin.on('error',()=>{});
  const lines=createInterface({input:child.stdout});
  let stopped=false,pcm;
  const timeout=setTimeout(()=>child.kill(),10000);
  lines.on('line',line=>{
    if(line==='ready') clearTimeout(timeout);
    if(stopped) return;
    if(line.startsWith('pcm ')){
      pcm?.fill(0);
      pcm=Buffer.from(line.slice(4),'base64');
      return;
    }
    if(line.startsWith('target ')) return onEvent(line);
    const audio=pcm;
    pcm=null;
    if(audio) Promise.resolve(onEvent(line,audio)).finally(()=>audio.fill(0));
    else onEvent(line);
  });
  child.on('error',()=>{}); // close also fires on spawn failure
  child.once('close',()=>{
    clearTimeout(timeout);
    if(!stopped) onEvent('failed');
  });
  const stop=()=>{
    stopped=true;
    pcm?.fill(0);
    clearTimeout(timeout);
    child.kill();
  };
  stop.sleep=()=>{ if(natural && !stopped) child.stdin.write('sleep\n'); };
  stop.hold=()=>{ if(natural && !stopped) child.stdin.write('hold\n'); };
  stop.release=()=>{ if(natural && !stopped) child.stdin.write('release\n'); };
  return stop;
}

export async function native(command, args=[], signal, input='') {
  const job = exec(exe,[command,...args.map(String)],{
    windowsHide:true, timeout:command==='hold'?26000:command==='desktop'?12000:command==='chrome'?8000:5000, signal, maxBuffer:8000000
  });
  job.child.stdin.on('error',()=>{});
  job.child.stdin.end(input);
  return (await job).stdout;
}

export async function snapshot(id, area, signal) {
  const raw = await native('snap',[id,area.x,area.y,area.width,area.height],signal);
  const [x,y,width,height,jpeg] = raw.split(' ');
  return { x:+x,y:+y,width:+width,height:+height,jpeg };
}
