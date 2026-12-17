const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
export function direction(input){
  const s=input.toLowerCase().replace(/[?.,!-]/g,' ').trim().replace(/\s+/g,' ').replace(/^moved to /,'move to ')
    .replace(/^(?:(?:hey )?(?:miso|mee so|mochi|mo chi)|please|(?:can|could|would|will) you) /,'')
    .replace(/^(?:please |(?:can|could|would|will) you )*/,'')
    .replace(/^(?:(?:move|go|fly|float|head|slide|get|scoot|stay|come|park)(?: yourself)?(?: over)? )?(?:(?:to|in|at) )?(?:the )?/,'')
    .replace(/ (?:of (?:my |the )?screen|please)$/,'').replace(/ (?:corner|side|edge)$/,'')
    .replace(/\b(?:upper|up)\b/,'top').replace(/\b(?:lower|down)\b/,'bottom')
    .replace(/\b(?:centre|middle)\b/,'center').replace(/ hand\b/,'');
  const words=s.split(' ');
  if(words.length>2 || words.some(w=>!['left','right','top','bottom','center'].includes(w))) return null;
  const x=words.find(w=>w==='left'||w==='right'),y=words.find(w=>w==='top'||w==='bottom');
  if(words.length===2 && !(x&&y) && !(words.includes('center')&&(x||y))) return null;
  return {horizontal:x??'center',vertical:y??'center'};
}
export function destination(action,box,area,pointer){
  const {width:w,height:h}=box;
  const left=area.x+16,right=area.x+area.width-w-16;
  const top=area.y+16,bottom=area.y+area.height-h-16;
  if(typeof action==='object'){
    if('x' in action) return action;
    return {x:Math.round(({left,right})[action.horizontal]??(left+right)/2),
      y:Math.round(({top,bottom})[action.vertical]??(top+bottom)/2)};
  }
  if(action==='come'){
    const x=pointer.x+32<=right ? pointer.x+32 : pointer.x-w-32;
    return {x:clamp(x,left,right),y:clamp(pointer.y-72,top,bottom)};
  }
  const candidates=[{x:left,y:top},{x:right,y:top},{x:left,y:bottom},{x:right,y:bottom}];
  const cost=p=>Math.hypot(p.x-box.x,p.y-box.y)
    +(Math.hypot(p.x-box.x,p.y-box.y)<80?100000:0)
    +(Math.hypot(p.x+w/2-pointer.x,p.y+h/2-pointer.y)<190?200000:0);
  return candidates.sort((a,b)=>cost(a)-cost(b))[0];
}

export function glide(dock,screen,action,reduced,arrive){
  const from=dock.getBounds();
  const pointer=screen.getCursorScreenPoint();
  const area=(action==='come'||typeof action==='object'?screen.getDisplayNearestPoint(pointer):screen.getDisplayMatching(from)).workArea;
  const to=destination(action,from,area,pointer);
  const dx=to.x-from.x,dy=to.y-from.y;
  const duration=clamp(410+Math.hypot(dx,dy)*.24,440,1150);
  if(reduced){ dock.setPosition(to.x,to.y); arrive?.(); return ()=>{}; }
  const start=performance.now();
  const timer=setInterval(()=>{
    if(dock.isDestroyed() || !dock.isVisible()) return clearInterval(timer);
    const t=Math.min(1,(performance.now()-start)/duration);
    const ease=t*t*t*(10-15*t+6*t*t);
    const arc=Math.min(64,Math.hypot(dx,dy)*.1,Math.max(0,Math.min(from.y,to.y)-area.y));
    dock.setPosition(Math.round(from.x+dx*ease),Math.round(from.y+dy*ease-arc*Math.sin(Math.PI*ease)));
    if(t>=1){
      clearInterval(timer);
      if(arrive) arrive();
      else dock.webContents.send('voice',{command:'land'});
    }
  },16);
  return ()=>clearInterval(timer);
}
