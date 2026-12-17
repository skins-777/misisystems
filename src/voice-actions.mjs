import {browserRequest} from './browser-intent.mjs';
import {videoTitleRequest} from './result-intent.mjs';
import {requestBody} from './navigation.mjs';
const numberWords=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
const cardinals=['one','two','three','four','five','six','seven','eight','nine','ten'];

// Only explicit requests can access YouTube. Similarity scores never grant web access.
export function mediaRequest(raw,inYoutube=false){
  const text=raw.toLowerCase().replace(/[?!.，,]/g,'').replace(/\s+/g,' ').trim()
    .replace(/\byou tube\b/g,'youtube')
    .replace(/^(?:hey )?(?:miso|mee so|mochi) /,'').replace(/^(?:please )?(?:(?:could|would|will|can) you |would you mind )?(?:please )?/,'')
    .replace(/ (?:for me|please)$/,'');
  if(/^(?:open|launch|go to|bring up|pull up|take me to|show me|opening) youtube$/.test(text)) return {kind:'open'};
  const search=text.match(/^(?:search(?: youtube)? for|search youtube|look up|find|show me) (.{1,110}?)(?: on youtube)?$/);
  if(search && (inYoutube || text.includes('youtube'))){
    const query=search[1].trim();
    if(!query || /\b(?:and then|then click|then open)\b/.test(query)) return null;
    return {kind:'search',query:/^(?:(?:a )?(?:pew|few|view|p u) ?(?:die|di|dye) ?(?:pie|pi)|pewdiepie|beauty (?:pie|a p))$/.test(query)?'PewDiePie':query};
  }
  if(!inYoutube) return null;
  const play=text.match(/^(?:play|click|open|choose|select|watch|put on)(?: on)? (?:the )?(?:(?:video|result) (?:number )?)?(\w+)(?: (?:video|result|one))?$/);
  if(!play) return null;
  const index=Math.max(numberWords.indexOf(play[1]),cardinals.indexOf(play[1]),/^(?:10|[1-9])$/.test(play[1])?Number(play[1])-1:-1);
  return index<0?null:{kind:'play',index};
}

export function repeatRequest(raw){
  if(typeof raw!=='string') return false;
  const text=requestBody(raw).toLowerCase().replace(/[?!.,'"]/g,'').trim();
  return /^(?:do (?:that|it) again|that again|repeat(?: that| it)?|same thing again|once more|one more time)$/.test(text);
}

export function desktopRequest(raw,inYoutube=false){
  if(typeof raw!=='string'||raw.length>240||/[\r\n\0]/.test(raw)) return null;
  const commandBody=requestBody(raw)
    .replace(/^(?:hey )?(?:miso|mee so|mochi|mo chi|mow chee|margie|marty|march he|much he) /,'')
    .replace(/^(?:please )?(?:(?:could|would|will|can) you |would you mind )?(?:please )?/,'');
  const typed=commandBody.match(/^(?:type out|type in|type|enter the text|write the words) (.{1,220})$/);
  if(typed) return {kind:'type',text:typed[1]};
  const text=commandBody.replace(/\byou tube\b/g,'youtube');
  const browser=browserRequest(text);
  if(browser) return browser;
  const byTitle=videoTitleRequest(text,inYoutube);
  if(byTitle) return byTitle;
  if(/\b(?:don't|dont|do not|never|cancel|instead|and then|then click)\b/.test(text)) return null;
  const command=text.replace(/ (?:for me|please)$/,'');
  if(/^(open|launch|start|bring up|pull up|go to|open up) (my |the )?(google )?(chrome|chrome browser|crow)$/.test(command)) return {kind:'chrome'};
  if(/^(open|launch|go to) google$/.test(command)) return {kind:'google'};
  if(/^(open|launch|go to) youtube (in|on) (my )?(google )?chrome$/.test(command)) return {kind:'open'};
  if(/^(open|launch|go to) (you too|you do)$/.test(command)) return {kind:'open'};
  const yt=mediaRequest(command,inYoutube||/\b(video|videos)\b/.test(command));
  if(yt) return yt;
  const google=command.match(/^(?:google|search google for|search for|look up) (.{1,110})$/);
  if(google) return {kind:'google',query:google[1]};
  const scroll=command.match(/^scroll (up|down)$/);
  if(scroll) return {kind:scroll[1]};
  const label=command.match(/^(?:click|select|pick|tap|choose) (?:on )?(?:the )?(.{1,60}?)(?: button)?$/);
  if(label && !/^(here|there|this|that|mouse)$/.test(label[1])) return {kind:'named',text:label[1]};
  return null;
}
