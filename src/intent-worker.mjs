import { parentPort } from 'node:worker_threads';
import {readFile} from 'node:fs/promises';
import { createEncoder,createInterpreter } from './intent.mjs';
import { createResultClassifier } from './result-intent.mjs';
import {createTargetModel,learnedPreview,screenWords,denied} from './screen-intent.mjs';
import {siteSuggestion,suggestTab} from './navigation.mjs';
import {seekCandidate,createSeekClassifier} from './seek-intent.mjs';
import {webCandidate,createWebClassifier} from './web-intent.mjs';
const navigation=JSON.parse(await readFile(new URL('./navigation-head.json',import.meta.url),'utf8'));
const encode=await createEncoder();
const predict=await createInterpreter(encode);
const chooseVideo=await createResultClassifier(encode);
const classify=await createTargetModel(encode);
const isSeek=await createSeekClassifier(encode);
const isWeb=await createWebClassifier(encode);
parentPort.on('message',async({token,text,selection,hwnd,teach,fallback})=>{
  if(teach){
    await classify.teach(text,teach);
    return parentPort.postMessage({token,taught:true});
  }
  if(selection){
    parentPort.postMessage({token,selection:true,accepted:await chooseVideo(text)});
    return;
  }
  const site=siteSuggestion(text);
  if(site && !fallback){
    if(suggestTab(navigation,site.text,(await encode([site.text]))[0]))
      return parentPort.postMessage({token,hwnd,site:site.request});
    // Never turn a named destination into a blank tab.
    return parentPort.postMessage({token,action:'unknown'});
  }
  if(/\b(?:you[ -]?tube|google)\b/.test(text) && /\b(?:tabs?|page|window)\b/.test(text)){
    return parentPort.postMessage({token,action:'unknown'});
  }
  const seek=!fallback && seekCandidate(text);
  if(seek && await isSeek(seek.text)){
    return parentPort.postMessage({token,hwnd,seek:seek.request});
  }
  const web=!fallback && webCandidate(text);
  if(web && !seek && !/\b(?:account|profile|avatar|circle|plus|tab|seconds?|minutes?)\b/.test(text) && await isWeb(web.text)){
    return parentPort.postMessage({token,hwnd,preview:{label:web.label,location:''},text,web:true});
  }
  const prediction=await classify(text);
  if(!fallback && prediction.label==='seek' && prediction.confidence>.68 && !denied.test(text) &&
      /\b(skip|rewind|seek|fast forward|jump|playhead|timestamp)\b/.test(text)){
    return parentPort.postMessage({token,hwnd,askTime:true});
  }
  const preview=learnedPreview(text,prediction);
  if(preview) return parentPort.postMessage({token,preview,hwnd,text});
  if(fallback) return;
  const {action}=screenWords.test(text) && !/^(?:please )?(?:turn|spin) (?:around )?in a circle$/.test(text)
    ? {action:'unknown'} : await predict(text);
  parentPort.postMessage({token,action});
});
parentPort.postMessage({ready:true});
