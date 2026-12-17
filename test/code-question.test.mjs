import test from 'node:test';
import assert from 'node:assert/strict';
import { readSample } from '../src/diff.mjs';
import {
  codeExplainRequest, codeExplainContinueRequest, codeExplainPreviousRequest, codeExplainRestartRequest,
  codeChangedFilesRequest, summarizeChangedFiles,
  declinedOpenQuestion, idleDismissReply, nextDiffStep, prevDiffStep,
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

test('spoken requests for a changed-file overview are recognized locally', () => {
  for (const phrase of [
    'what files changed',
    'which files changed',
    'what files have changed',
    'summarize my changes',
    'summarize the changes',
    'list changed files',
    'Mochi which files did I change',
  ]) {
    assert.equal(codeChangedFilesRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'explain this code',
    'next change',
    'what changed on line five',
    'open youtube',
    'what does this button do',
  ]) {
    assert.equal(codeChangedFilesRequest(phrase), false, phrase);
  }
});

test('changed files are summarized for voice without walking line by line', async () => {
  const data = await readSample();
  assert.match(summarizeChangedFiles(data), /Sample diff/);
  assert.match(summarizeChangedFiles(data), /src\/checkout\.ts/);
  assert.match(summarizeChangedFiles(data), /three change/);
  assert.match(
    summarizeChangedFiles({ name: 'demo', files: [], steps: [] }),
  /^No changed lines yet/);
  assert.match(
    summarizeChangedFiles({
      name: 'demo',
      files: [{ path: 'a.ts', rows: [], start: 0, additions: 1, deletions: 0 },
              { path: 'b.ts', rows: [], start: 1, additions: 2, deletions: 1 }],
      steps: [{ file: 'a.ts', line: 1, explanation: 'x', confidence: 1 },
              { file: 'b.ts', line: 3, explanation: 'y', confidence: 1 },
              { file: 'b.ts', line: 9, explanation: 'z', confidence: 1 }],
    }),
    /^In demo, 2 files changed: a\.ts with one change; b\.ts with two changes\.$/);
});