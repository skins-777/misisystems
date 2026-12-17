import test from 'node:test';
import assert from 'node:assert/strict';
import { readSample } from '../src/diff.mjs';
import {
  codeExplainRequest, codeExplainContinueRequest, codeExplainPreviousRequest, codeExplainRestartRequest,
  codeChangeSummaryRequest, codeDiffViewerRequest, codeExplainRepeatRequest, formatChangeSummary,
  chooseGitRepositoryRequest, chooseGitRepositoryAndRunTestsRequest,
  declinedOpenQuestion, idleDismissReply, namedChangeFileHint, namedChangeSummaryRequest, matchChangedFile,
  nextDiffStep, openChangedFileHint, openFirstChangedFileRequest, prevDiffStep, repeatDiffStep,
  activeChangedFile, firstChangedPath, beginChangesWalkthroughRequest, beginWalkthroughSpeech,
  chooseGitRepositoryAndBeginWalkthroughRequest, chooseRepoBeginWalkthroughSpeech,
} from '../src/code-question.mjs';

test('spoken code questions are recognized after wake-word and politeness stripping', () => {
  for (const phrase of [
    'explain this code',
    'Mochi please explain this change',
    'could you explain the code to me',
    'what does this code do',
    'what does this do',
    'walk me through this diff'
  ]) {
    assert.equal(codeExplainRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'explain where save is',
    'what does this button do',
    'scroll down',
    'open youtube',
    'what are you doing'
  ]) {
    assert.equal(codeExplainRequest(phrase), false, phrase);
  }
});

test('named changed-file phrases extract a file hint', () => {
  for (const [phrase, hint] of [
    ['explain changes in checkout.ts', 'checkout.ts'],
    ['walk me through changes in checkout', 'checkout'],
    ['what changed in lib/util.mjs', 'lib/util.mjs'],
    ['explain src/checkout.ts changes', 'src/checkout.ts'],
    ['Mochi what changed in checkout.ts', 'checkout.ts'],
  ]) {
    assert.equal(namedChangeFileHint(phrase), hint, phrase);
  }
  for (const phrase of ['explain this code', 'what files changed', 'next change', 'what changed in this repo']) {
    assert.equal(namedChangeFileHint(phrase), null, phrase);
  }
});

test('what changed in a named file is recognized separately from the full inventory', () => {
  for (const phrase of ['what changed in checkout.ts', 'what changed in checkout', "what's changed in util.mjs"]) {
    assert.equal(namedChangeSummaryRequest(phrase), true, phrase);
  }
  assert.equal(namedChangeSummaryRequest('what files changed'), false);
});

test('spoken file hints resolve against the current diff file list', () => {
  const files = [
    { path: 'src/checkout.ts', start: 0 },
    { path: 'lib/helpers.mjs', start: 3 },
  ];
  assert.equal(matchChangedFile('checkout.ts', files), 'src/checkout.ts');
  assert.equal(matchChangedFile('checkout', files), 'src/checkout.ts');
  assert.equal(matchChangedFile('helpers', files), 'lib/helpers.mjs');
  assert.equal(matchChangedFile('lib/helpers.mjs', files), 'lib/helpers.mjs');
  assert.equal(matchChangedFile('missing.ts', files), null);
  assert.equal(matchChangedFile('helpers', [{ path: 'a/helpers.ts' }, { path: 'b/helpers.ts' }]), null);
});

test('pick-repo-then-explain phrases are recognized without matching choose-repo or begin-walkthrough alone', () => {
  for (const phrase of [
    'pick a git repo and explain my changes',
    'choose git repository and walk me through my changes',
    'select a repo and start explaining my changes',
    'pick git repo and begin my code walkthrough',
    'choose a git repository and then explain my changes',
    'Mochi pick a git repo and explain my changes',
  ]) {
    assert.equal(chooseGitRepositoryAndBeginWalkthroughRequest(phrase), true, phrase);
    assert.equal(chooseGitRepositoryRequest(phrase), false, `choose:${phrase}`);
    assert.equal(beginChangesWalkthroughRequest(phrase), false, `begin:${phrase}`);
  }
  for (const phrase of [
    'pick a git repo',
    'explain my changes',
    'start explaining my changes',
    'choose git repository and open first changed file',
  ]) {
    assert.equal(chooseGitRepositoryAndBeginWalkthroughRequest(phrase), false, phrase);
    assert.equal(chooseGitRepositoryAndRunTestsRequest(phrase), false, `explainChain:${phrase}`);
  }
});

test('pick-repo-then-run-tests phrases are recognized without matching choose-repo or run-tests alone', () => {
  for (const phrase of [
    'pick a git repo and run the tests',
    'choose git repository and run tests',
    'select a repo and run unit tests',
    'pick git repo and run the test suite',
    'choose a git repository and then run the tests',
    'Mochi pick a git repo and run the tests',
  ]) {
    assert.equal(chooseGitRepositoryAndRunTestsRequest(phrase), true, phrase);
    assert.equal(chooseGitRepositoryRequest(phrase), false, `choose:${phrase}`);
    assert.equal(chooseGitRepositoryAndBeginWalkthroughRequest(phrase), false, `explain:${phrase}`);
  }
  for (const phrase of [
    'run the tests',
    'pick a git repo',
    'pick a git repo and run build',
    'choose git repository and explain my changes',
  ]) {
    assert.equal(chooseGitRepositoryAndRunTestsRequest(phrase), false, phrase);
  }
});

test('choose-repo begin walkthrough speech names the repo and optional opened file', () => {
  assert.equal(
    chooseRepoBeginWalkthroughSpeech('misisystems', 'checkout.ts', 'Added a guard.'),
    'Watching misisystems. Opening checkout.ts. Added a guard.',
  );
  assert.equal(
    chooseRepoBeginWalkthroughSpeech('misisystems', null, 'Added a guard.'),
    'Watching misisystems. Added a guard.',
  );
  assert.equal(chooseRepoBeginWalkthroughSpeech('', 'checkout.ts', 'Added a guard.'), 'Opening checkout.ts. Added a guard.');
});

test('spoken choose-repo phrases are recognized without matching open-file hints', () => {
  for (const phrase of [
    'choose git repository',
    'choose a git repository',
    'choose git repo',
    'pick a git repo',
    'select trusted git repository',
    'switch git repository',
    'open git repository picker',
    'open a git repository',
    'open the git repo folder',
    'Mochi please choose a git repo',
  ]) {
    assert.equal(chooseGitRepositoryRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'open checkout.ts',
    'choose chrome',
    'open the repository',
    'what files changed',
    'run the tests',
    'choose a file',
  ]) {
    assert.equal(chooseGitRepositoryRequest(phrase), false, phrase);
  }
  assert.equal(openChangedFileHint('choose git repository'), null);
});

test('open-first-changed-file phrasing is recognized before generic open-file hints', () => {
  for (const phrase of [
    'open first changed file',
    'open the first changed file',
    'open my first change',
    'open the first file that changed',
    'Mochi open first changed file',
  ]) {
    assert.equal(openFirstChangedFileRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'open checkout.ts',
    'open this file',
    'open the repository',
    'choose git repository',
    'open first tab',
  ]) {
    assert.equal(openFirstChangedFileRequest(phrase), false, phrase);
  }
});

test('firstChangedPath picks the first diff file in walkthrough order', () => {
  const files = [{ path: 'lib/a.mjs' }, { path: 'src/b.ts' }];
  assert.equal(firstChangedPath(files), 'lib/a.mjs');
  assert.equal(firstChangedPath([]), null);
  assert.equal(firstChangedPath(null), null);
});

test('one-shot begin-walkthrough phrases open the first change without matching restart or this-code explain', () => {
  for (const phrase of [
    'start explaining my changes',
    'start explaining the changes',
    'begin my code walkthrough',
    'walk me through my changes',
    'explain my changes from the start',
    'Mochi start explaining my changes',
  ]) {
    assert.equal(beginChangesWalkthroughRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'explain this code',
    'restart walkthrough',
    'start over',
    'walk me through this diff',
    'next change',
    'open first changed file',
  ]) {
    assert.equal(beginChangesWalkthroughRequest(phrase), false, phrase);
  }
});

test('begin walkthrough speech prefixes an open confirmation when a file was launched', () => {
  assert.equal(
    beginWalkthroughSpeech('checkout.ts', 'Line 5 adds a guard.'),
    'Opening checkout.ts. Line 5 adds a guard.',
  );
  assert.equal(beginWalkthroughSpeech(null, 'Line 5 adds a guard.'), 'Line 5 adds a guard.');
});

test('sample diff first file has a walkthrough step for one-shot begin', async () => {
  const { steps, files } = await readSample();
  const path = firstChangedPath(files);
  assert.ok(path);
  const step = nextDiffStep(steps, null, path);
  assert.ok(step?.explanation);
});

test('spoken requests open the diff viewer without stepping the walkthrough', () => {
  for (const phrase of [
    'open diff viewer',
    'open the diff viewer',
    'show diff viewer',
    'show the diff viewer',
    'show me the diff viewer',
    'bring up the diff viewer',
    'launch diff viewer',
    'Mochi please open the diff viewer',
  ]) {
    assert.equal(codeDiffViewerRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'open diff',
    'explain this diff',
    'what files changed',
    'open youtube',
    'open chrome',
    'show sample file',
  ]) {
    assert.equal(codeDiffViewerRequest(phrase), false, phrase);
  }
});

test('spoken change inventory questions are recognized locally', () => {
  for (const phrase of [
    'what files changed',
    'which files did I change',
    'list changed files',
    'how many files changed',
    'how many changes are there',
    'Mochi how many changes did I make',
    'summarize my changes',
    'summarize the changes',
  ]) {
    assert.equal(codeChangeSummaryRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'explain this code',
    'what changed in this file',
    'next change',
    'what files are in this repo',
  ]) {
    assert.equal(codeChangeSummaryRequest(phrase), false, phrase);
  }
});

test('change summaries name each file and count its stops', async () => {
  const { steps, files } = await readSample();
  assert.match(formatChangeSummary(files, steps), /3 changes in src\/checkout\.ts/i);
  const multi = [
    { path: 'src/a.ts', start: 0, additions: 1, deletions: 0 },
    { path: 'lib/b.ts', start: 1, additions: 2, deletions: 0 },
  ];
  const moreSteps = [
    { file: 'src/a.ts', line: 1, explanation: 'a', confidence: 1 },
    { file: 'lib/b.ts', line: 4, explanation: 'b', confidence: 1 },
    { file: 'lib/b.ts', line: 9, explanation: 'c', confidence: 1 },
  ];
  assert.match(formatChangeSummary(multi, moreSteps), /2 changed files/i);
  assert.match(formatChangeSummary(multi, moreSteps), /b\.ts.*2 changes/i);
});

test('spoken diff walkthrough continues after the first explanation', () => {
  for (const phrase of [
    'next change',
    'what is the next change',
    "what's the next change",
    'explain the next change',
    'what else changed',
    'another change',
    'continue explaining',
    'keep explaining',
    'Mochi please explain the next part',
  ]) {
    assert.equal(codeExplainContinueRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'explain this code',
    'next part',
    'read more',
    'next tab',
    'explain the next video',
  ]) {
    assert.equal(codeExplainContinueRequest(phrase), false, phrase);
  }
});

test('unsupported open questions get a clear decline instead of a gesture shrug', () => {
  for (const phrase of [
    'what time is it',
    'what is the time',
    "what's the time",
    'what is the weather',
    "what's the weather",
    'tell me a joke',
    'where is my mouse',
    "where's my mouse",
    'where is my cursor',
    'where is the pointer',
    'what is the volume',
    'how loud is it',
    'turn up the volume',
    'turn down the volume',
    'turn the volume up',
    'increase the volume',
    'increase volume',
    'decrease the volume',
    'bring the volume down',
    'lower the volume',
    'raise the volume a little',
    'move this file',
    'tell me about the weather',
    "how's the weather",
    'how is the weather',
    'what is the weather like',
    'what is two plus two',
    'what is 10 minus 3',
    'the page is spinning',
    'the window moved',
    'the cursor is jumping',
    'i am working on a project',
    "i'm working on a project",
    'i need to get some sleep',
    'i am going to bed',
    "i'm going to bed",
    'i like dancing',
    'i love to dance',
  ]) {
    assert.equal(declinedOpenQuestion(phrase), 'I can’t answer that yet.', phrase);
  }
  for (const phrase of ['never mind', 'nevermind', 'forget it', 'Mochi never mind']) {
    assert.equal(idleDismissReply(phrase), 'Okay.', phrase);
  }
  assert.equal(idleDismissReply('explain this code'), null);
  for (const phrase of [
    'explain this code',
    'come to my cursor',
    'follow my cursor with your eyes',
    'go to sleep',
    'open youtube',
    'what does this button do',
    'scroll down',
    'zoom in',
    'where is save',
  ]) {
    assert.equal(declinedOpenQuestion(phrase), null, phrase);
  }
});

test('spoken diff walkthrough can go back or restart', () => {
  for (const phrase of [
    'previous change',
    'go to the previous change',
    'last change',
    'go back a change',
    'Mochi what was the last change',
  ]) {
    assert.equal(codeExplainPreviousRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'restart walkthrough',
    'start over',
    'from the beginning',
    'restart explaining',
    'begin again',
  ]) {
    assert.equal(codeExplainRestartRequest(phrase), true, phrase);
  }
  for (const phrase of ['next change', 'explain this code', 'go back', 'read more']) {
    assert.equal(codeExplainPreviousRequest(phrase), false, `prev:${phrase}`);
    assert.equal(codeExplainRestartRequest(phrase), false, `restart:${phrase}`);
  }
});

test('diff voice answers cycle backward through the current file’s stops', async () => {
  const { steps } = await readSample();
  const file = 'src/checkout.ts';
  let progress = nextDiffStep(steps, null, file);
  progress = nextDiffStep(steps, progress, file);
  const third = nextDiffStep(steps, progress, file);
  assert.equal(third?.line, 11);
  assert.equal(prevDiffStep(steps, third, file)?.line, 9);
  assert.equal(prevDiffStep(steps, null, file), null);
});

test('spoken diff walkthrough can repeat the last explanation', () => {
  for (const phrase of [
    'say that again',
    'say it again',
    'repeat what you said',
    'repeat the explanation',
    'what did you just say',
    'Mochi say that again',
    'could you say that again',
  ]) {
    assert.equal(codeExplainRepeatRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'do that again',
    'that again',
    'repeat that',
    'next change',
    'explain this code',
    'read more',
  ]) {
    assert.equal(codeExplainRepeatRequest(phrase), false, phrase);
  }
});

test('repeatDiffStep keeps progress on the current stop', async () => {
  const { steps } = await readSample();
  const file = 'src/checkout.ts';
  let progress = nextDiffStep(steps, null, file);
  progress = nextDiffStep(steps, progress, file);
  const again = repeatDiffStep(steps, progress, file);
  assert.equal(again?.line, progress.line);
  assert.equal(again?.explanation, progress.explanation);
  assert.equal(repeatDiffStep(steps, null, file), null);
});

test('open changed file phrases extract a hint without matching sites or the diff viewer', () => {
  for (const [phrase, hint] of [
    ['open checkout.ts', 'checkout.ts'],
    ['open the file checkout.ts', 'checkout.ts'],
    ['open src/checkout.ts', 'src/checkout.ts'],
    ['switch to util.mjs', 'util.mjs'],
    ['Mochi please open checkout.ts', 'checkout.ts'],
    ['open this file', activeChangedFile],
  ]) {
    assert.equal(openChangedFileHint(phrase), hint, phrase);
  }
  for (const phrase of [
    'open diff viewer',
    'open the diff viewer',
    'open youtube',
    'open chrome',
    'open google',
    'open the repository',
    'open this repo',
    'explain checkout.ts',
    'open diff',
  ]) {
    assert.equal(openChangedFileHint(phrase), null, phrase);
  }
});

test('diff voice answers cycle through the current file’s stops', async () => {
  const { steps } = await readSample();
  const file = 'src/checkout.ts';
  let progress = null;
  const spoken = [];
  for (let i = 0; i < 4; i++) {
    const step = nextDiffStep(steps, progress, file);
    assert.ok(step);
    spoken.push(step.line);
    progress = step;
  }
  assert.deepEqual(spoken, [5, 9, 11, 5]);
});