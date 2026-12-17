import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  runTestsRequest, testOutputRequest, resolveTestCommand, summarizeTestOutput, spokenTestDetail,
  repoDisplayName,
} from '../src/repo-tasks.mjs';
import { repoTaskDialogue } from '../src/repo-task-dialogue.mjs';

test('run-tests phrasing is recognized after wake-word stripping', () => {
  for (const phrase of [
    'run the tests',
    'run tests',
    'run unit tests',
    'run the test suite',
    'run pnpm test',
    'run npm test',
    'Mochi please run the tests',
  ]) {
    assert.equal(runTestsRequest(phrase), true, phrase);
  }
  for (const phrase of [
    'run a script',
    'run powershell',
    'run tests on youtube',
    'open the tests',
    'run install',
    'run build and test',
  ]) {
    assert.equal(runTestsRequest(phrase), false, phrase);
  }
});

test('resolveTestCommand prefers pnpm when a lockfile is present', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mochi-repo-'));
  await writeFile(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  await writeFile(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  assert.deepEqual(await resolveTestCommand(dir), { command: 'pnpm', args: ['test'], cwd: dir });
});

test('resolveTestCommand falls back to npm test when package.json defines it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mochi-repo-'));
  await writeFile(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  assert.deepEqual(await resolveTestCommand(dir), { command: 'npm', args: ['test'], cwd: dir });
});

test('summarizeTestOutput speaks pass or fail from exit code and output', () => {
  assert.match(summarizeTestOutput('ok 12\n# pass 12', '', 0), /passed/i);
  assert.match(summarizeTestOutput('', 'AssertionError: boom', 1), /failed/i);
  assert.match(summarizeTestOutput('', 'AssertionError: boom', 1), /boom/);
});

test('test-output follow-ups are recognized separately from starting a run', () => {
  for (const phrase of [
    'read test output',
    'read the test output',
    'what did the tests say',
    'what were the test results',
    'summarize the test results',
    'Mochi what did the tests say',
  ]) {
    assert.equal(testOutputRequest(phrase), true, phrase);
  }
  assert.equal(testOutputRequest('run tests'), false);
});

test('spokenTestDetail includes failure context after a failed run', () => {
  const stdout = ['# tests 2', '# pass 1', '# fail 1', '✖ broken case'].join('\n');
  const line = spokenTestDetail({ stdout, stderr: 'AssertionError: expected false', code: 1 });
  assert.match(line, /failed/i);
  assert.match(line, /broken case|AssertionError/);
  assert.ok(line.length <= 420);
});

test('repo task dialogue confirms before running tests', async () => {
  const spoken = [];
  let ran = false;
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => { ran = true; return 'Tests passed.'; },
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.wanted('run tests'), true);
  assert.equal(dialogue.respond('run tests'), true);
  assert.match(spoken.at(-1), /demo-repo/i);
  assert.equal(ran, false);
  assert.equal(dialogue.respond('yes please'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ran, true);
  assert.equal(spoken.at(-1), 'Tests passed.');
});

test('repo task dialogue reads stored output on follow-up', async () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => ({
      summary: 'Tests failed. AssertionError: boom',
      stdout: 'ok 1\nnot ok 2\nAssertionError: boom',
      stderr: '',
      code: 1,
    }),
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.respond('run tests'), true);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(spoken.at(-1), /boom/);
  assert.equal(dialogue.respond('read test output'), true);
  assert.match(spoken.at(-1), /not ok|AssertionError/);
});

test('read test output without a prior run explains what is missing', () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => 'Tests passed.',
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.respond('what did the tests say'), true);
  assert.match(spoken.at(-1), /run the tests/i);
});

test('repoDisplayName uses the folder basename', () => {
  assert.equal(repoDisplayName('C:\\work\\misisystems'), 'misisystems');
});