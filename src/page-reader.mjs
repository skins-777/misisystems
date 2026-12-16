// A page is untrusted display data, never another input to the command parser.
const screenAsk=/^(?:what (?:will|does) (?:this |the )?(?:button|link|control) do|what is (?:this |the )?(?:button|link|control)(?: for)?)$/;
const namedControlAsk=/^what (?:will |does )(?:the )?(?!this |that )(.+?) (button|link|control|tab)(?: do)?$/;
const namedControlIs=/^what is (?:the )?(?!this |that )(.+?) (button|link|control|tab)(?: for)?$/;

function normalizeQuestion(text){
  return text.toLowerCase().replace(/[?!.,'"]/g,'').trim();
}

export function namedControlQuestion(text){
  const question=normalizeQuestion(text);
  const match=namedControlAsk.exec(question) || namedControlIs.exec(question);
  if(!match) return null;
  const label=match[1].trim();
  if(!label || /^(?:the|a|an|this|that)$/.test(label)) return null;
  return {label,role:match[2]};
}

export function shortNamedControlLabel(label){
  const words=label.trim().split(/\s+/).filter(Boolean);
  return words.length===1 && words[0].length<4;
}

export function screenControlListing(text){
  return /^(?:what can i click(?: here)?|what (?:buttons|links|controls) (?:are )?(?:on (?:this|the) (?:page|screen)|here)|what are the (?:buttons|links|controls)(?: on (?:this|the) (?:page|screen))?|show (?:me )?(?:the )?(?:links|controls|buttons)|list (?:the )?(?:buttons|controls|links))$/.test(text)
    || screenAsk.test(text);
}

function pageReadStart(text){
  return /^(?:read (?:me )?(?:this|the|this page|the page|this screen|the screen|what's here|what is here)|what(?:'s| is) on (?:this|the) (?:page|screen))$/.test(text);
}

function readMorePhrase(text){
  return /^(?:read more|read the rest|read on|keep reading|continue reading|next part|keep going|go on)$/.test(text);
}

const ordinals='first second third fourth fifth sixth seventh eighth ninth tenth'.split(' ');

function controlLabels(page){
  return page.split('·').map(s=>s.trim()).filter(Boolean);
}

function resolveControlLabel(query,labels){
  const q=query.toLowerCase();
  const exact=labels.find(label=>label.toLowerCase()===q);
  if(exact) return exact;
  return labels.find(label=>{
    const lower=label.toLowerCase();
    return lower.startsWith(q+' ') || lower.includes(q);
  });
}

export function controlListFollowUp(text,labels=null){
  const question=normalizeQuestion(text);
  const ordinal=/^(?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?: one)?$/.exec(question);
  if(ordinal && labels?.length){
    const index=ordinals.indexOf(ordinal[1]);
    if(index>=0 && index<labels.length) return {label:labels[index],role:'control'};
  }
  const tell=/^tell me about (?:the )?(.+?)(?: (button|link|control|tab))?$/.exec(question);
  if(!tell) return null;
  const role=tell[2]||'control';
  let label=tell[1].trim();
  if(!label) return null;
  if(labels) label=resolveControlLabel(label,labels) ?? label;
  return {label,role};
}

export function pageReaderWanted(text,uncertain=false){
  const more=readMorePhrase(text);
  const list=screenControlListing(text) || namedControlQuestion(text);
  const read=pageReadStart(text);
  if(!more && !list && !read) return false;
  if(uncertain && !list) return false;
  return true;
}

export function pageReader(call){
  let cursor;
  function reset(){cursor=null;}
  function controlReply(result){
    if(result==='missing') return 'No matching control found';
    if(result==='ambiguous') return 'Several controls match';
    if(result==='changed') return 'Window changed';
    if(result==='browser') return 'Bring Chrome forward';
    if(!result.startsWith('control ')) return 'Can’t read this page';
    const body=result.slice(8);
    const split=body.indexOf('|');
    if(split<0) return 'Can’t read this page';
    let role=body.slice(0,split).toLowerCase();
    if(role==='hyperlink') role='link';
    const name=body.slice(split+1);
    return `${name} is a ${role}.`;
  }
  function wanted(text,uncertain=false){
    if(pageReaderWanted(text,uncertain)) return true;
    if(cursor?.kind!=='controls') return false;
    return !!controlListFollowUp(text,controlLabels(cursor.page));
  }
  async function read(text,hwnd,current,uncertain=false){
    const more=readMorePhrase(text);
    let named=namedControlQuestion(text);
    const list=screenControlListing(text);
    const read=pageReadStart(text);
    const listed=cursor?.kind==='controls' && cursor.hwnd===hwnd?controlLabels(cursor.page):null;
    const followUp=listed && controlListFollowUp(text,listed);
    let listControls=list;
    if(named && uncertain && shortNamedControlLabel(named.label)){
      listControls=true;
      named=null;
    }
    if(!more && !listControls && !named && !read && !followUp) return;
    if(!hwnd || hwnd==='0' || (more || followUp) && hwnd!==cursor?.hwnd) return more?'Say “read this page”':undefined;
    const target=followUp || named;
    const describeTarget=target && !followUp?target:null;
    const kind=more?cursor.kind:target?'control':listControls?'controls':'read';
    const previous=cursor;
    const controlsList=previous?.kind==='controls'?previous:null;
    reset();
    let result;
    try{
      result=await call('desktop',target?[kind,hwnd,target.role]:[kind,hwnd],undefined,target?.label);
    }catch{return 'Can’t read this page';}
    if(!current()) return;
    if(target){
      if(result==='missing' && describeTarget && shortNamedControlLabel(describeTarget.label)){
        try{result=await call('desktop',['controls',hwnd],undefined,undefined);}
        catch{return 'Can’t read this page';}
        if(!current()) return;
        if(!result.startsWith('page ')) return result==='changed'?'Window changed':'Bring Chrome forward';
        const page=result.slice(5).trim().replace(/\s+/g,' ');
        if(!page) return 'No visible text found';
        cursor={hwnd,kind:'controls',page,at:0};
        return page;
      }
      const reply=controlReply(result);
      if(controlsList) cursor=controlsList;
      return reply;
    }
    if(!result.startsWith('page ')) return result==='changed'?'Window changed':'Bring Chrome forward';
    const page=result.slice(5).trim().replace(/\s+/g,' ');
    if(!page) return 'No visible text found';
    if(more && previous.page!==page) return 'Page changed. Read again';
    let at=more?previous.at:0;
    if(at>=page.length) return 'End of visible text';
    let end=Math.min(at+43,page.length);
    if(end<page.length){
      const space=page.lastIndexOf(' ',end);
      if(space>at+18) end=space;
    }
    cursor={hwnd,kind,page,at:end+(page[end]===' '?1:0)};
    return page.slice(at,end)+(end<page.length?'…':'');
  }
  return {read,reset,wanted};
}