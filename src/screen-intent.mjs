import {readFile} from 'node:fs/promises';

export async function createTargetModel(encode){
  const {weights,bias,labels}=JSON.parse(await readFile(new URL('./target-head.json',import.meta.url),'utf8'));
  const logits=v=>weights.map((w,k)=>w.reduce((s,x,i)=>s+x*v[i],bias[k]));
  const classify=async text=>{
    const [v]=await encode([text]);
    const scores=logits(v).map(Math.exp);
    const high=Math.max(...scores),label=labels[scores.indexOf(high)];
    const confidence=high/scores.reduce((a,b)=>a+b);
    return {label,confidence};
  };
  // Online margin update. Subtract the background similarity so unrelated
  // requests change much less than rephrasings of the corrected example.
  classify.teach=async(text,label)=>{
    const y=labels.indexOf(label);
    if(y<0 || label==='other' || !text || denied.test(text)) return;
    const subject=text.replace(/^(?:(?:can|could|would) you |please |just )*(?:click|tap|hit|select|open|choose|press|find)(?: on)? (?:my |the |a )?/,'');
    const variants=subject===text?[text]:[text,'select the '+subject,'tap my '+subject,'can you hit the '+subject];
    const vectors=await encode(variants);
    for(let pass=0;pass<3;pass++) for(const v of vectors){
      const z=logits(v);
      z[y]= -Infinity;
      const rival=z.indexOf(Math.max(...z));
      const gap=3.7+z[rival]-logits(v)[y];
      if(gap<=0) continue;
      const step=Math.min(3,gap/(2*(1-.32)));
      for(let i=0;i<v.length;i++){
        weights[y][i]+=step*v[i];
        weights[rival][i]-=step*v[i];
      }
      bias[y]-=step*.32;
      bias[rival]+=step*.32;
    }
  };
  return classify;
}

const spatial=/(?:^| )(?:(?:over |right )?(?:in|on|at|near|towards?|around) )?(?:the )?((?:top|upper|bottom|lower)(?: (?:left|right|center))?|left|right|center|centre|middle)(?: hand)?(?: side| corner| part)?(?: of (?:my |the |this )?(?:screen|window|page|display))?$/;
export function describe(text){
  const clean=text.toLowerCase().replace(/[.,?!-]/g,' ').replace(/\s+/g,' ').trim();
  const where=/\b(?:help|support|notification|account|learning|contact|security|resource|download|control) cent(?:er|re)$/.test(clean)?null:spatial.exec(clean);
  const location=where?.[1].replace(/middle|centre/,'center').replace('upper','top').replace('lower','bottom')??'';
  const subject=clean.slice(0,where?.index??clean.length).replace(/^(?:my |the |a )/,'').trim();
  const account=/^(?:(?:personal|google|user) )?(?:account|profile|avatar|profile picture|account icon|profile icon|user icon)$/.test(subject);
  const circle=/\b(black|dark|charcoal)\b/.test(subject) && /\b(circle|circular|round|dot|disk|ball)\b/.test(subject);
  return {label:account?'account':circle?'black circle':subject,location};
}

// A clarification can supply a name and a position in either order. Keep
// "account" as the requested control type even if the user only says a name.
const anywhere=new RegExp(spatial.source.slice(0,-1)+'(?= |$)');
const independent=/^(?:(?:please|can you|could you|would you|will you|hey mochi|hey miso) )*(?:open|launch|move|go|switch|search|play|pause|skip|rewind|type|enter|write|scroll|watch|close|show|tell|find|dance|spin|jump|stop|cancel|forget|teach|learn|spell|read|delete|remove|sign out|log out|come|explain|where|what|how|why|when|who|new tab|next tab|previous tab)\b/;
const nameCue=/\b(?:(?:where|that|which|and) (?:it |it s |it is )?(?:says|reads|shows|has)|it (?:says|reads|shows)|with (?:the )?(?:name|label|text|word)|under (?:the )?name|called|named|labelled|labeled|saying|says|reads|that has|that says|with)\b/;
export function accountClues(input,{initial=false}={}){
  let s=input.toLowerCase().replace(/[’']/g,'').replace(/[.,?!"-]/g,' ').trim().replace(/\s+/g,' ')
    .replace(/^(?:no |actually |i meant |i mean |i said |its |it is |the one |that one |one |uh |um )+/,'')
    .replace(/ (?:please|for me)$/,'');
  if(!s || /^(?:yes|yep|yeah|no|nope|confirm|go ahead|never mind|nevermind|not that one|that one|click it|yes please|yes and learn that)$/.test(s)) return null;
  const position=anywhere.exec(s);
  const location=position?describe(position[0]).location:'';
  if(position) s=(s.slice(0,position.index)+' '+s.slice(position.index+position[0].length)).trim().replace(/\s+/g,' ');
  const cue=nameCue.exec(s);
  if(!initial && independent.test(s) && !cue) return null;
  if(/^(?:click|select|pick|tap|choose|hit|press|touch|activate|point)\b/.test(s) && !cue) return null;
  if(/\b(?:delete|remove|password|dont|do not|never|cancel|sign out|log out|instead|and then)\b/.test(s)) return null;
  const account=/\b(?:account|profile|avatar)\b/.test(s);
  if(initial && !account) return null;
  if(cue) s=s.slice(cue.index+cue[0].length).trim();
  s=s.replace(/^(?:click on |click |the |one |that |my |personal |google |account |profile |avatar |is |name is |its |it is )+/,'')
    .replace(/(?:^| )(?:account|profile|avatar|the one|one|profile picture|account icon|profile icon|right there|on it|it|the)$/,'').trim();
  if(!s && !location && !account) return null;
  if(/^(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+)$/.test(s)) return {rank:s,location};
  if(!/^[\p{L}\p{N} @]*$/u.test(s) || s.length>60 || s.split(' ').length>6) return null;
  return {name:s,location};
}
export const screenWords=/\b(?:circle|circular|account|profile|avatar|click|select|press|tap|button|icon|black|dot|disk|login|tab|plus|seek|skip|rewind|seconds?|minutes?|timestamp)\b/;
export const denied=/\b(?:no|not|never|don'?t|cancel|stop|ignore|delete|remove|instead|without|type|write|and then)\b/;
export function learnedPreview(text,prediction){
  if(prediction.confidence<.68 || denied.test(text) ||
    !/\b(click|press|tap|hit|select|pick|choose|take me|open|find|point|meant|go to|pull up|show me|touch|activate|make|start|give me|bring up|create)\b/.test(text)) return null;
  const {location}=describe(text);
  if(prediction.label==='tab') return {label:'new tab',location:''};
  const label=prediction.label==='account'?'account':prediction.label==='circle'?'black circle':null;
  return label && {label,location};
}
