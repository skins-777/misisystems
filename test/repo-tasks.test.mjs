import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  runTestsRequest, runPackageScriptRequest, runThenReadOutputRequest, testOutputRequest, testOutputMoreRequest,
  commandOutputTarget, commandOutputMoreTarget,
  resolveTestCommand, resolvePackageScript, summarizeTestOutput,
  spokenTestDetail, speakTestOutputPage, testLogPlain,
  repoDisplayName, repositoryPickFeedback, spokenRepositoryStatus,
  currentRepositoryRequest, useSampleRequest,
} from '../src/repo-tasks.mjs';
import { repoTaskDialogue } from '../src/repo-task-dialogue.mjs';

test('use-sample and active-repo phrases are recognized without matching run-tests or choose-repo', () => {
  for (const phrase of [
    'use sample',
    'switch to sample repo',
    'show the sample diff',
    'Mochi use sample project',
  ]) {
    assert.equal(useSampleRequest(phrase), true, phrase);
    assert.equal(runTestsRequest(phrase), false, `tests:${phrase}`);
    assert.equal(currentRepositoryRequest(phrase), false, `status:${phrase}`);
  }
  for (const phrase of [
    'which git repo am i using',
    'what repository am i using',
    "what's the current git repository",
    'which repo is this',
    'Mochi what repo am I on',
  ]) {
    assert.equal(currentRepositoryRequest(phrase), true, phrase);
    assert.equal(useSampleRequest(phrase), false, `sample:${phrase}`);
  }
  for (const phrase of ['run the tests', 'choose git repository', 'explain this code']) {
    assert.equal(useSampleRequest(phrase), false, `sample:${phrase}`);
    assert.equal(currentRepositoryRequest(phrase), false, `status:${phrase}`);
  }
});

test('spokenRepositoryStatus and repositoryPickFeedback describe sample vs trusted folders', () => {
  assert.equal(spokenRepositoryStatus(), 'Using the sample checkout.ts diff.');
  assert.equal(spokenRepositoryStatus('C:\\work\\misisystems'), 'Trusted repository misisystems.');
  assert.match(repositoryPickFeedback({ name: 'demo', files: [{ path: 'a.ts' }, { path: 'b.ts' }] }), /demo/);
  assert.match(repositoryPickFeedback({ name: 'demo', files: [{ path: 'a.ts' }, { path: 'b.ts' }] }), /2 changed files/);
  assert.match(repositoryPickFeedback({ name: 'demo', files: [] }), /Save a tracked change/);
});

test('run-build and lint phrasing is recognized without matching install or custom scripts', () => {
  for (const [phrase, script] of [
    ['run build', 'build'],
    ['run the build', 'build'],
    ['run lint', 'lint'],
    ['run the linter', 'lint'],
    ['run typecheck', 'typecheck'],
    ['run type check', 'typecheck'],
    ['run check', 'check'],
    ['Mochi please run build', 'build'],
  ]) {
    assert.equal(runPackageScriptRequest(phrase), script, phrase);
  }
  for (const phrase of [
    'run install',
    'run deploy',
    'run start',
    'run a script',
    'run build and test',
    'run tests',
    'run powershell',
  ]) {
    assert.equal(runPackageScriptRequest(phrase), null, phrase);
  }
});

test('resolvePackageScript reads whitelisted scripts from package.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mochi-repo-'));
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    scripts: { test: 'node --test', build: 'node build.mjs', lint: 'eslint .' },
  }));
  assert.deepEqual(await resolvePackageScript(dir, 'build'), { command: 'npm', args: ['run', 'build'], cwd: dir });
  assert.equal(await resolvePackageScript(dir, 'deploy'), null);
  await writeFile(join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  assert.deepEqual(await resolvePackageScript(dir, 'lint'), { command: 'pnpm', args: ['run', 'lint'], cwd: dir });
});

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

test('build and lint output follow-ups are recognized separately from test output', () => {
  for (const [phrase, script] of [
    ['read build output', 'build'],
    ['read the build output', 'build'],
    ['what did the build say', 'build'],
    ['summarize the build results', 'build'],
    ['read lint output', 'lint'],
    ['what did the linter say', 'lint'],
    ['read typecheck output', 'typecheck'],
    ['read check output', 'check'],
    ['Mochi read build output', 'build'],
  ]) {
    assert.equal(commandOutputTarget(phrase), script, phrase);
  }
  for (const phrase of [
    'read test output',
    'read build and test output',
    'read output',
    'what did it say',
    'run build',
  ]) {
    assert.notEqual(commandOutputTarget(phrase), 'build', phrase);
  }
  assert.equal(commandOutputTarget('read test output'), 'test');
  assert.equal(commandOutputMoreTarget('read more build output'), 'build');
  assert.equal(commandOutputMoreTarget('read more test output'), 'test');
  assert.equal(commandOutputMoreTarget('read more lint output'), 'lint');
});

test('spokenTestDetail includes failure context after a failed run', () => {
  const stdout = ['# tests 2', '# pass 1', '# fail 1', '✖ broken case'].join('\n');
  const line = spokenTestDetail({ stdout, stderr: 'AssertionError: expected false', code: 1 });
  assert.match(line, /failed/i);
  assert.match(line, /broken case|AssertionError/);
  assert.ok(line.length <= 420);
});

test('repo task dialogue confirms before running build', async () => {
  const spoken = [];
  let spec = null;
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => 'Tests passed.',
    runPackageScript: async script => {
      spec = script;
      return 'Build finished.';
    },
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.wanted('run build'), true);
  assert.equal(dialogue.respond('run build'), true);
  assert.match(spoken.at(-1), /build/i);
  assert.match(spoken.at(-1), /demo-repo/i);
  assert.equal(spec, null);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(spec, 'build');
  assert.equal(spoken.at(-1), 'Build finished.');
});

test('repo task dialogue can queue test confirmation with an adoption intro', () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => 'Tests passed.',
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.queueRunTests('Watching demo-repo.'), true);
  assert.match(spoken.at(-1), /Watching demo-repo\./);
  assert.match(spoken.at(-1), /Run tests in demo-repo/i);
  assert.equal(dialogue.respond('yes'), true);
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

test('run-then-read phrasing is recognized separately from a bare run or read', () => {
  for (const phrase of [
    'run the tests then read the output',
    'run tests and read test output',
    'run unit tests and then what did the tests say',
    'run build then read the output',
    'run lint then read lint output',
    'Mochi run tests then read the output',
  ]) {
    assert.ok(runThenReadOutputRequest(phrase), phrase);
  }
  const testsChain = runThenReadOutputRequest('run tests then read the output');
  assert.equal(testsChain?.kind, 'runTests');
  assert.equal(testsChain?.thenReadOutput, true);
  const buildChain = runThenReadOutputRequest('run build then read the output');
  assert.equal(buildChain?.kind, 'runPackageScript');
  assert.equal(buildChain?.script, 'build');
  assert.equal(buildChain?.thenReadOutput, true);
  for (const phrase of [
    'run tests',
    'read test output',
    'run tests then run build',
    'run tests then read build output',
    'run build and test',
    'run tests on youtube',
  ]) {
    assert.equal(runThenReadOutputRequest(phrase), null, phrase);
  }
});

test('run-then-read chain speaks output once after confirm', async () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => ({
      summary: 'Tests failed. Check the output.',
      stdout: 'ok 1\nnot ok 2\nAssertionError: boom',
      stderr: '',
      code: 1,
    }),
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.wanted('run tests then read the output'), true);
  assert.equal(dialogue.respond('run tests then read the output'), true);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(spoken.at(-1), /not ok 2/);
  const afterRunCount = spoken.length;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(spoken.length, afterRunCount);
});

test('confirmed test run speaks stored output without a read follow-up', async () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => ({
      summary: 'Tests failed. Check the output.',
      stdout: 'ok 1\nnot ok 2\nAssertionError: boom',
      stderr: '',
      code: 1,
    }),
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.respond('run tests'), true);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(spoken.at(-1), /not ok 2/);
});

test('repo task dialogue re-reads stored output when asked after auto speech', async () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => ({
      summary: 'Tests failed. Check the output.',
      stdout: 'ok 1\nnot ok 2\nAssertionError: boom',
      stderr: '',
      code: 1,
    }),
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.respond('run tests'), true);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(spoken.at(-1), /not ok 2/);
  const afterRun = spoken.at(-1);
  assert.equal(dialogue.respond('read test output'), true);
  assert.equal(spoken.at(-1), afterRun);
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

test('test-output paging phrases are recognized separately from the first read', () => {
  for (const phrase of [
    'read more test output',
    'read the rest of the test output',
    'continue test output',
    'more test output',
    'next part of the test log',
    'Mochi read more test output',
  ]) {
    assert.equal(testOutputMoreRequest(phrase), true, phrase);
  }
  assert.equal(testOutputMoreRequest('read more'), false);
  assert.equal(testOutputMoreRequest('read test output'), false);
});

test('speakTestOutputPage chunks long logs and finishes short output in one pass', () => {
  const short = {
    summary: 'Tests failed. AssertionError: boom',
    stdout: 'not ok 1\nAssertionError: boom',
    stderr: '',
    code: 1,
  };
  const once = speakTestOutputPage(short, 0);
  assert.equal(once.atEnd, true);
  assert.ok(once.speech.includes('boom'));

  const buildOk = { summary: 'Build finished.', stdout: 'compiled main.js', stderr: '', code: 0 };
  const buildSpeech = speakTestOutputPage(buildOk, 0, 'build');
  assert.match(buildSpeech.speech, /Build finished/i);
  assert.doesNotMatch(buildSpeech.speech, /Tests passed/i);

  const words = Array.from({ length: 90 }, (_, i) => `line${i}`).join(' ');
  const long = {
    summary: 'Tests failed. Check output.',
    stdout: words,
    stderr: '',
    code: 1,
  };
  const first = speakTestOutputPage(long, 0);
  assert.equal(first.atEnd, false);
  assert.match(first.speech, /Tests failed/);
  assert.ok(first.nextOffset > 0);
  assert.ok(first.speech.length <= 450);

  const second = speakTestOutputPage(long, first.nextOffset);
  assert.ok(second.speech.includes('line'));
  const plain = testLogPlain(long.stdout, long.stderr);
  let offset = 0;
  let chunks = 0;
  while (offset < plain.length && chunks < 20) {
    const page = speakTestOutputPage(long, offset);
    offset = page.nextOffset;
    chunks += 1;
    if (page.atEnd) break;
  }
  assert.ok(chunks >= 2);
});

test('repo task dialogue reads build output only after a build run', async () => {
  const spoken = [];
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => ({
      summary: 'Tests passed.',
      stdout: 'ok 1',
      stderr: '',
      code: 0,
    }),
    runPackageScript: async script => ({
      summary: script === 'build' ? 'Build finished.' : `${script} finished.`,
      stdout: script === 'build' ? 'compiled main.js' : `${script} ok`,
      stderr: '',
      code: 0,
    }),
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.respond('run build'), true);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(spoken.at(-1), /compiled main|Build finished/);
  assert.equal(dialogue.respond('read build output'), true);
  assert.equal(spoken.at(-1), spoken.at(-2));
  assert.equal(dialogue.respond('read test output'), true);
  assert.match(spoken.at(-1), /run the tests/i);
});

test('repo task dialogue pages through long stored test output', async () => {
  const spoken = [];
  const words = Array.from({ length: 100 }, (_, i) => `fail-${i}`).join(' ');
  const dialogue = repoTaskDialogue({
    say: text => spoken.push(text),
    runTests: async () => ({
      summary: 'Tests failed. Many errors.',
      stdout: words,
      stderr: '',
      code: 1,
    }),
    repoName: () => 'demo-repo',
  });
  assert.equal(dialogue.respond('run tests'), true);
  assert.equal(dialogue.respond('yes'), true);
  await new Promise(resolve => setImmediate(resolve));
  const first = spoken.at(-1);
  assert.match(first, /Many errors|fail-0/);

  assert.equal(dialogue.respond('read more test output'), true);
  const second = spoken.at(-1);
  assert.notEqual(second, first);
  assert.match(second, /fail-/);
});