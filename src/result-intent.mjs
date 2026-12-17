import {readFile} from 'node:fs/promises';

const ranks=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
const numbers=['one','two','three','four','five','six','seven','eight','nine','ten'];
const rankWords=new Map();
ranks.forEach((word,i)=>{
  for(const alias of [word,numbers[i],String(i+1),String(i+1)+(['st','nd','rd'][i]??'th')]) rankWords.set(alias,i);
});
rankWords.set('top',0);

// Decide whether a number is the requested position *before* running the
// rank classifier. Numbers inside a quoted or spoken title are content.
export function videoTitleRequest(input,context=false){
  if(typeof input!=='string'||input.length>240||/[\r\n\0|]/.test(input)) return null;
  const text=input.toLowerCase().replace(/’/g,"'").replace(/[“”"?!,]/g,'').trim().replace(/\s+/g,' ')
    .replace(/\byou tube\b/g,'youtube')
    .replace(/^(?:(?:hey )?(?:miso|mee so|mochi|mo chi|mow chee)|hey|okay|please|just|can you|could you|will you|would you|would you mind|go ahead and|i want you to|i'd like you to) /,'')
    .replace(/^(?:please |just |(?:can|could|would|will) you |go ahead and )*/,'');
  const command=/^(?:click|open|play|select|pick|choose|watch|tap|start|put on|pull up|let'?s watch|i want to watch)(?: on| up)? (.+)$/.exec(text);
  if(!command || /\b(?:and then|then click|then open|instead of)\b/.test(text)) return null;
  const subject=command[1].replace(/(?: for me| please)+$/,'').replace(/ on youtube$/,'');
  const marked=/^(?:(?:the|that|this|a) )?(?:youtube )?(?:video|clip|thumbnail|result|one) (.+)$/.exec(subject);
  let title=marked?.[1]??subject;
  const cue=/^(?:that (?:is |s |it )?|which (?:is )?|that's |with the (?:title|name) |where it )?(?:called|titled|named|says|reads|about|entitled) /;
  const explicit=cue.test(title);
  if(!marked && !context && !text.endsWith(' on youtube') && !explicit) return null;
  if(marked && !explicit && /^(?:the |that |this |a )?(?:one|result) /.test(subject)) return null;
  if(!explicit && !marked && /^(?:the |that |this |a )?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|top|number|\d+(?:st|nd|rd|th)?)\b/.test(subject)) return null;
  title=title.replace(cue,'').replace(/^(?:that |which )?(?:s |is )?called /,'').trim();
  if(!title || /^(?:the )?(?:video|clip|one|it|this|that|here|there|button|title|link|player|again|my usual|my favorite|my usual pick|my usual video)$/.test(title)) return null;
  if(!explicit && (/^(?:number )?(?:\w+)(?: one| down| please)?$/.test(title) ||
    /^(?:at |on |from |in |by |to |of |for |with |number |the top\b)/.test(title) ||
    /\b(?:tab|account|profile|button|chrome|scroll|address bar|plus sign|seconds?|minutes?|ad|sponsored|comment|shorts?)\b/.test(title))) return null;
  if(!marked && !explicit && !text.endsWith(' on youtube') &&
      (title.split(' ').length<5 || !/\b(?:i|we|my|why|how|what|when|who|they|you)\b/.test(title))) return null;
  return {kind:'videoTitle',title};
}

// Extract the position separately so the classifier can never invent a number.
export function videoCandidate(input,context=false){
  if(videoTitleRequest(input,context)) return null;
  const text=input.toLowerCase().replace(/’/g,"'").replace(/[?!.,]/g,'').trim().replace(/\s+/g,' ')
    .replace(/^(?:hey )?(?:miso|mee so|mochi|mo chi|mow chee|margie|marty|march he|much he|marching) /,'')
    .replace(/\byou tube\b/g,'youtube').replace(/\b(top|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) one\b/g,'$1 item')
    .replace(/\b(number|video|result) (to|too)\b$/,'$1 two');
  if(!text || text.length>180 || /\b(?:do not|don'?t|not|never|no|cancel|instead|without|avoid|skip|ignore|stop|unless|or|and|delete|remove|share|subscribe|report|buy|download|type|search|comment|shorts?|ad|sponsored|button|tab|file|folder|email|link)\b/.test(text)) return null;
  if(!/\b(?:video|videos|result|results|clip|youtube|thumbnail)\b/.test(text) && !context) return null;
  if(!/^(?:(?:okay|ok|hey|please|just|go ahead and|can you|could you|will you|would you|would you mind|i want you to|i'd like you to) )*(?:click|play|open|choose|watch|show|start|put|pick|select|pull|load|go|take|let'?s|i want to watch|i would like to watch|give|tap|hit|run)\b/.test(text)) return null;
  const found=text.split(' ').filter(w=>rankWords.has(w));
  if(found.length!==1) return null;
  if(/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|\d+) (?:years?|days?|months?|weeks?|hours?|minutes?|seconds?|times|games?|things?|ways?|tips?|reasons?)\b/.test(text)) return null;
  return {index:rankWords.get(found[0]),text};
}

export async function createResultClassifier(encode){
  const {weights,bias,threshold}=JSON.parse(await readFile(new URL('./video-head.json',import.meta.url),'utf8'));
  return async text=>{
    // Standardize the rank for the intent decision only. The actual index is
    // kept in the caller, so rare ordinals have the same weight as common ones.
    const [v]=await encode([text.split(' ').map(w=>rankWords.has(w)?'first':w).join(' ')]);
    const logit=v.reduce((n,x,j)=>n+weights[j]*x,bias);
    return logit>=threshold;
  };
}
