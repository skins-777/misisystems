import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTurnFeedback } from '../src/turn-feedback.mjs';
import { repoTaskDialogue } from '../src/repo-task-dialogue.mjs';

test('delayed feedback stays silent after interrupt or sleep', async () => {
  let token = 1;
  let awake = true;
  const spoken = [];
  const feedback = createTurnFeedback({
    getToken: () => token,
    isAwake: () => awake,
    speak: text => spoken.push(text),
  });

  let resolveSummary;
  const pending = new Promise(resolve => { resolveSummary = resolve; });
  const origin = token;
  const work = pending.then(reply => feedback(reply, origin));

  token += 1;
  awake = false;
  resolveSummary('Two files changed.');
  await work;

  assert.deepEqual(spoken, []);
});

test('a live turn still speaks its own feedback', () => {
  const spoken = [];
  const feedback = createTurnFeedback({
    getToken: () => 4,
    isAwake: () => true,
    speak: text => spoken.push(text),
  });
  assert.equal(feedback('Opening diff viewer.', 4), true);
  assert.deepEqual(spoken, ['Opening diff viewer.']);
});

test('a finished test run does not speak after the turn is cancelled', async () => {
  let token = 7;
  const spoken = [];
  const feedback = createTurnFeedback({
    getToken: () => token,
    isAwake: () => token === 7,
    speak: text => spoken.push(text),
  });
  let resolveRun;
  const dialogue = repoTaskDialogue({
    say: (text, origin) => feedback(text, origin),
    runTests: () => new Promise(resolve => { resolveRun = resolve; }),
    repoName: () => 'demo',
  });

  dialogue.respond('run the tests', 7);
  dialogue.respond('yes', 7);
  assert.equal(spoken.at(-1), 'Running tests…');

  token = 8;
  resolveRun('Tests passed.');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(spoken, ['Run tests in demo? Say yes or no.', 'Running tests…']);
});

test('Git summary feedback is bound to the turn that asked for it', () => {
  const body = readFileSync(new URL('../src/ask.mjs', import.meta.url), 'utf8');
  const named = body.match(/if\(namedChangeHint && namedChangeSummaryRequest\(text\)\)\{[\s\S]*?\n      \}/)?.[0] ?? '';
  const summary = body.match(/if\(codeChangeSummaryRequest\(text\)\)\{[\s\S]*?\n      \}/)?.[0] ?? '';
  assert.match(named, /await summarizeChanges/);
  assert.match(summary, /await summarizeChanges/);
  assert.match(named, /current\(\)/);
  assert.match(summary, /current\(\)/);
});
