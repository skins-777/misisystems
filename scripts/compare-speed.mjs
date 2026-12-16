import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {isDeepStrictEqual} from 'node:util';
import {desktopRequest} from '../src/voice-actions.mjs';
import {needsReview,reviewedCommand,wave} from '../src/second-listen.mjs';
import {requestBody} from '../src/navigation.mjs';

// Synthetic System.Speech files only. Neither decoder accesses the microphone.
const folder=process.env.MISO_NEW_SPEECH?'out/speeds-extra':'out/speeds';
const cases=JSON.parse((await readFile(folder+'/cases.json','utf8')).replace(/^\uFEFF/,''));
if(cases.length!==40 || new Set(cases.map(c=>c.path)).size!==40) throw Error('Expected 40 unique synthetic fixtures');
const expected=[
 {kind:'seek',seconds:150,relative:false},{kind:'seek',seconds:-10,relative:true},
 {kind:'seek',seconds:45,relative:true},{kind:'seek',seconds:83,relative:false},
 {kind:'seek',seconds:185,relative:false},{kind:'seek',seconds:-75,relative:true},
 {kind:'open',newTab:true},{kind:'seek',seconds:0,relative:false},null,null
];
function run(exe,args,input){
 const start=performance.now();
 const p=spawnSync(exe,args,{input,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:1024*1024});
 if(p.error||p.status!==0) throw Error('Decoder failed '+exe+' '+(p.error?.message??p.stderr?.slice(-600)));
 return {output:p.stdout.trim(),ms:Math.round(performance.now()-start)};
}
const cached=process.argv.includes('--rescore')?JSON.parse(await readFile(folder+'/results.json','utf8')):null;
if(cached && (cached.rows.length!==cases.length || cached.rows.some((r,i)=>r.path!==cases[i].path))) throw Error('Cached fixtures differ');
const vosk=cached?{ms:cached.voskBatchMs,output:cached.rows.map(r=>r.vosk.event).join('\n')}:
 run(resolve('out/MisoVoice.exe'),['natural',...cases.map(c=>resolve(c.path))]);
const lines=vosk.output.split(/\r?\n/);
if(lines.length!==cases.length) throw Error('Unexpected Vosk result count '+lines.length);
const rows=[];
for(let i=0;i<cases.length;i++){
 const entry=cases[i];
 const whispered=cached?{output:cached.rows[i].whisper.text,ms:cached.rows[i].whisper.ms}:run(resolve('out/whisper/cpu/Release/whisper-cli.exe'),
   ['-m',resolve('out/whisper/ggml-base.en.bin'),'-t','6','-nt','-np','-l','en','-bs','1','-bo','1','-f','-','-otxt','-of','-'],
   wave(await readFile(entry.path)));
 const observed=lines[i].replace(/^(?:speech|unclear|alternative) /,'');
 const reference=expected[i%10];
 const check=text=>!!text.trim() && isDeepStrictEqual(desktopRequest(text,true),reference);
 const first=requestBody(observed);
 const review=needsReview(first) && reviewedCommand(first,whispered.output);
 rows.push({...entry,expected:reference,combined:{correct:check(review||first),review:!!review},vosk:{text:observed,event:lines[i],correct:check(observed)},
   whisper:{text:whispered.output,correct:check(whispered.output),ms:whispered.ms}});
}
const groups={};
for(const rate of ['normal','fast']){
 const selected=rows.filter(r=>r.rate===rate);
 groups[rate]={total:selected.length,vosk:selected.filter(r=>r.vosk.correct).length,
   combined:selected.filter(r=>r.combined.correct).length,proposals:selected.filter(r=>r.combined.review).length,
   whisper:selected.filter(r=>r.whisper.correct).length,
   whisperMeanMs:Math.round(selected.reduce((n,r)=>n+r.whisper.ms,0)/selected.length)};
}
const output={groups,voskBatchMs:vosk.ms,rows};
await writeFile(folder+'/results.json',JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({groups,voskBatchMs:vosk.ms,
 misses:rows.filter(r=>!r.vosk.correct||!r.whisper.correct).map(r=>({rate:r.rate,voice:r.voice,phrase:r.text,vosk:r.vosk,whisper:r.whisper}))},null,2));
