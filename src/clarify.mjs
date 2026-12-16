import {videoCandidate} from './result-intent.mjs';

// Keep only explicitly taught, closed-vocabulary shortcuts in this process.
export function videoDialogue(){
  const choices=new Map();
  let pending;
  function reset(){pending=null;}
  async function respond(input,hwnd,uncertain,results,current){
    const text=input.toLowerCase().trim().replace(/^(?:hey )?mochi /,'')
      .replace(/^(?:please |(?:can|could|would) you )+/,'').replace(/ please$/,'');
    const previous=pending;
    reset();
    if(!uncertain && text==='forget video shortcuts'){
      choices.clear();
      return {message:'Shortcuts cleared'};
    }
    if(previous && /^(?:cancel|stop|no|never mind|nevermind)$/.test(text)) return {message:'Cancelled'};
    const alias=/^(?:play|open|watch) my (?:usual|usual pick|usual video|favorite|default)$/.test(text);
    const vague=/^(?:play|watch|open|click)(?: on)? (?:it|that|this|one|(?:the |a |this |that )?(?:video|result|one|clip))$/.test(text);
    const answer=previous && /^(?:i meant |play |pick |click )?(?:the )?(?:(?:video |result )?(?:number )?)?(top|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|one|two|three|four|five|six|seven|eight|nine|ten|10|[1-9])(?: one| video| result)?( and remember that)?$/.exec(text);
    if(!alias && !vague && !answer) return null;
    if(answer && previous.hwnd!==hwnd) return {message:'Window changed'};
    const page=await results(hwnd);
    if(!current()) return null;
    if(answer && (!page || previous.page!==page)) return {message:'Results changed'};
    if(!page) return {message:'Which item? Say its full name'};
    if(answer && !uncertain){
      const index=videoCandidate('play video '+answer[1],true).index;
      const save=previous.alias && answer[2];
      return {request:{kind:'play',index,page},remember:save?()=>choices.set(previous.alias,index):null};
    }
    if(alias && !uncertain && choices.has(text)) return {request:{kind:'play',index:choices.get(text),page}};
    pending=answer?previous:{hwnd,page,alias:alias && !uncertain?text:null};
    return {message:'Which video? Say first, second…'};
  }
  return {respond,reset};
}
