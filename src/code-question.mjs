import { requestBody } from './navigation.mjs';

function normalize(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

const codeExplain =
  /^(?:explain (?:this |the )?(?:code|change|diff|patch)(?: to me)?|what does this (?:code |change )?do|what does this do|walk me through (?:this |the )?(?:change|code|diff))$/;

const declined =
  /^(?:what (?:time is it|is the weather)|tell me a joke|where is (?:my |the )?(?:mouse|cursor|pointer)|what is the volume|how loud is it|turn (?:the )?volume up|turn up (?:the )?volume|raise (?:the )?volume(?: a little)?|increase (?:the )?volume)$/;

export function codeExplainRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplain.test(normalize(raw));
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