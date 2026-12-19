const input=document.querySelector('#key');
const wake=document.querySelector('#wake');
const profile=document.querySelector('#profile');
const preset=document.querySelector('#preset');
const voice=document.querySelector('#voice');
const memory=document.querySelector('#memory');
const forget=document.querySelector('#forget');
let mode='off';
let confirmed=null;
const [save,remove]=document.querySelectorAll('form button');
const done=document.querySelector('#done');
done.onclick=()=>window.close();
window.addEventListener('keydown',e=>{if(e.key==='Escape')window.close();});
function setCompanionBusy(busy){
  done.disabled=save.disabled=remove.disabled=wake.disabled=profile.disabled=preset.disabled=voice.disabled=memory.disabled=forget.disabled=busy;
}
function fillCompanion(state){
  if(!state || state.error) return;
  confirmed=state;
  if(state.profiles?.length){
    profile.replaceChildren(...state.profiles.map(item=>{
      const option=document.createElement('option');
      option.value=item.id;
      option.textContent=item.displayName+' · '+item.wakeWord;
      return option;
    }));
  }
  profile.value=state.profile;
  preset.replaceChildren(...(state.presets||[]).map(item=>{
    const option=document.createElement('option');
    option.value=item.id;
    option.textContent=item.label;
    return option;
  }));
  preset.value=state.preset;
  voice.value=state.voice;
  memory.checked=!!state.persistMemory;
  const wakeLabel=document.querySelector('label[for="wake"]');
  if(wakeLabel && state.wakeWord) wakeLabel.textContent='“'+state.wakeWord+'”';
  document.querySelector('h1').textContent='Ask '+state.displayName;
  document.querySelector('#local').textContent=state.switchMessage || (state.displayName+' talks through a local brain and voice on 127.0.0.1. Desktop commands stay instant. If llama-server or the voice engine is not running, the reply stays on screen.');
  refreshHint();
}
function refreshHint(){
  const name=confirmed?.displayName || document.querySelector('h1').textContent.replace(/^Ask /,'') || 'Mochi';
  const wakeWord=confirmed?.wakeWord || document.querySelector('label[for="wake"]').textContent.replace(/[“”]/g,'') || 'Hey Mochi';
  const commands='Say “'+wakeWord+'”, pause, then try “come here”, “move out of the way”, “look at this”, “what are you doing”, “dance”, “spin”, “jump”, “hello”, “thank you” or “go to sleep”. Audio stays on this device.';
  document.querySelector('#hint').textContent={
    off:'Choose React only to try '+name+' without an API key.',
    local:commands,vosk:commands,
    natural:'Say “'+name+'”, wait for Listening, then try “open a new tab” in Chrome or “skip to two minutes” on YouTube. Open questions go to the local brain. Live words appear on screen. Speech stays local. Nearby voices can trigger actions.',
    on:'Wait for Listening, then ask. A pause sends the question. Background speech can trigger this too. Press Esc to cancel.'
  }[mode];
}
async function updateCompanion(command,value){
  setCompanionBusy(true);
  const state=await window.miso.companion(command,value,confirmed?.profile);
  setCompanionBusy(false);
  if(state?.error){
    if(confirmed) fillCompanion(confirmed);
    document.querySelector('#local').textContent=state.error;
    return;
  }
  fillCompanion(state);
}
async function update(command) {
  done.disabled=save.disabled=remove.disabled=wake.disabled=profile.disabled=preset.disabled=voice.disabled=true;
  const result=await window.miso.key(command,command==='save'?input.value.trim():'',wake.value);
  if(command!=='wake') input.value='';
  done.disabled=save.disabled=remove.disabled=wake.disabled=profile.disabled=preset.disabled=voice.disabled=false;
  const status=document.querySelector('[role=status]');
  if(result.error) { wake.value=mode; status.textContent=result.error; return; }
  wake.querySelector('[value="on"]').disabled=!result.configured;
  wake.value=mode=result.mode;
  refreshHint();
  remove.hidden=!result.configured;
  save.textContent=result.configured?'Replace key':'Save key';
  status.textContent=result.configured?'Saved in Windows Credential Manager.':'Stored locally in Windows Credential Manager.';
  if(command==='save') window.close();
}
document.querySelector('form').onsubmit=e=>{ e.preventDefault(); update('save'); };
remove.onclick=()=>update('remove');
wake.onchange=()=>update('wake');
profile.onchange=()=>updateCompanion('profile',profile.value);
preset.onchange=()=>updateCompanion('preset',preset.value);
voice.onchange=()=>updateCompanion('voice',voice.value);
memory.onchange=()=>updateCompanion('memory',memory.checked);
forget.onclick=()=>updateCompanion('reset-memory');
updateCompanion('status');
update('status');
