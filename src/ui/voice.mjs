import { speechEnd } from './endpoint.mjs';
let current, standby=false, spoken;
let idleName='Mochi', wakeWord='Hey Mochi';
const label=document.querySelector('button span');
function stopSpoken(){
  if(!spoken) return;
  spoken.pause();
  spoken.src='';
  spoken=null;
}
function playSpoken(job){
  stopSpoken();
  if(!job?.bytes) return;
  const bytes=job.bytes instanceof Uint8Array ? job.bytes : new Uint8Array(job.bytes);
  const url=URL.createObjectURL(new Blob([bytes],{type:job.mime||'audio/wav'}));
  const audio=spoken=new Audio(url);
  audio.onended=audio.onerror=()=>{
    URL.revokeObjectURL(url);
    if(spoken===audio) spoken=null;
    window.miso.speakDone?.(job.play);
  };
  audio.play().catch(()=>{});
}
function status(text) {
  label.textContent=text;
  label.title=text;
  label.classList.toggle('active',text!==idleName);
  if(text===idleName) {
    const dots=document.createElement('b');
    dots.textContent=standby?'◉':'•••';
    label.title=standby?'Listening locally for “'+wakeWord+'”':'';
    label.append(dots);
  }
}
function stop() {
  const job=current;
  current=null;
  job?.endMeter?.();
  if(job?.recorder?.state==='recording') job.recorder.stop();
  job?.stream?.getTracks().forEach(track=>track.stop());
}
function followSpeech(job,stream,mochi) {
  const context=new AudioContext();
  let frame;
  job.endMeter=()=>{
    cancelAnimationFrame(frame);
    mochi.listen(0);
    context.close();
  };
  const meter=context.createAnalyser();
  meter.fftSize=1024;
  context.createMediaStreamSource(stream).connect(meter);
  const samples=new Float32Array(meter.fftSize);
  const endpoint=job.auto && speechEnd(performance.now());
  function measure(){
    meter.getFloatTimeDomainData(samples);
    let energy=0;
    for(const value of samples) energy+=value*value;
    const rms=Math.sqrt(energy/samples.length);
    mochi.listen(Math.tanh(13*rms));
    const action=endpoint && endpoint(performance.now(),rms);
    if(action) return window.miso.endpoint(job.id,action);
    frame=requestAnimationFrame(measure);
  }
  measure();
}
export function voice(mochi) {
  const responses={
    come:'On my way!',away:'Pardon me!',look:'I’m looking',
    curious:'Just floating',dance:'Watch this!',hello:'Hi there!',happy:'Aw, thanks!'
  };
  window.miso.onVoice(async ({command,id})=>{
    if(command==='transcript'){
      status(id.length>46?'…'+id.slice(-43).replace(/^\S* /,''):id);
      return;
    }
    if(command==='pointer'){
      const button=label.closest('button');
      button.classList.toggle('pointing',!!id);
      button.classList.toggle('above',!!id && id.y>90);
      mochi.pointer(id);
      return;
    }
    if(command==='greet'){mochi.hop();return;}
    if(command==='paused'){status('Mic paused');return;}
    if(command==='speak'){ playSpoken(id); return; }
    if(command==='speak-stop'){ stopSpoken(); return; }
    if(command==='feedback'){status(id); mochi.hop('point'); return;}
    if(command==='land'){ mochi.hop('land'); return; }
    if(Object.hasOwn(responses,command)){
      status(responses[command]);
      mochi.hop(command);
      return;
    }
    if(command==='profile'){
      idleName=id?.displayName || idleName;
      wakeWord=id?.wakeWord || wakeWord;
      if(!current) status(idleName);
      return;
    }
    if(command==='standby'||command==='offline'){
      standby=command==='standby';
      if(!current && label.textContent.startsWith(idleName)) status(idleName);
      return;
    }
    if(command==='idle') { stop(); stopSpoken(); mochi.listen(0); status(idleName); return; }
    if(command==='wake') { status('Listening'); mochi.hop(); return; }
    if(command==='level') { mochi.listen(id); return; }
    if(command==='spin') { status('Spin!'); mochi.spin(); return; }
    if(command==='jump') { status('Jump!'); mochi.hop(); return; }
    if(command==='release') {
      if(!current?.recorder) window.miso.recorded(id,null);
      else current.submit=true;
      stop();
      status('Thinking…');
      mochi.spin();
      return;
    }
    stop();
    const job=current={id,auto:command==='handsfree'};
    status('Starting…');
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if(job!==current) return stream.getTracks().forEach(track=>track.stop());
      job.stream=stream;
      const recorder=job.recorder=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus'});
      const chunks=[];
      recorder.ondataavailable=e=>chunks.push(e.data);
      recorder.onstop=async()=>{
        stream.getTracks().forEach(track=>track.stop());
        if(job.submit) window.miso.recorded(id,new Uint8Array(await new Blob(chunks).arrayBuffer()));
        else if(job===current) window.miso.recorded(id,null);
      };
      recorder.start();
      status('Listening');
      mochi.hop();
      try { followSpeech(job,stream,mochi); } catch {
        if(job.auto) throw new Error('No speech meter');
        job.endMeter?.(); job.endMeter=null;
      }
    } catch {
      if(job===current) { stop(); window.miso.recorded(id,null); }
    }
  });
}
