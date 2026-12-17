import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  loadDesktopSession,
  parseDesktopSession,
  saveDesktopSession,
  serializeDesktopSession,
} from '../src/desktop-session.mjs';

test('desktop session round-trips the trusted repo and diff walkthrough position', async () => {
  const step = { file: 'src/checkout.ts', line: 9, explanation: 'coupon cap', confidence: 1 };
  const json = serializeDesktopSession({ folder: 'C:\\repo', progress: step });
  assert.deepEqual(parseDesktopSession(json), { folder: 'C:\\repo', progress: { file: step.file, line: step.line, explanation: step.explanation } });
  const dir = await mkdtemp(join(tmpdir(), 'mochi-session-'));
  try {
    const path = join(dir, 'session.json');
    await saveDesktopSession(path, { folder: 'C:\\repo', progress: step });
    assert.deepEqual(await loadDesktopSession(path), { folder: 'C:\\repo', progress: { file: step.file, line: step.line, explanation: step.explanation } });
    await saveDesktopSession(path, { folder: undefined, progress: null });
    assert.deepEqual(await loadDesktopSession(path), { folder: undefined, progress: null });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('desktop session ignores unknown or corrupted files', async () => {
  assert.deepEqual(parseDesktopSession('{'), { folder: undefined, progress: null });
  assert.deepEqual(parseDesktopSession(JSON.stringify({ version: 2 })), { folder: undefined, progress: null });
  const dir = await mkdtemp(join(tmpdir(), 'mochi-session-'));
  try {
    const path = join(dir, 'session.json');
    await writeFile(path, 'not json');
    assert.deepEqual(await loadDesktopSession(path), { folder: undefined, progress: null });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('restored progress must still match a step in the current diff', async () => {
  const { readSample } = await import('../src/diff.mjs');
  const { pickRestoredProgress } = await import('../src/desktop-session.mjs');
  const data = await readSample();
  const step = data.steps[1];
  assert.deepEqual(pickRestoredProgress(data.steps, step), step);
  assert.equal(pickRestoredProgress(data.steps, { file: 'missing.ts', line: 1, explanation: 'x' }), null);
});