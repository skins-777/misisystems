import {readFile} from 'node:fs/promises';
import {duration} from './browser-intent.mjs';

// Extract only a single explicit time following a direction word. The model
// never determines a time or direction, and its proposals require consent.
export function seekCandidate(input){
  if(typeof input!=='string'||input.length>180) return null;
  const text=input.toLowerCase().replace(/[?!.,]/g,'').trim().replace(/\s+/g,' ');
  if(/\b(?:no|not|never|don't|dont|cancel|stop|instead|without|unless|or|then|type|write|search|delete|close|skip ad|advertisement)\b/.test(text)) return null;
  if(/\b(?:open|pause|alarm|reminder|schedule|said|asked|yesterday|ago|already|ad|ads)\b/.test(text) || /^put it at /.test(text)) return null;
  const relative=/\b(forward|ahead|back|backward|backwards|rewind) (?:by )?(.+)$/.exec(text);
  const absolute=/\b(?:to|at|from) (.+)$/.exec(text);
  const match=relative??absolute;
  if(!match) return null;
  let value=(relative?match[2]:match[1]).replace(/ (?:in|on) (?:the |this )?(?:video|player|clip)$/,'').replace(/ (?:please|for me)$/,'');
  const seconds=duration(value,!relative);
  if(seconds===null||seconds<0||seconds>86400 || relative && seconds===0) return null;
  const sign=relative && /^(back|backward|backwards|rewind)$/.test(match[1])?-1:1;
  return {request:{kind:'seek',seconds:sign*seconds,relative:!!relative},
    text:text.slice(0,match.index)+(relative?match[1]+' ':'to ')+'timestamp'};
}

export async function createSeekClassifier(encode){
  const head=JSON.parse(await readFile(new URL('./seek-head.json',import.meta.url),'utf8'));
  return async text=>{
    const [v]=await encode([text]);
    return v.reduce((sum,x,i)=>sum+x*head.weights[i],head.bias)>=head.threshold;
  };
}
