import test from 'node:test';
import assert from 'node:assert/strict';
import { readSample } from '../src/diff.mjs';
import { codeExplainRequest, declinedOpenQuestion, nextDiffStep } from '../src/code-question.mjs';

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

test('unsupported open questions get a clear decline instead of a gesture shrug', () => {
  for (const phrase of [
    'what time is it',
    'what is the weather',
    "what's the weather",
    "how's the weather",
    'tell me about the weather',
    'tell me a joke',
    'where is my mouse',
    'where is the cursor',
    'turn up the volume',
    'turn down the volume',
    'increase volume',
    'turn the volume up',
    'Raise the volume a little',
    'what is two plus two',
  ]) {
    assert.equal(declinedOpenQuestion(phrase), 'I can’t answer that yet.', phrase);
  }
  for (const phrase of ['explain this code', 'open youtube', 'zoom in', 'where is save']) {
    assert.equal(declinedOpenQuestion(phrase), null, phrase);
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