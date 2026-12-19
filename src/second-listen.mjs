import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {requestBody} from './navigation.mjs';
import {desktopRequest} from './voice-actions.mjs';
import {webCandidate} from './web-intent.mjs';

const root=join(import.meta.dirname,'..','out','whisper');
const exe=join(root,'cpu','Release','whisper-cli.exe');
const model=join(root,'ggml-base.en.bin');
const parakeetDir=join(import.meta.dirname,'..','out','parakeet','sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8');
const parakeetScript=join(import.meta.dirname,'..','scripts','decode-parakeet-pcm.py');
const run=promisify(execFile);
const parakeetFiles=['encoder.int8.onnx','decoder.int8.onnx','joiner.int8.onnx','tokens.txt'];
export function parakeetModelPresent(dir=parakeetDir){
  return parakeetFiles.every(name=>existsSync(join(dir,name)));
}
function whisperPresent(){
  return existsSync(exe)&&existsSync(model);
}
/** @param {NodeJS.ProcessEnv} env @param {{parakeetReady?:boolean,whisperReady?:boolean}} [probe] */
export function secondDecoder(env=process.env,probe={}){
  if(env.MISO_WHISPER==='0') return null;
  const parakeetReady=probe.parakeetReady ?? (
    env.MISO_PARAKEET_MODEL==='1' || parakeetModelPresent()
  );
  const whisperReady=probe.whisperReady ?? (
    env.MISO_WHISPER_PRESENT==='1' || whisperPresent()
  );
  if(env.MISO_PARAKEET_SECOND==='1' && parakeetReady) return 'parakeet';
  if(whisperReady) return 'whisper';
  return null;
}
export const installed=()=>secondDecoder()!=null;
const veto=/\b(?:no|not|never|don'?t|cancel|stop|without|ignore|instead|unless|type|write|enter|password|send|delete|pay|buy|submit|search|then|said)\b/i;
export function needsReview(text){
  if(veto.test(text) || text.split(' ').length<3 || text.length>190) return false;
  if(/^open (?:a |another |the )?(?:new |fresh )?you (?:too|to|two) \w+$/.test(text)) return true;
  if(/^open .+ for you (?:to|two|too)(?: please)?$/.test(text)) return true;
  return !desktopRequest(text,true) && !/^(?:read |what |list |spell |watch me|yes |move (?:to |top|bottom)|go to sleep)/.test(text);
}
// A second pass may only offer a question or a pointer preview. Never
// interpret it as confirmation, dictation, a search or an instruction chain.
export function reviewedCommand(first,second){
  if(veto.test(first)||veto.test(second)||!second || /[\r\n|]/.test(second) || second.length>200) return null;
  let text=requestBody(second.replace(/^hey (?:machi|mochee|mochi|mo chee|miso|me so|mee so)[, ]+/i,''))
    .replace(/, please$/,' please')
    .replace(/^(open (?:a |another |the )?(?:new )?tab for )you (?:two|too|to)(?: please)?$/,'$1youtube');
  // Whisper sometimes prints "305" for a spoken "three oh five".
  // This interpretation is always shown with the colon before acting.
  text=text.replace(/\b(to|at) (\d{1,2})([0-5]\d)(?=$| in (?:this|the) video$)/,'$1 $2:$3')
    .replace(/^(rewind|fast forward) (a|\d+) minutes? in (\d+) seconds$/,'$1 $2 minute and $3 seconds');
  const request=desktopRequest(text,true);
  if(request?.kind==='seek' || (request?.newTab && ['google','open'].includes(request.kind))) return text;
  if(request && request.kind!=='named') return null;
  return webCandidate(text) && /^(?:click|select|press|tap|hit|activate)\b/.test(text)?text:null;
}
export function wave(pcm){
  const h=Buffer.alloc(44);
  h.write('RIFF');h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);
  h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
  h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);
  h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);
  return Buffer.concat([h,pcm]);
}
const python=()=>process.env.MISO_PYTHON||(process.platform==='win32'?'python':'python3');
async function transcribeWhisper(pcm,signal){
  const audio=wave(pcm);
  try{
    const job=run(exe,['-m',model,'-t','6','-nt','-np','-l','en','-bs','1','-bo','1','-f','-','-otxt','-of','-'],
      {windowsHide:true,signal,timeout:6000,maxBuffer:65536});
    job.child.stdin.on('error',()=>{});
    job.child.stdin.end(audio);
    return (await job).stdout.trim();
  }finally{audio.fill(0);}
}
function parakeetSpawn(){
  const py=python();
  if(py==='py') return {file:py,args:['-3',parakeetScript,parakeetDir]};
  if(process.platform==='win32') return {file:py,args:['-3',parakeetScript,parakeetDir]};
  return {file:py,args:[parakeetScript,parakeetDir]};
}
async function transcribeParakeet(pcm,signal){
  const {file,args}=parakeetSpawn();
  const job=run(file,args,{windowsHide:true,signal,timeout:5000,maxBuffer:65536});
  job.child.stdin.on('error',()=>{});
  job.child.stdin.end(pcm);
  return (await job).stdout.trim();
}
export async function transcribe(pcm,signal){
  const decoder=secondDecoder();
  if(decoder==='parakeet'){
    try{
      const text=await transcribeParakeet(pcm,signal);
      if(text) return text;
    }catch{}
  }
  if(whisperPresent() && process.env.MISO_WHISPER!=='0')
    return transcribeWhisper(pcm,signal).catch(()=>'');
  return '';
}