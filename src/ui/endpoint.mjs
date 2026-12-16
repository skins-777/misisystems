// Audio level only. Ignore brief transients and require a quiet tail.
export function speechEnd(start) {
  let last=start, voiced=0, lastVoice=start;
  return (now,rms)=>{
    const elapsed=Math.min(65,now-last);
    last=now;
    if(rms>.014){
      if(now-lastVoice>420 && voiced<220) voiced=0;
      voiced+=elapsed;
      lastVoice=now;
    }
    if(voiced>=220) return now-lastVoice>=1500 ? 'submit' : null;
    return now-start>=6000 ? 'discard' : null;
  };
}
