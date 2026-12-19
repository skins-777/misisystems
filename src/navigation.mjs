// Only repair the request lead-in. Dictation, searches, titles and names
// must keep their own wording, including past tense verbs.
const lead=/^(?:(?:(?:hey )?(?:mochi|mo chi|mow chee|miso|me so|mee so)|hey|okay|ok|um|uh|please|just|would you mind|(?:can|could|would|will|shall) (?:you|we)|i (?:want|need) you to|i(?:'d| would) like (?:you )?to|let'?s|let us|go ahead and),? )+/;
export function requestBody(raw){
  const text=raw.toLowerCase().replace(/’/g,"'").trim().replace(/[?!.]+$/,'').replace(/\s+/g,' ');
  const command=text.replace(lead,'');
  if(!/\b(?:you|we|please|let'?s|let us|go ahead)\b/.test(text.slice(0,text.length-command.length))) return command;
  return command.replace(/^(?:opened|opening|opens) /,'open ')
    .replace(/^clicked /,'click ').replace(/^played /,'play ')
    .replace(/^searched /,'search ').replace(/^switched /,'switch ');
}

const sites={youtube:'open',google:'google'};
export function siteName(request){
  return request?.kind==='open'?'YouTube':request?.kind==='google'?'Google':null;
}
function siteText(raw){
  return requestBody(raw).replace(/\byou[\s-]+tube\b/g,'youtube')
    .replace(/\b(?:youtube|google)(?: dot |\.?)com\b/g,s=>s.startsWith('you')?'youtube':'google')
    .replace(/(?: please| for me| for us| right now| really quick| real quick| if you can)+$/,'')
    .replace(/^(?:in|on|using) (?:my |the )?(?:google )?chrome(?: browser)? /,'')
    .replace(/ (?:in|on|with|using) (?:my |the )?(?:google )?chrome(?: browser)?$/,'');
}
const prohibited=/\b(no|not|never|don'?t|didn'?t|shouldn'?t|stop|cancel|instead|without|unless|except|then|or|delete|close|ignore|type|enter|write|search|click|play|video|watch|switch|previous|last|back|current|existing|same|history|password|incognito|private|why|when|how|what|did|if)\b/;
export function siteRequest(raw){
  const text=siteText(raw);
  if(prohibited.test(text)) return null;
  const action=/^(?:open(?: up)?|launch|start|load|visit|add|create|make|pull up|bring up|get(?: me| us)?|give (?:me|us)|take (?:me|us) to|go to|head to|put|bring (?:me|us) to|show me) /;
  const body=text.replace(action,'').replace(/^(?:a |the |another |one more )/,'');
  const dest=/\b(youtube|google)\b/.exec(body)?.[1];
  if(!dest) return null;
  const kind=sites[dest];
  const shape=body.replace(dest,'site').replace(/\b(?:brand new|fresh|another|separate|blank)\b/g,'new')
    .replace(/\b(?:browser|chrome) tab\b/g,'tab');
  // A destination can come before, after, or inside the tab request.
  if(/^(?:new )?site tab$/.test(shape) ||
     /^(?:new )?tab (?:for|to|with|on|at|and (?:go to|open|load|pull up)) site$/.test(shape) ||
     /^site (?:in|into|on|as) (?:a |its own |my |the )?(?:new )?tab$/.test(shape)) return {kind,newTab:true};
  if(shape==='site' && body!==text && action.test(text)) return {kind};
  return null;
}

// For less literal wording, let the model propose a tab and require a
// confirmation. The model cannot supply URLs, choose a site or trigger a click.
export function siteSuggestion(raw){
  // Corrections from the synthetic voice fixtures belong only on the
  // confirmation path. "Job" in a search or in dictation stays literal.
  const text=siteText(raw)
    .replace(/^(open(?: up)? )you tab (in a new tab)$/,'$1youtube $2')
    .replace(/^(open(?: up)? (?:a |the )?(?:youtube|google)) and a new tab$/,'$1 in a new tab')
    .replace(/^(open(?: up)? (?:a |the )?(?:new )?(?:youtube|google)) (?:job|tag|cab)$/,'$1 tab')
    .replace(/^(open(?: up)? a new) (?:job|tag|cab) for (youtube|google)$/,'$1 tab for $2');
  const destinations=text.match(/\b(?:youtube|google)\b/g);
  if(destinations?.length!==1 || prohibited.test(text) || !/\b(?:tab|tabs|tap|page|browser|window)\b/.test(text) ||
     /\b(?:yesterday|earlier|already|said|asked|dictate|and|should|couldn't|wouldn't)\b/.test(text)) return null;
  return {request:{kind:sites[destinations[0]],newTab:true},text:text.replace(destinations[0],'site').replace(/\btap\b/g,'tab')};
}

export function suggestTab(head,text,vector){
  if(/\b(?:move|drag|pin|mute|reload|rearrange|restore|duplicate|minimize|maximize|window)\b/.test(text)) return false;
  return vector.reduce((score,x,i)=>score+head.weights[i]*x,head.bias)>=head.threshold;
}
