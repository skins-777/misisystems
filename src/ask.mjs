import { app, globalShortcut, ipcMain, screen, session, dialog, nativeTheme } from 'electron';
import { direction,glide } from './glide.mjs';
import {pointControl} from './point-control.mjs';
import {accountClues,describe,denied,screenWords} from './screen-intent.mjs';
import { Worker } from 'node:worker_threads';
import { desktopRequest, repeatRequest } from './voice-actions.mjs';
import { videoDialogue } from './clarify.mjs';
import {browserDialogue,correctedMediaRequest,correctedTabRequest} from './browser-dialogue.mjs';
import {browserRequest} from './browser-intent.mjs';
import {pageReader} from './page-reader.mjs';
import {webCandidate} from './web-intent.mjs';
import {seekCandidate} from './seek-intent.mjs';
import {needsReview,reviewedCommand,transcribe} from './second-listen.mjs';
import {requestBody,siteRequest,siteSuggestion} from './navigation.mjs';
import { videoCandidate,videoTitleRequest } from './result-intent.mjs';
import { desktopActions } from './desktop-actions.mjs';
import { repoTaskDialogue } from './repo-task-dialogue.mjs';
import { currentRepositoryRequest, useSampleRequest } from './repo-tasks.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildAsk, native, snapshot, listenForWake } from './ask-windows.mjs';
import { AskError, explain } from './vision.mjs';
import { createCompanion } from './companion.mjs';
import { openQuestionWanted } from './conversation.mjs';
import { createAskSession } from './ask-session.mjs';
import { createTurnFeedback } from './turn-feedback.mjs';
import { createSpeakCancel, registerSpeakEscape } from './speak-cancel.mjs';
import {
  codeExplainRequest, codeExplainContinueRequest, codeExplainPreviousRequest, codeExplainRestartRequest,
  codeChangeSummaryRequest, codeDiffViewerRequest, codeExplainRepeatRequest, declinedOpenQuestion, idleDismissReply,
  namedChangeFileHint, namedChangeSummaryRequest, openChangedFileHint, openFirstChangedFileRequest,
  chooseGitRepositoryRequest, chooseGitRepositoryAndBeginWalkthroughRequest, chooseGitRepositoryAndRunTestsRequest,
  firstChangedFile,
  beginChangesWalkthroughRequest,
} from './code-question.mjs';

function wakeMode(value,configured) {
  if(value==='natural'||value==='youtube') return 'natural';
  if(value==='vosk') return 'vosk';
  if(value==='on' && configured) return 'on';
  return value==='local' || value==='on' ? 'local' : 'off';
}

export async function setupAsk({dock,createWindow,pointAt,hide,blocked,explainChange,summarizeChanges,openDiffViewer,openChangedFile,beginChangesWalkthrough,chooseGitRepositoryAndBeginWalkthrough,chooseGitRepositoryAndRunTests,chooseGitRepository,useSample,repositoryStatus,runRepoTests,runRepoPackageScript,repoName,test}) {
  let active, settings, configured=false, ready=false, serial=0;
  const companion=test?.companion ?? await createCompanion({userData:app.getPath('userData')});
  let speakTurn=0, escapeSpeak=false, converseAbort=null;
  const turns=createAskSession({
    idleMs:15000,
    inferMs:45000,
    speakMs:32000,
    playMs:45000,
    onIdle:()=>sleep(true),
    onSpeakStart:()=>{ if(!escapeSpeak) escapeSpeak=registerSpeakEscape(globalShortcut,speakCancel.cancelSpeech); },
    onSpeakEnd:()=>{ if(escapeSpeak){ globalShortcut.unregister('Escape'); escapeSpeak=false; } },
  });
  const speakCancel=createSpeakCancel({
    turns,
    bumpTurn:()=>{ speakTurn++; },
    cancelSynthesis:()=>companion.cancelSpeech(),
    stopPlayback:()=>{ if(!dock.isDestroyed()) dock.webContents.send('voice',{command:'speak-stop'}); },
    releaseNative:()=>stopWake?.release?.(),
  });
  function stopSpeech(){ speakCancel.stopSpeech(); }
  async function speakAloud(text){
    if(!text || test) return;
    const turn=++speakTurn;
    companion.cancelSpeech();
    stopWake?.hold?.();
    if(!dock.isDestroyed()) dock.webContents.send('voice',{command:'speak-stop'});
    try{
      const result=await companion.speak(text);
      if(turn!==speakTurn || dock.isDestroyed() || result?.fallback || !result?.bytes){
        if(turn===speakTurn){
          turns.fallback();
          stopWake?.release?.();
        }
        return;
      }
      const play=turns.playback();
      stopWake?.hold?.();
      dock.webContents.send('voice',{command:'speak',id:{play,bytes:result.bytes,mime:result.mime||'audio/wav'}});
    }catch{
      if(turn===speakTurn){
        turns.fallback();
        stopWake?.release?.();
      }
    }
  }
  const send = (command,id,origin) => {
    if(command==='feedback' && origin!=null && (origin!==token || !awake)) return;
    dock.webContents.send('voice',{command,id});
    if(command==='feedback' && typeof id==='string') void speakAloud(id);
  };
  const turnFeedback=createTurnFeedback({
    getToken:()=>token,
    isAwake:()=>!!awake,
    speak:text=>send('feedback',text),
  });
  const sayTurn=(text,origin)=>{
    if(origin==null) return send('feedback',text);
    if(turnFeedback(text,origin)) return;
  };
  function publishProfile(){
    if(dock.isDestroyed()) return;
    const snap=companion.snapshot();
    send('profile',{displayName:snap.displayName,wakeWord:snap.wakeWord});
  }
  const preference=join(app.getPath('userData'),'hey-mochi.txt');
  let mode='off', stopWake, quitting=false, awake;
  let stopFlight;
  let worker,token=0;
  const controls=test?.controls??desktopActions();
  const natural=()=>mode==='natural';
  let target='',heard='',selection,lastAction;
  const dialogue=videoDialogue();
  const reader=pageReader(test?.locate??native);
  const browser=browserDialogue({controls,say:sayTurn,execute,
    teach:(text,teach)=>worker?.postMessage({token,text,teach})});
  const repoTasks=repoTaskDialogue({
    say: sayTurn,
    runTests: runRepoTests ?? (async () => 'Tests are not available here.'),
    runPackageScript: runRepoPackageScript ?? undefined,
    repoName: repoName ?? (() => ''),
  });
  const pointer=pointControl({dock,screen,send,call:test?.locate,reduced:()=>nativeTheme.shouldUseReducedMotion,
    searchVideo:async(query,hwnd)=>{
      const turn=token;
      const win=await execute({kind:'search',query},hwnd);
      if(!win?.handle) return;
      // Wait for navigation before consulting the new foreground tab. An
      // unrelated command, window change or timeout cancels the preview.
      const current=()=>awake && turn===token && !settings && !active && !blocked() && dock.isVisible();
      for(let i=0;i<10 && current();i++){
        await delay(350);
        if(!current()) return;
        const page=await controls.results(win.handle);
        if(page && current()){
          await delay(550);
          if(current() && page===await controls.results(win.handle) && current())
            return pointer.previewVideo(query,win.handle,true);
          return;
        }
      }
      if(current()) send('feedback','Bring YouTube results forward');
    },
    fallback:(text,hwnd)=>worker?.postMessage({token,text,hwnd,fallback:true}),
    teach:(text,teach)=>worker?.postMessage({token,text,teach})});
  function rememberRun(request,hwnd){
    if(!request || !hwnd || hwnd==='0' || request.kind==='named') return;
    lastAction={request,hwnd};
  }
  function execute(request,hwnd,remember){
    const current=token;
    const feedback=label=>{
      if(!awake || token!==current) return;
      if(remember && (label==='Clicked'||label==='Video '+(request.index+1))){
        remember();
        label='Saved until quit';
      }
      send('feedback',label);
    };
    if(request.kind==='play') feedback('Finding video '+(request.index+1));
    if(request.newTab) feedback('Opening tab…');
    rememberRun(request,hwnd);
    return controls.run(request,feedback,hwnd).catch(()=>feedback('Control unavailable'));
  }
  function missed(text){
    const display=/^(?:type|enter|write)\b/.test(text)?'Dictation unclear':text?'Heard “'+text+'”':'Say a shorter request';
    send('feedback',display);
  }
  async function converse(text){
    const turn=token;
    const held=turns.token();
    if(!text) return missed(text);
    converseAbort?.abort();
    converseAbort=new AbortController();
    const signal=converseAbort.signal;
    turns.infer(held);
    stopWake?.hold?.();
    send('transcript','Thinking…');
    let reply;
    try{
      reply=await companion.converse(text,{signal});
    }catch(error){
      if(error?.name==='AbortError' || signal.aborted) return;
      reply=error?.message;
    }
    if(!turns.current(held)) return;
    if(!awake || token!==turn || settings || active || blocked() || signal.aborted){
      stopWake?.release?.();
      return;
    }
    send('feedback',reply);
  }
  function prepare(){
    if(worker) return;
    const instance=worker=new Worker(new URL('./intent-worker.mjs',import.meta.url));
    instance.on('message',result=>{
      if(instance!==worker || !awake || result.token!==token) return;
      if(result.taught) return send('feedback','Learned for this session');
      if(result.askTime){ browser.bind(result.token); return browser.offerTime(result.hwnd); }
      if(result.seek && !settings && !active && !blocked() && dock.isVisible()){
        browser.bind(result.token);
        return browser.offerSeek(result.hwnd,result.seek);
      }
      if(result.site && !settings && !active && !blocked() && dock.isVisible()){
        browser.bind(result.token);
        return browser.offerSite(result.hwnd,result.site);
      }
      if(result.preview && !settings && !active && !blocked() && dock.isVisible()){
        stopFlight?.();
        return pointer.preview(result.preview.label,result.hwnd,result.preview.location,result.text,!!result.web);
      }
      if(result.selection && selection){
        const {index,hwnd}=selection;
        selection=null;
        if(result.accepted) execute({kind:'play',index},hwnd);
        else missed(heard);
        return;
      }
      if(result.action==='unknown') return heard ? converse(heard) : missed(heard);
      react(result.action);
    });
    instance.on('error',()=>{
      if(instance!==worker) return;
      worker=null;
      pause();
      mode='off';
      dialog.showMessageBox({message:'Local language model unavailable',detail:'Check the MiniLM installation or select React only in Ask Mochi settings.'});
    });
  }
  function extend(){
    clearTimeout(awake);
    awake=true;
    turns.setIdleMs(natural()?15000:8000);
    turns.hear();
    pointer.refresh();
    dialogue.refresh();
  }
  ipcMain.on('desktop',(e,cmd)=>{
    if(!dock.isDestroyed() && e.sender===dock.webContents && cmd==='grab'){ stopFlight?.(); pointer.reset(); }
  });
  function sleep(idle=false){
    review?.abort();
    if(!idle) reader.reset();
    if(idle){
      pointer.dismiss();
      dialogue.dismiss();
    }else{
      browser.reset();
      pointer.reset();
      dialogue.reset();
      repoTasks.reset();
    }
    if(!awake) return;
    token++;
    converseAbort?.abort();
    turns.stop();
    stopSpeech();
    stopWake?.sleep?.();
    controls.cancel();
    if(idle) target='';
    else target=heard='';
    selection=null;
    clearTimeout(awake);
    awake=null;
    if(!dock.isDestroyed()) send('idle');
  }
  let review;
  async function react(event,pcm){
    if(blocked() || settings || active || !dock.isVisible()) return sleep();
    if(event!=='wake' && !awake) return;
    if(event==='sleep') return sleep();
    if(event==='speaking'){
      review?.abort();
      converseAbort?.abort();
      turns.speaking();
      token++;
      stopSpeech();
      clearTimeout(awake);
      awake=true;
      send('transcript','Listening…');
      return;
    }
    if(event.startsWith('partial ')){
      send('transcript',event.slice(8));
      return;
    }
    if(event.startsWith('target ')){
      target=event.slice(7);
      return;
    }
    if(event.startsWith('level ')){
      const level=Number(event.slice(6));
      if(Number.isFinite(level)) send('level',Math.min(1,level/35));
      return;
    }
    review?.abort();
    token++;
    turns.hear();
    const turn=token;
    const current=()=>!!awake && token===turn && !blocked() && !settings && !active;
    if(natural() && (event==='spelling'||event.startsWith('spelled '))){
      pointer.beginSpelling();
      browser.reset();
      dialogue.reset();
      stopFlight?.();
      extend();
      const hwnd=target;
      target='';
      if(event==='spelling') return send('feedback','Say letters together',turn);
      return pointer.spell(hwnd,event.slice(8));
    }
    if(natural() && /^(?:speech|unclear|alternative) /.test(event)){
      let uncertain=event.startsWith('unclear ');
      const alternative=event.startsWith('alternative ');
      const previous=heard;
      const raw=event.slice(event.indexOf(' ')+1);
      const spoken=previous?raw.replace(/^no i (?:said|asked you to) /,''):raw;
      let text=requestBody(spoken);
      heard=/\b(?:type|write|enter|password)\b/.test(text)?'':text;
      const hwnd=target;
      target='';
      extend();
      selection=null;
      if(pcm && hwnd && hwnd!=='0' && needsReview(text)){
        const task=review=new AbortController();
        send('feedback','Listening again…',turn);
        const second=await transcribe(pcm,task.signal).catch(()=>'');
        if(task.signal.aborted || !current()) return;
        const correction=reviewedCommand(text,second);
        if(correction){text=correction;uncertain=true;}
      }
      if(repeatRequest(text)){
        if(lastAction && hwnd && hwnd!=='0' && hwnd!==lastAction.hwnd) return send('feedback','Window changed',turn);
        if(lastAction) return execute(lastAction.request,lastAction.hwnd||hwnd);
        return send('feedback','Nothing to repeat yet',turn);
      }
      const namedChangeHint=namedChangeFileHint(text);
      if(namedChangeHint && namedChangeSummaryRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        const reply=summarizeChanges ? await summarizeChanges(namedChangeHint) : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t read your Git changes here.',turn);
      }
      if(codeChangeSummaryRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        const reply=summarizeChanges ? await summarizeChanges() : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t read your Git changes here.',turn);
      }
      if(codeDiffViewerRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        if(openDiffViewer){
          openDiffViewer();
          return send('feedback','Opening diff viewer.',turn);
        }
        return send('feedback','Diff viewer is not available here.',turn);
      }
      if(chooseGitRepositoryAndBeginWalkthroughRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        const reply=chooseGitRepositoryAndBeginWalkthrough
          ? await chooseGitRepositoryAndBeginWalkthrough()
          : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t pick a repository and explain changes here.',turn);
      }
      if(chooseGitRepositoryAndRunTestsRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        if(!chooseGitRepositoryAndRunTests){
          return send('feedback','I can’t pick a repository and run tests here.',turn);
        }
        const reply=await chooseGitRepositoryAndRunTests();
        if(!current()) return;
        if(reply && typeof reply === 'object' && reply.confirmRunTests){
          repoTasks.bind(turn);
          repoTasks.queueRunTests(reply.intro);
          return;
        }
        return send('feedback',reply || 'I can’t pick a repository and run tests here.',turn);
      }
      if(chooseGitRepositoryRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        const reply=chooseGitRepository ? await chooseGitRepository() : null;
        if(!current()) return;
        return send('feedback',reply || 'Repository picker is not available here.',turn);
      }
      if(useSampleRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        const reply=useSample ? await useSample() : null;
        if(!current()) return;
        return send('feedback',reply || 'Sample diff is not available here.',turn);
      }
      if(currentRepositoryRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        const reply=repositoryStatus ? repositoryStatus() : null;
        return send('feedback',reply || 'I can’t tell which repository is active here.',turn);
      }
      if(openFirstChangedFileRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        const reply=openChangedFile ? await openChangedFile(firstChangedFile) : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t open files here.',turn);
      }
      if(beginChangesWalkthroughRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        const reply=beginChangesWalkthrough ? await beginChangesWalkthrough() : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t explain code changes here.',turn);
      }
      const openFileHint=openChangedFileHint(text);
      if(openFileHint!==null){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        repoTasks.reset();
        const reply=openChangedFile ? await openChangedFile(openFileHint) : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t open files here.',turn);
      }
      if(repoTasks.wanted(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
      }
      if(repoTasks.respond(text,turn)) return;
      if(namedChangeHint && !namedChangeSummaryRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        const reply=explainChange ? await explainChange('next',namedChangeHint) : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t explain code changes here.',turn);
      }
      if(codeExplainRequest(text) || codeExplainContinueRequest(text) || codeExplainPreviousRequest(text) ||
        codeExplainRestartRequest(text) || codeExplainRepeatRequest(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        let mode='next';
        if(codeExplainRestartRequest(text)) mode='restart';
        else if(codeExplainPreviousRequest(text)) mode='previous';
        else if(codeExplainRepeatRequest(text)) mode='repeat';
        const reply=explainChange ? await explainChange(mode) : null;
        if(!current()) return;
        return send('feedback',reply || 'I can’t explain code changes here.',turn);
      }
      const declined=declinedOpenQuestion(text);
      if(declined){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        return converse(text);
      }
      const site=siteRequest(text);
      if(site){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        if(uncertain || alternative){ browser.bind(turn); return browser.offerSite(hwnd,site); }
        return execute(site,hwnd);
      }
      if(alternative && siteSuggestion(text)){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        return worker?.postMessage({token,text,hwnd});
      }
      if(pointer.answer(text,hwnd,uncertain)) return;
      const tabFix=lastAction && hwnd===lastAction.hwnd && !uncertain && correctedTabRequest(text,lastAction.request);
      if(tabFix) return execute(tabFix,hwnd);
      const mediaFix=lastAction && hwnd===lastAction.hwnd && !uncertain && correctedMediaRequest(text,lastAction.request);
      if(mediaFix) return execute(mediaFix,hwnd);
      if(browser.respond(text,hwnd,{uncertain,alternative,previous,origin:turn})){
        dialogue.reset();
        return;
      }
      const namedVideo=videoTitleRequest(text,controls.exists());
      if(namedVideo){
        dialogue.reset();
        stopFlight?.();
        return pointer.previewVideo(namedVideo.title,hwnd);
      }
      const place=direction(text);
      if(place){
        dialogue.reset();
        pointer.reset();
        stopFlight?.();
        stopFlight=glide(dock,screen,place,nativeTheme.shouldUseReducedMotion);
        return send('feedback','On my way!',turn);
      }
      if(reader.wanted(text,uncertain)){
        const excerpt=await reader.read(text,hwnd,current,uncertain);
        if(!current()) return;
        if(excerpt) return send('feedback',excerpt,turn);
      }
      if(controls.results){
        const reply=await dialogue.respond(text,hwnd,uncertain,controls.results,current);
        if(!current()) return;
        if(reply?.message) return send('feedback',reply.message,turn);
        if(reply?.request?.kind==='videoTitle'){
          stopFlight?.();
          return pointer.previewVideo(reply.request.title,hwnd);
        }
        if(reply?.request) return execute(reply.request,hwnd,reply.remember);
      }
      const dismiss=idleDismissReply(text);
      if(dismiss){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        return send('feedback',dismiss,turn);
      }
      const browserCommand=browserRequest(text);
      const candidate=browserCommand||/\b(account|profile|avatar|circle|dot|plus|timestamp|seconds?|minutes?|tab)\b/.test(text)?null:videoCandidate(text,controls.exists());
      if(candidate){
        if(uncertain) return send('feedback','Which video number?',turn);
        selection={index:candidate.index,hwnd};
        worker.postMessage({token,text:candidate.text,selection:true});
        return;
      }
      if(!browserCommand && /^pick up from /.test(text) && seekCandidate(text))
        return worker?.postMessage({token,text,hwnd});
      const request=browserCommand??desktopRequest(text,controls.exists());
      if(request){
        if(request.kind==='videoTitle') return pointer.previewVideo(request.title,hwnd);
        if(request.kind==='named'){
          stopFlight?.();
          const {label,location}=describe(request.text);
          if(denied.test(text)) return missed(text);
          const clues=accountClues(request.text,{initial:true});
          if(label!=='account' && clues?.name && !/^number /.test(clues.name)){
            return pointer.preview('account',hwnd,clues.location,text,false,clues.name);
          }
          const targetLabel=webCandidate(text)?.label;
          return pointer.preview(location || ['account','black circle','new tab'].includes(label)?label:targetLabel||label||request.text,hwnd,location,text,true);
        }
        if(uncertain) return missed(text);
        execute(request,hwnd);
      } else if((webCandidate(text)||seekCandidate(text)||siteSuggestion(text)||screenWords.test(text)||/^open /.test(text)) && !denied.test(text)){
        worker?.postMessage({token,text,hwnd});
      } else if(/\b(you ?tube|click|search for|open|play the|type|scroll|chrome)\b/.test(text)){
        missed(text);
      } else if(openQuestionWanted(text,{followUpActive:companion.followUpActive()})){
        pointer.reset();
        browser.reset();
        dialogue.reset();
        return converse(text);
      } else worker?.postMessage({token,hwnd,text:text.replace(/screwed over/,'scoot over').replace(/at whirl/,'a twirl')});
      return;
    }
    pointer.reset();
    browser.reset();
    dialogue.reset();
    if(event==='unknown'||event==='long') return missed(event==='long'?'':heard);
    if(!['wake','spin','jump','come','away','curious','dance','hello','happy','look'].includes(event)) return;
    if(event==='come'||event==='away'){
      stopFlight?.();
      stopFlight=glide(dock,screen,event,nativeTheme.shouldUseReducedMotion);
    }
    extend();
    send(event);
  }
  function pause(){
    if(worker && (quitting || !natural())){ worker.terminate(); worker=null; }
    stopFlight?.();
    sleep();
    if(!stopWake) return;
    stopWake();
    stopWake=null;
    if(!dock.isDestroyed()) send('offline');
  }
  function resume(){
    if(mode==='off' || stopWake || settings || quitting ||
       (active && !active.showing) || process.argv.includes('--check-dock')) return;
    const listen=test ? test.listen : listenForWake;
    const vosk=mode==='vosk'||natural();
    if(natural()) prepare();
    stopWake=listen((event,pcm)=>{
      if(event==='ready') return send('standby');
      if(event==='failed'){
        pause();
        mode='off';
        return dialog.showMessageBox({message:'Hey Mochi is unavailable',detail:vosk?
          'Check your default microphone and Vosk installation. You can switch to Windows in Ask Mochi settings.':
          'Check your default microphone and Windows English (US) speech recognition. You can still use Ctrl + Shift + Space.'});
      }
      if(mode==='local'||vosk) return react(event,pcm);
      if(event==='wake') begin(true);
    },mode!=='on',vosk,natural(),natural(),companion.wakeName());
  }
  app.once('before-quit',()=>{ quitting=true; pause(); companion.stopServers(); });
  const allowed = (wc,permission) => wc===dock.webContents && permission==='media' && !!active?.recording;
  session.defaultSession.setPermissionCheckHandler((wc,p,origin,d)=>allowed(wc,p) && d.mediaType!=='video');
  session.defaultSession.setPermissionRequestHandler((wc,p,respond,d)=>
    respond(allowed(wc,p) && d.mediaTypes?.length===1 && d.mediaTypes[0]==='audio'));

  function finish(restart=true) {
    const job=active;
    if(!job) return;
    active=null;
    clearTimeout(job.timer);
    job.abort.abort();
    job.done?.();
    job.receive(null);
    if(job.escape) globalShortcut.unregister('Escape');
    hide();
    send('idle',job.id);
    dock.showInactive();
    if(restart) resume();
  }

  async function setup() {
    const present=win=>{
      if(win.isMinimized()) win.restore();
      win.show();
      win.moveTop();
      win.focus();
    };
    if(settings && !settings.isDestroyed()){
      present(settings);
      return settings;
    }
    finish(false);
    const area=screen.getDisplayMatching(dock.getBounds()).workArea;
    const width=Math.min(area.width,480), height=Math.min(area.height,860);
    const win=settings=createWindow({title:'Ask Mochi',width,height,resizable:false,minimizable:false,
      x:area.x+Math.round((area.width-width)/2),y:area.y+Math.round((area.height-height)/2),
      backgroundColor:'#101524',autoHideMenuBar:true,alwaysOnTop:true});
    win.once('closed',()=>{
      settings=null;
      if(!quitting && !dock.isDestroyed()){
        send('idle');
        if(worker && !natural()){ worker.terminate(); worker=null; }
        resume();
      }
    });
    // A hidden window may never paint. Show it before waiting for the renderer.
    present(win);
    pause();
    if(mode!=='off') send('paused');
    try {
      await win.loadFile(join(import.meta.dirname,'ui','ask.html'));
      if(!win.isDestroyed()) return win;
    } catch {
      if(!win.isDestroyed()){
        win.destroy();
        dialog.showErrorBox('Ask Mochi','Settings could not load. Please restart Miso.');
      }
    }
  }
  ipcMain.handle('key',async(e,cmd,key,wake)=>{
    if(!settings || e.sender!==settings.webContents) return;
    try {
      if(!ready) { await buildAsk(); ready=true; }
      if(test && !['status','wake'].includes(cmd)) return {error:'Test mode'};
      if(cmd==='save') {
        if(typeof key!=='string' || !/^[!-~]{16,1024}$/.test(key)) return {error:'Enter your complete OpenAI API key.'};
        await native('save',[],undefined,key);
      } else if(cmd==='remove') await native('remove');
      configured=test ? false : !!await native('has');
      if(cmd==='wake' || cmd==='save' || cmd==='remove'){
        const next=wakeMode(wake,configured);
        if(!test) await writeFile(preference,next);
        mode=next;
        if(mode==='off') pause();
        else resume();
      }
      return {configured,mode};
    } catch { return {error:'Couldn’t access Windows Credential Manager.'}; }
  });
  ipcMain.handle('companion',async(e,cmd,value,profileId)=>{
    if(!settings || e.sender!==settings.webContents) return;
    try {
      if(cmd==='status') return companion.snapshot();
      if(test) return {error:'Test mode'};
      if(cmd==='profile' || cmd==='preset' || cmd==='voice' || cmd==='memory' || cmd==='reset-memory'){
        if((cmd==='memory' || cmd==='reset-memory') && String(profileId||'')!==companion.snapshot().profile){
          return {...companion.snapshot(), error:'The companion profile changed. Try that again.'};
        }
        if(cmd==='reset-memory'){
          await companion.resetConversation({disk:true,profile:String(profileId||'')});
          return companion.snapshot();
        }
        const next=cmd==='profile' ? {profile:String(value||''),preset:'',voice:''}
          : cmd==='preset' ? {preset:String(value||''),voice:''}
          : cmd==='memory' ? {persistMemory:value===true || value==='true',expectedProfile:String(profileId||'')}
          : {voice:String(value||'')};
        const snap=await companion.apply(next);
        pause();
        resume();
        publishProfile();
        return snap;
      }
      return companion.snapshot();
    } catch { return {error:'Could not update the local profile.'}; }
  });

  ipcMain.on('speak-done',(e,play)=>{
    if(e.sender!==dock.webContents) return;
    speakCancel.playbackDone(play);
  });
  ipcMain.on('endpoint',(e,id,action)=>{
    if(e.sender!==dock.webContents || !active?.auto || !active.recording || active.id!==id) return;
    if(action==='discard') return finish();
    if(action==='submit') active.done();
  });

  ipcMain.on('recorded',(e,id,bytes)=>{
    if(e.sender!==dock.webContents || active?.id!==id || !active) return;
    if(!bytes && active.recording) active.failMic();
    active.receive(bytes instanceof Uint8Array && bytes.length<=2000000 ? bytes : null);
  });
  function show(job,point,explanation) {
    if(job!==active) return;
    clearTimeout(job.timer);
    job.showing=true;
    const b=dock.getBounds();
    const origin={x:b.x+72,y:b.y+72};
    const target=point??origin;
    const area=screen.getDisplayNearestPoint(target).workArea;
    dock.hide();
    pointAt({file:point?'On screen':'Ask Mochi',line:null,explanation},
      target.x,target.y,area,{origin,arrow:!!point});
    job.timer=setTimeout(finish,18000);
    resume();
  }

  async function begin(auto=false) {
    if(settings) return auto ? undefined : setup();
    if(blocked()) return;
    if(active?.showing) finish(false);
    if(active) return;
    if(!configured) return setup();
    pause();
    const abort=new AbortController();
    const job=active={id:++serial,abort,recording:true,auto};
    const audio=new Promise(resolve=>{job.receive=resolve;});
    const micFailure=new Promise((_,reject)=>{job.failMic=()=>reject(new AskError('Allow microphone access for desktop apps in Windows settings, then try again.'));});
    const signal=abort.signal;
    job.escape=globalShortcut.register('Escape',finish);
    job.timer=setTimeout(finish,25000);
    const cursor=screen.getCursorScreenPoint();
    const area=screen.dipToScreenRect(null,screen.getDisplayNearestPoint(cursor).workArea);
    send(auto?'handsfree':'listen',job.id);
    let error='Keep the same window still and in front while asking.';
    try {
      const end=new Promise(resolve=>{job.done=resolve;});
      const handsfree=async()=>{
        const initial=await native('identity',[],signal);
        await end;
        signal.throwIfAborted();
        await native('check',[initial],signal);
        return initial;
      };
      const id=await Promise.race([auto ? handsfree() : test ? test.hold(signal) : native('hold',[],signal),micFailure]);
      signal.throwIfAborted();
      job.recording=false;
      send('release',job.id);
      clearTimeout(job.timer);
      job.timer=setTimeout(()=>{
        abort.abort();
        show(job,null,'That took too long. Try asking again.');
      },30000);
      const bytes=await audio;
      signal.throwIfAborted();
      if(!bytes?.length) throw new AskError('Wait for Listening, then hold the keys while you speak.');
      dock.hide();
      await delay(70,undefined,{signal});
      const frame=await (test?.snapshot ?? snapshot)(id,area,signal);
      signal.throwIfAborted();
      dock.showInactive();
      error='Couldn’t reach OpenAI. Check your connection and try again.';
      const key=test ? 'mock' : await native('read',[],signal);
      if(!key) { configured=false; throw new AskError('Open Ask Mochi settings and add your API key.'); }
      const answer=await explain({key,audio:bytes,frame,cursor:screen.dipToScreenPoint(cursor),signal},test?.send);
      error='The window changed. Ask again with the same window in front.';
      if(!test?.snapshot) await native('check',[id],signal);
      signal.throwIfAborted();
      show(job,answer.point && screen.screenToDipPoint(answer.point),answer.reply.explanation);
    } catch(err) {
      if(signal.aborted) return;
      job.recording=false;
      send('idle',job.id);
      abort.abort();
      show(job,null,err instanceof AskError ? err.message : error);
    }
  }

  try {
    await buildAsk();
    ready=true;
    configured=!!test || !!await native('has');
    const saved=test ? 'off' : await readFile(preference,'utf8').catch(()=>'off');
    mode=wakeMode(saved,configured);
    if(mode==='local' && process.argv.includes('--try-vosk')) mode='vosk';
    if(['local','vosk'].includes(mode) && process.argv.includes('--try-natural')) mode='natural';
    publishProfile();
    resume();
  } catch { configured=false; }
  if(!globalShortcut.register('Control+Shift+Space',()=>begin())) {
    if(test) throw new Error('shortcut conflict');
    dialog.showErrorBox('Ask Mochi','Ctrl + Shift + Space is in use. Free the shortcut and restart Miso.');
  }
  return {setup,begin,finish,busy:()=>!!active,recall:()=>{stopFlight?.();pointer.reset();}};
}
