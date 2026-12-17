import { requestBody } from './navigation.mjs';

function normalize(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

const codeExplain =
  /^(?:explain (?:this |the )?(?:code|change|diff|patch)(?: to me)?|what does this (?:code |change )?do|what does this do|walk me through (?:this |the )?(?:change|code|diff))$/;

const declinedWeatherTime =
  /^(?:what(?: time is it| is the time| is the weather|s the time|s the weather)|hows the weather|tell me (?:a joke|about the weather))$/;
const declinedPointer =
  /^where is (?:my |the )?(?:mouse|cursor)(?: pointer)?$/;
const declinedVolume =
  /^(?:(?:turn|raise|lower|increase|decrease) (?:the |up |down )*volume|(?:turn|bring) (?:the )?volume (?:up|down))(?: a (?:little|bit))?(?: please)?$/;
const declinedTrivia = /^what is two plus two$/;

const declined = [declinedWeatherTime, declinedPointer, declinedVolume, declinedTrivia];

export function codeExplainRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplain.test(normalize(raw));
}

export function declinedOpenQuestion(raw) {
  if (typeof raw !== 'string') return null;
  const question = normalize(raw);
  return declined.some(pattern => pattern.test(question)) ? 'I can’t answer that yet.' : null;
}

export function nextDiffStep(steps, progress, filePath) {
  const fileSteps = steps.filter(s => s.file === filePath);
  if (!fileSteps.length) return null;
  const last = fileSteps.findIndex(s =>
    s.file === progress?.file && s.line === progress.line && s.explanation === progress.explanation);
  return fileSteps[(last + 1) % fileSteps.length];
}