import { requestBody } from './navigation.mjs';

function normalize(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

const codeExplain =
  /^(?:explain (?:this |the )?(?:code|change|diff|patch)(?: to me)?|what does this (?:code |change )?do|what does this do|walk me through (?:this |the )?(?:change|code|diff))$/;

const codeExplainContinue =
  /^(?:next change|what(?:'?s| is) the next change|explain (?:the )?next change|what else changed|another change|continue explaining|keep explaining|explain (?:the )?next part)$/;

const declined =
  /^(?:what (?:time is it|is the time|is the weather(?: like)?)|whats the (?:time|weather)|how(?:'?s| is) the weather(?: like)?|tell me (?:about the weather|a joke)|what is the volume|how loud is it|what is .+ (?:plus|minus|times|divided by) .+|where(?:'?s| is) (?:my |the )?(?:mouse|cursor|pointer)|turn (?:the )?volume (?:up|down)|turn (?:up|down) (?:the )?volume|(?:increase|decrease|lower) (?:the )?volume|bring (?:the )?volume (?:up|down)|raise (?:the )?volume(?: a little)?|move (?:this|that|the) file|the page is spinning|the window moved|the cursor is jumping|i(?:'?m| am) working on a project|i need to get some sleep|i(?:'?m| am) going to bed|i like dancing|i love to dance)$/;

const idleDismiss = /^(?:never mind|nevermind|forget it)$/;

export function idleDismissReply(raw) {
  if (typeof raw !== 'string') return null;
  return idleDismiss.test(normalize(raw)) ? 'Okay.' : null;
}

export function codeExplainRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplain.test(normalize(raw));
}

export function codeExplainContinueRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplainContinue.test(normalize(raw));
}

export function declinedOpenQuestion(raw) {
  if (typeof raw !== 'string') return null;
  return declined.test(normalize(raw)) ? 'I can’t answer that yet.' : null;
}

export function nextDiffStep(steps, progress, filePath) {
  const fileSteps = steps.filter(s => s.file === filePath);
  if (!fileSteps.length) return null;
  const last = fileSteps.findIndex(s =>
    s.file === progress?.file && s.line === progress.line && s.explanation === progress.explanation);
  return fileSteps[(last + 1) % fileSteps.length];
}