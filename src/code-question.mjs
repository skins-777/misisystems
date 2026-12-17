import { basename, extname } from 'node:path';
import { requestBody } from './navigation.mjs';

export const activeChangedFile = Symbol('activeChangedFile');
export const firstChangedFile = Symbol('firstChangedFile');

function normalize(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!.,'"]/g, '').trim();
}

function normalizeNamedFile(raw) {
  return requestBody(raw).toLowerCase().replace(/[?!,'"]/g, '').trim();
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
  /^(?:what files (?:changed|have changed|did i change)|which files (?:changed|did i change|have changed)|list (?:the )?changed files|how many (?:files )?(?:changed|have changed)|how many changes(?: are there| did i make)?|summarize (?:my |the )?changes)$/;

const codeDiffViewerOpen =
  /^(?:(?:open|show|bring up|launch) (?:the )?diff viewer|show me (?:the )?diff viewer)$/;

const chooseGitRepository =
  /^(?:(?:choose|pick|select|switch) (?:a |the |another |trusted )?(?:git )?repo(?:sitory)?(?: folder)?|open (?:a |the )?git repo(?:sitory)?(?: folder)?|open (?:the )?git repo(?:sitory)? (?:picker|chooser|dialog))$/;

const chooseGitRepositoryAndBeginWalkthrough =
  /^(?:(?:choose|pick|select) (?:a |the |another |trusted )?(?:git )?repo(?:sitory)?(?: folder)? and (?:then )?(?:explain my changes|walk me through my changes|start explaining(?: my changes)?|begin (?:my |the )?code walkthrough))$/;

const chooseGitRepositoryAndRunTests =
  /^(?:(?:choose|pick|select) (?:a |the |another |trusted )?(?:git )?repo(?:sitory)?(?: folder)? and (?:then )?(?:run (?:the )?tests|run unit tests|run the test suite))$/;

const codeExplainRepeat =
  /^(?:say (?:that|it) again|repeat what you said|repeat the explanation|what did you (?:just )?say)$/;

const namedChangeExplain =
  /^(?:explain|walk me through) (?:the )?changes? in (.+)$/;

const namedChangeSummary =
  /^what(?:'?s|s)? changed in (.+)$/;

const namedChangeExplainAlt =
  /^explain (.+) changes?$/;

const openChangedFilePhrase =
  /^(?:open|switch to) (?:the )?(?:file )?(.+)$/;

const openFirstChangedFilePhrase =
  /^(?:open (?:the )?first (?:changed )?file|open (?:my )?first change|open (?:the )?first file that changed)$/;

const beginChangesWalkthrough =
  /^(?:start explaining (?:my |the )?changes|begin (?:my |the )?code walkthrough|walk me through my changes|explain my changes from (?:the )?start)$/;

const blockedOpenHints = new Set([
  'chrome', 'google chrome', 'the chrome', 'youtube', 'google', 'diff viewer', 'the diff viewer',
  'diff', 'the diff', 'patch', 'the patch',
  'repository', 'the repository', 'git repository', 'sample', 'the sample', 'app', 'the app',
]);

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

export function codeDiffViewerRequest(raw) {
  if (typeof raw !== 'string') return false;
  return codeDiffViewerOpen.test(normalize(raw));
}

export function chooseGitRepositoryRequest(raw) {
  if (typeof raw !== 'string') return false;
  return chooseGitRepository.test(normalize(raw));
}

export function chooseGitRepositoryAndBeginWalkthroughRequest(raw) {
  if (typeof raw !== 'string') return false;
  return chooseGitRepositoryAndBeginWalkthrough.test(normalize(raw));
}

export function chooseGitRepositoryAndRunTestsRequest(raw) {
  if (typeof raw !== 'string') return false;
  return chooseGitRepositoryAndRunTests.test(normalize(raw));
}

export function openFirstChangedFileRequest(raw) {
  if (typeof raw !== 'string') return false;
  return openFirstChangedFilePhrase.test(normalizeNamedFile(raw));
}

export function beginChangesWalkthroughRequest(raw) {
  if (typeof raw !== 'string') return false;
  return beginChangesWalkthrough.test(normalize(raw));
}

export function beginWalkthroughSpeech(openedBasename, explanation) {
  if (!explanation) return '';
  if (openedBasename) return `Opening ${openedBasename}. ${explanation}`;
  return explanation;
}

export function chooseRepoBeginWalkthroughSpeech(repoName, openedBasename, explanation) {
  if (!explanation) return '';
  const repoPrefix = repoName ? `Watching ${repoName}. ` : '';
  if (openedBasename) return `${repoPrefix}Opening ${openedBasename}. ${explanation}`;
  return `${repoPrefix}${explanation}`.trimEnd();
}

export function firstChangedPath(files) {
  return files?.length ? files[0].path : null;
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

export function namedChangeFileHint(raw) {
  if (typeof raw !== 'string') return null;
  const text = normalizeNamedFile(raw);
  for (const pattern of [namedChangeExplain, namedChangeSummary, namedChangeExplainAlt]) {
    const match = text.match(pattern);
    if (match) {
      const parsed = parseNamedFileHint(match[1]);
      if (parsed) return parsed;
    }
  }
  return null;
}

export function namedChangeSummaryRequest(raw) {
  if (typeof raw !== 'string') return false;
  return namedChangeSummary.test(normalizeNamedFile(raw));
}

const blockedFileHints = new Set(['this repo', 'the repo', 'my repo', 'the diff', 'this diff']);

function parseNamedFileHint(hint) {
  const trimmed = hint.trim().toLowerCase();
  if (trimmed === 'this file' || trimmed === 'this' || trimmed === 'the file') return activeChangedFile;
  if (blockedFileHints.has(trimmed)) return null;
  return hint.trim();
}

export function openChangedFileHint(raw) {
  if (typeof raw !== 'string') return null;
  const text = normalizeNamedFile(raw);
  if (codeDiffViewerOpen.test(text)) return null;
  const match = text.match(openChangedFilePhrase);
  if (!match) return null;
  const trimmed = match[1].trim().toLowerCase();
  if (blockedOpenHints.has(trimmed) || blockedFileHints.has(trimmed)) return null;
  if (/\b(?:chrome|youtube|google)\b/.test(trimmed)) return null;
  const parsed = parseNamedFileHint(match[1]);
  if (parsed) return parsed;
  return match[1].trim();
}

export function matchChangedFile(hint, files) {
  if (hint === activeChangedFile || !hint || !files?.length) return hint === activeChangedFile ? activeChangedFile : null;
  const needle = String(hint).toLowerCase().replace(/\s+/g, '');
  const entries = files.map(f => ({ path: f.path, base: basename(f.path), stem: basename(f.path, extname(f.path)) }));
  const exact = entries.find(f => f.base.toLowerCase() === needle || f.path.toLowerCase() === needle);
  if (exact) return exact.path;
  const stemNeedle = needle.replace(/\.[^.]+$/, '');
  const stems = entries.filter(f => f.stem.toLowerCase() === stemNeedle);
  if (stems.length === 1) return stems[0].path;
  if (stems.length > 1) return null;
  const suffix = entries.filter(f => f.path.toLowerCase().endsWith(needle.replace(/^\//, '')));
  if (suffix.length === 1) return suffix[0].path;
  const partial = entries.filter(f => f.base.toLowerCase().includes(needle));
  if (partial.length === 1) return partial[0].path;
  return null;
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