const input=document.querySelector('#key');
const wake=document.querySelector('#wake');
let mode='off';
const [save,remove]=document.querySelectorAll('form button');
const done=document.querySelector('#done');
done.onclick=()=>window.close();
window.addEventListener('keydown',e=>{if(e.key==='Escape')window.close();});
async function update(command) {
  done.disabled=save.disabled=remove.disabled=wake.disabled=true;
  const result=await window.miso.key(command,command==='save'?input.value.trim():'',wake.value);
  if(command!=='wake') input.value='';
  done.disabled=save.disabled=remove.disabled=wake.disabled=false;
  const status=document.querySelector('[role=status]');
  if(result.error) { wake.value=mode; status.textContent=result.error; return; }
  wake.querySelector('[value="on"]').disabled=!result.configured;
  wake.value=mode=result.mode;
  const commands='Say “Hey Miso”, pause, then try “come here”, “move out of the way”, “look at this”, “what are you doing”, “dance”, “spin”, “jump”, “hello”, “thank you” or “go to sleep”. “Hey Mochi” still wakes during the transition. Audio stays on this device.';
  document.querySelector('#hint').textContent={
    off:'Choose React only to try Miso without an API key.',
    local:commands,vosk:commands,
    natural:'Say “Miso” or “Hey Miso”, wait for Listening, then try “open a new tab” in Chrome or “skip to two minutes” on YouTube. “Mochi” still wakes during the transition. Live words appear on screen. Speech stays local. Nearby voices can trigger actions.',
    on:'Wait for Listening, then ask. A pause sends the question. Background speech can trigger this too. Press Esc to cancel.'
  }[mode];
  remove.hidden=!result.configured;
  save.textContent=result.configured?'Replace key':'Save key';
  status.textContent=result.configured?'Saved in Windows Credential Manager.':'Stored locally in Windows Credential Manager.';
  if(command==='save') window.close();
}
document.querySelector('form').onsubmit=e=>{ e.preventDefault(); update('save'); };
remove.onclick=()=>update('remove');
wake.onchange=()=>update('wake');
update('status');
