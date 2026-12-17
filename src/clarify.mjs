import {videoCandidate} from './result-intent.mjs';
import {desktopRequest} from './voice-actions.mjs';

const openFor=15000;

// Keep only explicitly taught, closed-vocabulary shortcuts in this process.
export function videoDialogue(){
  const choices=new Map();
  let pending,timer;
  function reset(){
    clearTimeout(timer);
    pending=null;
  }
  function hold(next){
    clearTimeout(timer);
    pending=next;
    timer=setTimeout(()=>{ if(pending===next) pending=null; },openFor);
    timer.unref?.();
  }
  function refresh(){
    if(!pending) return;
    if(pending.until) pending={...pending,until:Date.now()+openFor};
    hold(pending);
  }
  function dismiss(){
    clearTimeout(timer);
    if(pending?.until) pending={...pending,until:Date.now()+openFor};
  }
  async function respond(input,hwnd,uncertain,results,current){
    const text=input.toLowerCase().trim().replace(/^(?:hey )?(?:miso|mee so|mochi) /,'')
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
    const answer=previous && !previous.asked && /^(?:i meant |play |pick |click )?(?:the )?(?:(?:video |result )?(?:number )?)?(top|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|one|two|three|four|five|six|seven|eight|nine|ten|10|[1-9]|other)(?: one| video| result)?( and remember that)?$/.exec(text);
    // "Which item? Say its full name" has no results page. The next utterance
    // is the title, unless it is a cancel, a fresh command, or the window changed.
    if(previous?.asked==='item' && previous.until>Date.now() && !alias && !vague && !desktopRequest(text)){
      if(previous.hwnd!==hwnd) return {message:'Window changed'};
      const title=text.replace(/^(?:(?:the |a )?(?:video |clip )?(?:called |titled |named |that says )?)/,'')
        .replace(/^(?:play|open|watch|click) /,'').trim();
      if(title) return {request:{kind:'videoTitle',title}};
    }
    if(!alias && !vague && !answer) return null;
    if(answer && previous.hwnd!==hwnd) return {message:'Window changed'};
    const page=await results(hwnd);
    if(!current()) return null;
    if(answer && (!page || previous.page!==page)) return {message:'Results changed'};
    if(!page){
      hold({hwnd,asked:'item',until:Date.now()+openFor});
      return {message:'Which item? Say its full name'};
    }
    if(answer && !uncertain){
      const pick=answer[1]==='other'?'second':answer[1];
      const index=videoCandidate('play video '+pick,true).index;
      const save=previous.alias && answer[2];
      return {request:{kind:'play',index,page},remember:save?()=>choices.set(previous.alias,index):null};
    }
    if(alias && !uncertain && choices.has(text)) return {request:{kind:'play',index:choices.get(text),page}};
    const kept=answer?{...previous,until:Date.now()+openFor}:{hwnd,page,alias:alias && !uncertain?text:null,until:Date.now()+openFor};
    hold(kept);
    return {message:'Which video? Say first, second…'};
  }
  return {respond,reset,refresh,dismiss};
}
