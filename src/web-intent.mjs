import {readFile} from 'node:fs/promises';
import {requestBody} from './navigation.mjs';

// Extract only a spoken label. The model sees a placeholder and cannot
// invent the label or decide whether to click it.
export function webCandidate(raw){
  if(typeof raw!=='string' || raw.length>180 || /[\r\n\0]/.test(raw)) return null;
  const text=requestBody(raw).replace(/(?: please| for me| right now)+$/,'');
  if(/\b(?:no|not|never|don't|dont|cancel|stop|instead|unless|without|or|and then|type|write|search|delete|remove|buy|purchase|pay|send|submit|download|install)\b/.test(text)) return null;
  const match=/^(?:click(?: on)?|tap(?: on)?|press|hit|select|choose|activate|open|go to|take me to|show me|find|point (?:at|to)) (?:the |a |my |that |this )?(?:(?:where|what) it (?:says|reads) |(?:the )?(?:button|link|control) (?:that )?(?:says|reads|called|named) )?(.+?)(?: (?:button|link|icon|control))?$/.exec(text);
  if(!match) return null;
  const label=match[1].trim();
  if(label.length<1 || label.length>70 || label.split(' ').length>7 ||
    /^(?:it|this|that|here|there|the|a|one|button|link|something)$/.test(label) ||
    /\b(?:password|credit card|and|or|then)\b/.test(label)) return null;
  const start=text.lastIndexOf(label);
  return {label,text:text.slice(0,start)+'target'+text.slice(start+label.length)};
}

export async function createWebClassifier(encode){
  const {weights,bias,threshold}=JSON.parse(await readFile(new URL('./web-head.json',import.meta.url),'utf8'));
  return async text=>{
    const [vector]=await encode([text]);
    return vector.reduce((sum,x,i)=>sum+weights[i]*x,bias)>=threshold;
  };
}
