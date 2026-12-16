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

export function screenControlListing(text){
  return /^(?:what can i click(?: here)?|show (?:me )?(?:the )?(?:links|controls|buttons)|list (?:the )?(?:buttons|controls|links))$/.test(text)
    || screenAsk.test(text);
}

function pageReadStart(text){
  return /^(?:read (?:me )?(?:this|the|this page|the page|this screen|the screen|what's here|what is here)|what(?:'s| is) on (?:this|the) (?:page|screen))$/.test(text);
}

function readMorePhrase(text){
  return /^(?:read more|keep reading|continue reading|next part|keep going|go on)$/.test(text);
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
  async function read(text,hwnd,current){
    const more=readMorePhrase(text);
    const named=namedControlQuestion(text);
    const list=screenControlListing(text);
    const read=pageReadStart(text);
    if(!more && !list && !named && !read) return;
    if(!hwnd || hwnd==='0' || more && hwnd!==cursor?.hwnd) return 'Say “read this page”';
    const kind=more?cursor.kind:named?'control':list?'controls':'read';
    const previous=cursor;
    reset();
    let result;
    try{
      result=await call('desktop',named?[kind,hwnd,named.role]:[kind,hwnd],undefined,named?.label);
    }catch{return 'Can’t read this page';}
    if(!current()) return;
    if(named) return controlReply(result);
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
  return {read,reset};
}