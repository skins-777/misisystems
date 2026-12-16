import {desktopRequest} from './voice-actions.mjs';
import {direction} from './glide.mjs';
import {describe} from './screen-intent.mjs';

/** Map a natural-mode decoder line (speech / unclear / alternative) to the routed action label. */
export function routeSpeechResult(result,{exists=true}={}){
  if(!result||result.includes(' / ')) return 'split/empty';
  const text=result.replace(/^(speech|alternative|unclear) /,'');
  if(['watch me','yes and learn that'].includes(text)) return text;
  const request=desktopRequest(text,exists);
  if(request?.kind==='named'){
    const {label,location}=describe(request.text);
    return [label,location].join(' ').trim();
  }
  if(request?.kind==='switchtab') return request.tab;
  if(request?.kind==='seek') return (request.relative?'by ':'to ')+request.seconds;
  if(request) return request.kind;
  const place=direction(text);
  return place?place.vertical+' '+place.horizontal:'none';
}