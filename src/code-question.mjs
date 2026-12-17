import { basename } from 'node:path';
import { requestBody } from './navigation.mjs';

function normalize(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

const codeExplain =
  /^(?:explain (?:this |the )?(?:code|change|diff|patch)(?: to me)?|what does this (?:code |change )?do|what does this do|walk me through (?:this |the )?(?:change|code|diff))$/;

const codeExplainContinue =
  /^(?:next change|what(?:'?s| is) the next change|explain (?:the )?next change|what else changed|another change|continue explaining|keep explaining|explain (?:the )?next part)$/;

const codeExplainPrevious =
  /^(?:previous change|what(?:'?s| was) the (?:previous|last) change|go (?:to |back (?:to )?)?the previous change|go back a change|last change)$/;

const codeExplainRestart =
  /^(?:restart (?:the )?walkthrough|restart explaining|start over|from the beginning|begin again)$/;

const codeChangeSummary =
  /^(?:what files (?:changed|have changed|did i change)|which files (?:changed|did i change|have changed)|list (?:the )?changed files|how many (?:files )?(?:changed|have changed)|how many changes(?: are there| did i make)?)$/;

const codeExplainRepeat =
  /^(?:say (?:that|it) again|repeat what you said|repeat the explanation|what did you (?:just )?say)$/;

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

export function codeExplainPreviousRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplainPrevious.test(normalize(raw));
}

export function codeExplainRestartRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplainRestart.test(normalize(raw));
}

export function codeChangeSummaryRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeChangeSummary.test(normalize(raw));
}

export function formatChangeSummary(files, steps) {
  if (!files?.length) return 'No changed lines yet.';
  const parts = files.map(file => {
    const count = steps.filter(s => s.file === file.path).length;
    const name = basename(file.path);
    return count === 1 ? `${name} with 1 change` : `${name} with ${count} changes`;
  });
  const total = steps.length;
  if (files.length === 1) {
    const count = steps.filter(s => s.file === files[0].path).length;
    return count === 1
      ? `1 change in ${files[0].path}.`
      : `${count} changes in ${files[0].path}.`;
  }
  return `${files.length} changed files, ${total} changes: ${parts.join(', ')}.`;
}

export function codeExplainRepeatRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeExplainRepeat.test(normalize(raw));
}

export function repeatDiffStep(steps, progress, filePath) {
  if (!progress || progress.file !== filePath) return null;
  const fileSteps = fileDiffSteps(steps, filePath);
  if (!fileSteps.length || currentStepIndex(fileSteps, progress) < 0) return null;
  return progress;
}

export function declinedOpenQuestion(raw) {
  if (typeof raw !== 'string') return null;
  return declined.test(normalize(raw)) ? 'I can’t answer that yet.' : null;
}

function fileDiffSteps(steps, filePath) {
  return steps.filter(s => s.file === filePath);
}

function currentStepIndex(fileSteps, progress) {
  return fileSteps.findIndex(s =>
    s.file === progress?.file && s.line === progress.line && s.explanation === progress.explanation);
}

export function nextDiffStep(steps, progress, filePath) {
  const fileSteps = fileDiffSteps(steps, filePath);
  if (!fileSteps.length) return null;
  const last = currentStepIndex(fileSteps, progress);
  return fileSteps[(last + 1) % fileSteps.length];
}

export function prevDiffStep(steps, progress, filePath) {
  if (!progress) return null;
  const fileSteps = fileDiffSteps(steps, filePath);
  if (!fileSteps.length) return null;
  const last = currentStepIndex(fileSteps, progress);
  if (last < 0) return null;
  return fileSteps[(last - 1 + fileSteps.length) % fileSteps.length];
}