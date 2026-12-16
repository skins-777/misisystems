import assert from 'node:assert/strict';
import {desktopRequest} from '../src/voice-actions.mjs';
import {desktopActions} from '../src/desktop-actions.mjs';
import {browserDialogue} from '../src/browser-dialogue.mjs';

// Replace both OS boundaries. There is no way to send input or start
// Chrome from here. Check the final state, including the original tab.
export async function simulateTabs(phrase,kind,confirm=false){
  for(const answer of confirm?['yes','no','changed']:['direct']){
    const tabs=['original'];
    let selected=0,job;
    const controls=desktopActions({
      launch:async()=>{throw Error('Unexpected launch');},
      control:async(cmd,[action,hwnd],signal,value)=>{
        if(cmd!=='desktop' || hwnd!=='42' || signal.aborted) return 'changed';
        if(action==='sitetab'){
          tabs.push(value);
          selected=tabs.length-1;
          return 'opened';
        }
        if(action==='switchtab' && value==='previous' && selected>0){
          selected--;
          return 'switched';
        }
        return 'invalid';
      }
    });
    const feedback=[];
    const say=text=>feedback.push(text);
    const execute=(request,hwnd)=>job=controls.run(request,say,hwnd);
    const dialog=browserDialogue({controls,say,execute});
    if(confirm){
      dialog.offerSite('42',confirm);
      assert.equal(job,undefined);
      dialog.respond(answer==='no'?'no':'yes',answer==='changed'?'43':'42');
      await job;
    }else await execute(desktopRequest(phrase),'42');
    if(answer==='no'||answer==='changed'){
      assert.equal(job,undefined,phrase);
      assert.deepEqual(tabs,['original'],phrase);
      continue;
    }
    assert.deepEqual(tabs,['original',kind],phrase);
    assert.equal(selected,1,phrase);
    assert.equal(controls.exists(),kind==='open',phrase);
    assert.equal(feedback.at(-1),kind==='open'?'YouTube':'Google',phrase);
    await execute(desktopRequest('go back to the previous tab'),'42');
    assert.equal(tabs[selected],'original',phrase);
    assert.equal(feedback.at(-1),'Tab selected',phrase);
  }
}
