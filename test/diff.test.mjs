import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { simpleGit } from 'simple-git';
import { noIndexDiffError, readRepository, readSample, sampleDir, walkthrough } from '../src/diff.mjs';
import { matchNumber } from '../src/windows.mjs';

test('the live sample has exactly three stops and a structured note for each', async () => {
  const data = await readSample();
  assert.deepEqual(data.steps.map(s => [s.file, s.line]),
    [5, 9, 11].map(n => ['src/checkout.ts', n]));
  for (const step of data.steps) {
    assert.deepEqual(Object.keys(step), ['file', 'line', 'explanation', 'confidence']);
    assert.match(step.explanation, /\$/);
    assert.equal(step.confidence, 1);
  }
  assert.equal(data.files[0].rows.length, 17);
});

test('a missing no-index path is an error, not an empty diff', async () => {
  const git = simpleGit({ baseDir: sampleDir, errors: noIndexDiffError });
  await assert.rejects(git.diff(['--no-index', '--', 'missing-a.ts', 'missing-b.ts']));
});

test('a repository with staged and unstaged edits is read without modifying the files or index', async () => {
  await using temp = await mkdtempDisposable(join(tmpdir(), 'miso-diff-'));
  const git = simpleGit(temp.path);
  const file = 'cart items.ts';
  const path = join(temp.path, file);
  await git.init();
  assert.equal((await readRepository(temp.path)).files.length, 0);
  const old = ['a', 'b', 'c', 'd', 'e'];
  await writeFile(path, old.join('\n'));
  assert.equal((await readRepository(temp.path)).files.length, 0);
  await git.add(file);
  assert.equal((await readRepository(temp.path)).steps.length, 5);
  await git.raw(['-c', 'user.name=Miso Test', '-c', 'user.email=test@example.invalid',
    'commit', '--no-gpg-sign', '-m', 'Test baseline']);
  await writeFile(path, 'a\nsecond\nc\nd\ne');
  await git.add(file);
  const changed = 'a\nsecond\nc\nd\nlast';
  await writeFile(path, changed);
  const staged = await git.diff(['--cached']);
  const data = await readRepository(temp.path);
  assert.deepEqual(data.steps.map(s => [s.file, s.line]), [[file, 2], [file, 5]]);
  assert.match(data.steps[0].explanation, /“b” with “second”/);
  assert.match(data.steps[1].explanation, /“e” with “last”/);
  assert.equal(await git.diff(['--cached']), staged);
  assert.equal(await readFile(path, 'utf8'), changed);
});

test('multiple hunks, deleted files, blank lines, and missing final newlines', () => {
  const data = walkthrough(
    'diff --git a/gone b/gone\ndeleted file mode 100644\n--- a/gone\n+++ /dev/null\n@@ -1 +0,0 @@\n-a\n' +
    'diff --git a/name.js b/name.js\n--- a/name.js\n+++ b/name.js\n@@ -2,2 +2,3 @@\n-b\n-c\n+x\n+\n+y\n' +
    '@@ -105 +106 @@\n-before\n+after\n\\ No newline at end of file\n', 'test');
  assert.equal(data.files.length, 1);
  assert.deepEqual(data.steps.map(s => s.line), [2, 4, 106]);
  assert.equal(data.files[0].rows.filter(row => row.type === 'gap').length, 2);
});

test('deletion-only patches and large diffs never make up line targets', () => {
  const patch = 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1 @@\n-foo\n bar\n';
  assert.equal(walkthrough(patch, 'test').steps.length, 0);
  assert.throws(() => walkthrough(' '.repeat(2_000_001)), /too large/);
});

const labels = (numbers, offset = 0, scale = 1) =>
  numbers.map(n => ({ line: n, x: -100 * scale, y: (n * 22 + offset) * scale }));

test('negative screen coordinates, DPI, and interpolated missing digits', () => {
  for (const scale of [1, 1.25, 1.5, 2]) {
    const words = labels([4, 10, 11, 12, 13], 0, scale);
    for (const line of [5, 9, 10, 13]) {
      assert.deepEqual(matchNumber(words, line, -105 * scale, scale),
        { x: Math.round(-95 * scale), y: Math.round(line * 22 * scale) });
    }
  }
});

test('do not point offscreen, across a fold, or at ambiguous or unsupported numbers', () => {
  const words = labels([4, 5, 6, 7, 8, 9]);
  assert.equal(matchNumber(words, 3, -100, 1), null);
  assert.equal(matchNumber(words, 10, -100, 1), null);
  assert.equal(matchNumber(words, 7, 100, 1), null);
  assert.equal(matchNumber([...words, ...labels([6, 7, 8], 200)], 7, -100, 1), null);
  assert.equal(matchNumber([...labels([4, 5]), ...labels([7, 8, 9], -22)], 6, -100, 1), null);
  assert.equal(matchNumber(labels([5, 6]), 5, -100, 1), null);
});
