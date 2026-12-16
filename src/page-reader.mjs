// A page is untrusted display data, never another input to the command parser.
export function pageReader(call){
  let cursor;
  function reset(){cursor=null;}
  async function read(text,hwnd,current){
    const more=/^(?:read more|keep reading|continue reading|next part|keep going|go on)$/.test(text);
    const screenAsk=/^(?:what (?:will|does) (?:this |the )?(?:button|link|control) do|what is (?:this |the )?(?:button|link|control)(?: for)?)$/;
    const list=/^(?:what can i click(?: here)?|show (?:me )?(?:the )?(?:links|controls|buttons)|list (?:the )?(?:buttons|controls|links))$/.test(text)||screenAsk.test(text);
    if(!more && !list && !/^(?:read (?:me )?(?:this|the|this page|the page|this screen|the screen|what's here|what is here)|what(?:'s| is) on (?:this|the) (?:page|screen))$/.test(text)) return;
    if(!hwnd || hwnd==='0' || more && hwnd!==cursor?.hwnd) return 'Say “read this page”';
    const kind=more?cursor.kind:list?'controls':'read';
    const previous=cursor;
    reset();
    let result;
    try{result=await call('desktop',[kind,hwnd]);}catch{return 'Can’t read this page';}
    if(!current()) return;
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
