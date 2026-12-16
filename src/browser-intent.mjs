import {requestBody,siteRequest} from './navigation.mjs';

// Keep time extraction deterministic. A similarity score must never invent a
// playback position, tab index or sign.
const small='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const ordinal='first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');
function number(s){
  if(!s) return null;
  if(/^\d{1,5}$/.test(s)) return +s;
  if(s==='a'||s==='an') return 1;
  if(small.includes(s)) return small.indexOf(s);
  const parts=s.split(' ');
  const high=tens.indexOf(parts[0]),low=small.indexOf(parts[1]);
  if(high>=2 && parts.length===1) return high*10;
  if(high>=2 && parts.length===2 && low>=1 && low<10) return high*10+low;
  return null;
}
export function duration(raw,clock=true){
  const s=raw.trim().replace(/-/g,' ').replace(/\s+/g,' ')
    .replace(/^half a minute$/,'30 seconds')
    .replace(/^minute (\w+),? second (.+)$/,'$1 minutes $2 seconds');
  if(clock && /^(?:\d{1,2}:)?\d{1,3}:[0-5]\d$/.test(s)){
    const fields=s.split(':').map(Number);
    if(fields.length===3 && fields[1]>59) return null;
    return fields.reduce((a,b)=>a*60+b,0);
  }
  const units={hour:3600,minute:60,second:1};
  let sum=0,prev=Infinity,rest=s;
  while(rest){
    const match=/^(.+?) (hour|minute|second)s?(?: (?:and )?(.+))?$/.exec(rest);
    if(!match) break;
    const count=number(match[1]),scale=units[match[2]];
    if(count===null || scale>=prev || (prev!==Infinity && count>=60)) return null;
    sum+=scale*count;
    prev=scale;
    rest=match[3]??'';
  }
  if(!rest) return sum;
  if(prev===60 && number(rest)!==null && number(rest)<60) return sum+number(rest);
  if(!clock || prev!==Infinity) return null;
  if(number(s)!==null) return number(s);
  const words=s.split(' ');
  for(let i=1;i<words.length;i++){
    const min=number(words.slice(0,i).join(' '));
    const right=words.slice(i).join(' ');
    const sec=number(right.replace(/^(oh|zero) /,''));
    if(min!==null && sec!==null && sec<60 && (sec>=10 || /^(oh|zero) /.test(right))) return min*60+sec;
  }
  return null;
}

export function browserRequest(raw){
  const site=siteRequest(raw);
  if(site) return site;
  const text=requestBody(raw).replace(/[?!.,]/g,'').replace(/^fast-forward /,'fast forward ')
    .replace(/(?: please| for me| right now| real quick| if you can)+$/,'')
    .replace(/^(?:in |on )(?:google )?chrome /,'')
    .replace(/ (?:in|on|and|using|with) (?:my |the )?(?:google )?chrome(?: browser)?$/,'');
  if(!text || /\b(?:no|not|never|don'?t|stop|cancel|instead|without|unless|except|then|or|delete|close|ignore|type|write|search)\b/.test(text)) return null;
  if(/^(?:(?:click|press|pick|hit|tap|select|use|push|point at)(?: on)? )?(?:that |the |a )?(?:little |small )?(?:plus(?: sign| side| symbol| icon| button)?|\+|new tab button)(?: (?:at|on|up at|near|along|in) (?:the )?top(?: (?:left|right))?(?: (?:corner|of (?:my |the )?(?:screen|window|browser|page)))?| up top)?$/.test(text)){
    return {kind:'named',text:'new tab'};
  }
  if(/^(?:(?:open|launch|create|give me|make|start|add|pull up|bring up|opening|creating)(?: up)? )?(?:(?:a |one |another |the )?(?:brand )?(?:new|fresh|blank) |another )(?:browser |chrome )?tab$/.test(text) ||
      /^(?:open|add|create|make) (?:a |one more )(?:chrome |browser )?tab$/.test(text)) return {kind:'newtab'};
  const which=/^(?:go|switch|move|take me|jump|change|head|return|go back)(?: over)? to (?:the )?(?:(next|previous|last|\w+) tab|tab (?:number )?(\w+))$/.exec(text);
  if(which){
    const word=which[1]??which[2];
    if(['next','previous','last'].includes(word)) return {kind:'switchtab',tab:word};
    const index=ordinal.includes(word)?ordinal.indexOf(word)+1:number(word);
    if(index>=1 && index<=99) return {kind:'switchtab',tab:String(index)};
  }
  if(/^(?:next|previous) tab$/.test(text)) return {kind:'switchtab',tab:text.split(' ')[0]};
  const clean=text.replace(/ (?:in|on|of|into) (?:the |this |my |a )?(?:youtube )?(?:video|clip|song|track|player|movie)$/,'')
    .replace(/^back up (?=.+ seconds?$|.+ minutes?$)/,'go back ')
    .replace(/^rewind back /,'rewind ').replace(/^start playback at /,'play at ')
    .replace(/^(skip|jump|go|seek|move|set|rewind|fast forward|take)(?: me| us| it| this video| the video| the player| the playback| the timestamp| the time) /,'$1 ')
    .replace(/^jumped /,'jump ').replace(/^skip (?!ahead |forward |back|to )(\w+(?: \w+)? (?:seconds?|minutes?))$/,'skip forward $1').replace(/ (?:mark|timestamp)$/,'');
  const absolute=/^(?:skip|go|jump|seek|move|take|set|rewind|fast forward|start|play|scrub)(?: ahead| forward| back)? (?:to|at|from) (?:the )?(.+)$/.exec(clean);
  if(absolute){
    const value=absolute[1];
    const seconds=/^(?:start|beginning)$/.test(value)?0:duration(value);
    if(seconds!==null && seconds<=86400) return {kind:'seek',seconds,relative:false};
  }
  const relative=/^(?:skip|jump|go|seek|move|scrub|take) (forward|ahead|back|backwards?)(?: by)? (.+)$/.exec(clean)
    ?? /^(rewind|fast forward)(?: by)? (.+)$/.exec(clean);
  const trailing=/^(?:skip|jump|go|move) (.+) (back|ahead|forward)$/.exec(clean);
  if(relative||trailing){
    const sign=/^(?:back|rewind)/.test(relative?.[1]??trailing[2])?-1:1;
    const value=relative?.[2]??trailing[1];
    const seconds=duration(value,value.includes(':'));
    if(seconds>0 && seconds<=86400) return {kind:'seek',seconds:sign*seconds,relative:true};
  }
  return null;
}
