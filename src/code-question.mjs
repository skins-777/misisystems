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

const codeChangedFiles =
  /^(?:(?:what|which) files (?:have )?changed|(?:what|which) files did i change|summarize (?:my |the )?changes|list (?:the )?changed files)$/;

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

export function codeChangedFilesRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeChangedFiles.test(normalize(raw));
}

const spokenCount = n => (['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n));

export function summarizeChangedFiles(data) {
  if (!data?.files?.length) {
    return 'No changed lines yet. Save a tracked file or stage a new one.';
  }
  const parts = data.files.map(file => {
    const stops = data.steps.filter(step => step.file === file.path).length;
    const noun = stops === 1 ? 'change' : 'changes';
    return `${file.path} with ${spokenCount(stops)} ${noun}`;
  });
  const repo = data.name;
  if (parts.length === 1) return `In ${repo}, one file changed: ${parts[0]}.`;
  return `In ${repo}, ${parts.length} files changed: ${parts.join('; ')}.`;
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