import {native} from './ask-windows.mjs';
import {glide} from './glide.mjs';
import {accountClues,describe} from './screen-intent.mjs';

const letters=new Map('ay bee see dee ee eff gee aitch eye jay kay el em en oh pee cue are ess tee you vee doubleyou ex why zee'.split(' ').map((s,i)=>[s,String.fromCharCode(97+i)]));
const ranks='first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');
const counts='one two three four five six seven eight nine ten'.split(' ');
const soundsLikeGio=/^(?:geo|ji o|gee o|go|jeo|g eo|joe|gee iowa|gee i all|tio)$/;
// Must match the natural-mode listening idle in src/ask.mjs.
const confirmFor=15000;
export function controlLabel(label){
  const rank=/^(?:(\w+) (?:account|profile)|(?:account|profile)(?: number)? (\w+))$/.exec(label);
  if(rank){
    const word=rank[1]||rank[2];
    const index=Math.max(ranks.indexOf(word),counts.indexOf(word),/^(10|[1-9])$/.test(word)?+word-1:-1);
    if(index>=0) return 'account '+(index+1);
  }
  if(/^letter /.test(label) && letters.has(label.slice(7))) return letters.get(label.slice(7));
  const parts=label.replace(/^letters? /,'').replace(/double you/g,'doubleyou').split(/[ -]+/);
  if(parts.length>1 && parts.every(s=>/^[a-z]$/.test(s)||letters.has(s))) return parts.map(s=>letters.get(s)??s).join('');
  return label;
}

export function pointControl({dock,screen,send,reduced,call=native,teach,fallback,searchVideo}){
  let pending,origin,stop,timer,job,context;
  const aliases=new Map();
  function armCancel(){
    clearTimeout(timer);
    if(!pending) return;
    timer=setTimeout(()=>{context=null;pending=null;reset(true);send('feedback','Cancelled');},confirmFor);
  }
  function reset(fly=false){
    clearTimeout(timer);
    job?.abort();
    if(job?.visual && !dock.isDestroyed()) dock.setOpacity(1);
    job=null;
    pending=null;
    stop?.();
    if(!origin) return;
    if(!dock.isDestroyed()){
      dock.setIgnoreMouseEvents(false);
      send('pointer',null);
      if(fly) stop=glide(dock,screen,origin,reduced());
      else dock.setPosition(origin.x,origin.y);
    }
    origin=null;
  }
  async function run(args,text,done){
    const task=job=new AbortController();
    let result;
    try{
      if(text.split('|')[0]==='black circle'){
        task.visual=true;
        dock.setOpacity(0);
        await new Promise(resolve=>setTimeout(resolve,65));
        if(task.signal.aborted) return;
      }
      result=(await call('desktop',args,task.signal,text)).trim();
    }
    catch{result='error';}
    if(task.signal.aborted) return;
    if(task.visual && !dock.isDestroyed()) dock.setOpacity(1);
    job=null;
    return done(result);
  }
  function preview(label,hwnd,location='',phrase='',allowModel=false,name=''){
    if(phrase && allowModel && !name){
      label=aliases.get(hwnd+'|'+phrase)??label;
    }
    return locate({label,hwnd,location,phrase,allowModel,name});
  }
  function previewVideo(title,hwnd,searched=false){
    return locate({label:'video title',hwnd,title,searched});
  }
  function locate({label,hwnd,location='',phrase='',allowModel=false,name='',title,searched}){
    reset();
    context=null;
    if(!hwnd || hwnd==='0') return send('feedback','Focus the window first');
    const normalized=controlLabel(label);
    const details=context={label,hwnd,location,phrase,name,title,account:/^account(?: \d+)?$/.test(normalized)};
    const suffix=location?'|'+location:'';
    let text=title||normalized+suffix;
    if(details.account && name){
      const exact=controlLabel(name);
      text=['account',location,exact,...(soundsLikeGio.test(exact)?['gio']:[])].join('|');
    }
    // UI Automation will also validate the selected control on confirmation.
    send('feedback',title?'Finding video…':'Looking…');
    const show=result=>{
      const match=/^found ([A-Za-z0-9+/]{43}=) (-?\d+) (-?\d+)$/.exec(result);
      if(title && !match){
        details.waiting=['missing','ambiguous','browser','page'].includes(result);
        if(!details.waiting) context=null;
        details.search=!searched && !!searchVideo && ['missing','page','browser'].includes(result);
        const prompt=details.search?'Search YouTube for it?':({
          ambiguous:'Several matches. More title words?',
          missing:'No close match. Try another title',
          changed:'Page changed. Ask again',
          hidden:'Scroll to the video and retry'
        })[result]??'Can’t read video links';
        return send('feedback',prompt);
      }
      if(!match && details.account){
        if(result==='missing' || result==='ambiguous'){
          details.waiting=true;
          const prompt=result==='ambiguous'
            ? location?'Which name?':'Which one? Say a name or position'
            : name?'No match. Say “spell name”':'Which name?';
          return send('feedback',prompt);
        }
        context=null;
      }
      if(!match && !details.account && ['missing','ambiguous'].includes(result)) details.waiting=true;
      if(result==='missing' && allowModel && phrase && !['account','black circle'].includes(label)) fallback?.(phrase,hwnd);
      if(!match) return send('feedback',({browser:'Bring Chrome to the front',ambiguous:'Which one? Say where',changed:'Window changed',missing:label==='black circle'?'No clickable dark circle':label==='account'?'Which name?':label==='new tab'?'No new tab button':'Try “I meant…” + label'})[result]??'Can’t read that control');
      const p=screen.screenToDipPoint({x:+match[2],y:+match[3]});
      const a=screen.getDisplayNearestPoint(p).workArea;
      const x=Math.round(Math.max(a.x,Math.min(p.x-72,a.x+a.width-144)));
      const y=Math.round(Math.max(a.y,Math.min(p.y-72,a.y+a.height-180)));
      const dx=p.x-x,dy=p.y-y;
      if(dx<0||dx>144||dy<0||dy>180) return send('feedback','Control outside screen');
      origin=dock.getBounds();
      dock.setIgnoreMouseEvents(true);
      send('pointer',{x:dx,y:dy});
      stop=glide(dock,screen,{x,y},reduced(),()=>{
        pending={text,hwnd,key:match[1],phrase,label,title};
        send('feedback',title?'This video? Yes or no':label==='new tab'?'New tab? Yes or no':'This one? Yes or no');
        armCancel();
      });
    };
    if(title) return run(['title',hwnd],title,show);
    // Vosk regularly hears "Gio" as "Joe". Respect an actual Joe first.
    return run(['locate',hwnd],text,result=>{
      if(result==='missing' && soundsLikeGio.test(text.split('|')[0])){
        text='gio'+suffix;
        return run(['locate',hwnd],text,show);
      }
      show(result);
    });
  }
  function answer(text,hwnd,uncertain){
    const pick=pending,had=!!(job||origin||context?.waiting||pending);
    const last=context;
    context=null;
    reset(had);
    if(last?.title){
      if(/^(?:no|nope|cancel|stop|never mind|not that one)$/.test(text)){
        send('feedback','Cancelled');
        return true;
      }
      const yes=/^(?:yes|yeah|yep|yes please|go ahead|confirm|search for it|yes search for it)$/.test(text);
      if(last.waiting && yes){
        if(last.search && !uncertain && last.hwnd===hwnd) searchVideo(last.title,hwnd);
        else send('feedback','Please repeat the title');
        return true;
      }
      const correction=/^(?:no |i meant |the one |it(?:'s| is) )*(?:called |titled |that says |the one about |where it says |it says |about )(.+)$/.exec(text);
      if(correction || (last.waiting && !yes && /^(?:it starts with |it ends with |the title is |i meant )/.test(text))){
        const title=correction?.[1]??text.replace(/^(?:it starts with |it ends with |the title is |i meant )/,'');
        if(hwnd===last.hwnd && title) previewVideo(title,hwnd);
        else send('feedback','Window changed. Ask again');
        return true;
      }
      if(last.waiting && !last.search && !/^(?:open|click|play|search|move|go|switch|skip|type|scroll|close|tell|watch|select|press|tap|start|can you|could you)\b/.test(text)){
        if(hwnd===last.hwnd && text.length>2) previewVideo(text,hwnd);
        else send('feedback','Please repeat the title');
        return true;
      }
    }
    if(last?.account && /^(?:no|nope|cancel|stop|never mind|nevermind|not that one)$/.test(text)){
      send('feedback','Cancelled');
      return true;
    }
    if(last?.account){
      const clue=accountClues(text);
      if(clue){
        if(!hwnd || hwnd==='0' || hwnd!==last.hwnd){
          send('feedback','Window changed. Ask again');
          return true;
        }
        const location=clue.location||last.location;
        if(clue.rank) preview(clue.rank+' account',hwnd,location,last.phrase);
        else if(!clue.name && !last.name) preview(last.label,hwnd,location,last.phrase);
        else preview('account',hwnd,location,last.phrase,false,clue.name||last.name);
        return true;
      }
      if(last.waiting && /^(yes|yeah|yep|yes please|that one|click it|go ahead|confirm)$/.test(text)){
        context=last;
        send('feedback','Which account? Say a name or position');
        return true;
      }
    }
    if(last && hwnd===last.hwnd){
      const clarification=/^(?:no (?:i meant )?|i meant |where it says |the one (?:called|that says) )(.{1,60})$/.exec(text);
      if(clarification && !last.account && !last.title && !/[|\r\n]/.test(clarification[1])){
        const refined=describe(clarification[1]);
        preview(refined.label||last.label,hwnd,refined.location||last.location,last.phrase);
        return true;
      }
      const follow=describe(text.replace(/^(?:no |i meant |the one |that one )+/,''));
      if(follow.location && !follow.label){
        preview(last.label,hwnd,follow.location,last.phrase);
        return true;
      }
      if(/^(?:no |i meant )/.test(text) && ['account','black circle','new tab'].includes(follow.label)){
        preview(follow.label,hwnd,follow.location||last.location,last.phrase);
        return true;
      }
    }
    if(!had) return false;
    if(/^(?:yes|yes and learn that|yeah|yep|yes please|that one|click it|go ahead|confirm)$/.test(text)){
      if(!pick||uncertain||hwnd!==pick.hwnd){send('feedback','Please point again');return true;}
      send('feedback','Checking…');
      run([pick.title?'confirmtitle':'confirm',hwnd,pick.key],pick.text,result=>{
        send('feedback',({clicked:'Clicked',focused:'Field focused'})[result]??'Target changed. Cancelled');
        if(result==='clicked' && text==='yes and learn that' && pick.phrase && ['account','black circle','new tab'].includes(pick.label)){
          teach?.(pick.phrase,({'new tab':'tab','black circle':'circle',account:'account'})[pick.label]);
        }else if(result==='clicked' && text==='yes and learn that' && pick.phrase && !pick.title && !pick.text.includes('|')){
          if(aliases.size>=40) aliases.delete(aliases.keys().next().value);
          aliases.set(hwnd+'|'+pick.phrase,pick.label);
          send('feedback','Learned for this window');
        }
      });
      return true;
    }
    if(/^(?:no|nope|cancel|stop|never mind|not that one)$/.test(text)){
      send('feedback','Cancelled');
      return true;
    }
    return false;
  }
  function spell(hwnd,name){
    const last=context;
    if(!last?.account) return preview(name,hwnd);
    if(last.hwnd!==hwnd){context=null;reset();return send('feedback','Window changed. Ask again');}
    return preview('account',hwnd,last.location,last.phrase,false,name);
  }
  function dismiss(){
    clearTimeout(timer);
    stop?.();
    stop=null;
    job?.abort();
    if(job?.visual && !dock.isDestroyed()) dock.setOpacity(1);
    job=null;
    if(!origin) return;
    if(!dock.isDestroyed()){
      dock.setIgnoreMouseEvents(false);
      send('pointer',null);
    }
    origin=null;
  }
  return {dismiss,refresh:armCancel,reset:()=>{context=null;pending=null;reset();},preview,previewVideo,answer,spell,
    beginSpelling:()=>{if(!context?.account) context=null;reset();}};
}
