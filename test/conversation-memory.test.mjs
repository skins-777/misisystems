import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConversation } from '../src/conversation.mjs';
import { createCompanion } from '../src/companion.mjs';

function brain(reply) {
  return {
    async chat(messages) {
      return typeof reply === 'function' ? reply(messages) : reply;
    },
  };
}

test('conversation memory stays in the session unless a profile opts in', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-memory-'));
  const memoryPath = join(dir, 'memory.json');
  const first = createConversation({ brain: brain('Pasta.'), memoryPath, persist: false });
  assert.equal(await first.answer('What should I cook?'), 'Pasta.');
  await assert.rejects(() => readFile(memoryPath, 'utf8'));

  const restarted = createConversation({ brain: brain('Soup.'), memoryPath, persist: false });
  await restarted.load();
  assert.equal(restarted.active(), false);
  assert.deepEqual(restarted.turns(), []);
});

test('opt-in memory survives restart and reset clears the file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-memory-on-'));
  const memoryPath = join(dir, 'memory.json');
  const first = createConversation({ brain: brain('Saved answer.'), memoryPath, persist: true });
  await first.answer('Remember this');
  const saved = JSON.parse(await readFile(memoryPath, 'utf8'));
  assert.equal(saved.turns.at(-1).content, 'Saved answer.');

  const restarted = createConversation({ brain: brain('Later.'), memoryPath, persist: true });
  await restarted.load();
  assert.equal(restarted.active(), true);

  await restarted.reset({ disk: true });
  await assert.rejects(() => readFile(memoryPath, 'utf8'));
  const after = createConversation({ brain: brain('Fresh.'), memoryPath, persist: true });
  await after.load();
  assert.equal(after.active(), false);
});

test('a late answer cannot restore memory after reset', async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const conversation = createConversation({
    persist: true,
    memoryPath: join(await mkdtemp(join(tmpdir(), 'miso-late-')), 'memory.json'),
    brain: {
      async chat() {
        await pending;
        return 'Too late';
      },
    },
  });
  const answering = conversation.answer('Hold on');
  await conversation.reset({ disk: true });
  release();
  await answering.catch(() => {});
  assert.equal(conversation.active(), false);
  assert.deepEqual(conversation.turns(), []);
});

test('clearing memory waits out a pending history write', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-clear-write-'));
  const memoryPath = join(dir, 'memory.json');
  let release;
  let started;
  const writing = new Promise(resolve => { started = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  const conversation = createConversation({
    persist: true,
    memoryPath,
    brain: brain('Saved answer.'),
    writeFileImpl: async (...args) => {
      started();
      await held;
      return writeFile(...args);
    },
  });
  const answering = conversation.answer('Remember this').catch(() => {});
  await writing;
  const clearing = conversation.reset({ disk: true });
  release();
  await clearing;
  await answering;
  await assert.rejects(() => readFile(memoryPath, 'utf8'));
  const reopened = createConversation({ persist: true, memoryPath, brain: brain('Fresh.') });
  await reopened.load();
  assert.equal(reopened.active(), false);
  assert.deepEqual(reopened.turns(), []);
});

test('changing only the voice keeps opted-in Miso history on disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-keep-'));
  const companion = await createCompanion({
    userData: dir,
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'Keep this answer.' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    which: async () => '',
  });
  await companion.apply({ persistMemory: true });
  await companion.converse('Remember the pasta');
  const before = JSON.parse(await readFile(join(dir, 'miso', 'memory.json'), 'utf8'));
  assert.equal(before.turns.at(-1).content, 'Keep this answer.');
  await companion.apply({ voice: 'qwen3' });
  const after = JSON.parse(await readFile(join(dir, 'miso', 'memory.json'), 'utf8'));
  assert.equal(after.turns.at(-1).content, 'Keep this answer.');
  companion.stopServers();
});

test('memory opt-in stays with the profile that granted it', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-consent-'));
  const fetchImpl = async () => new Response(JSON.stringify({
    choices: [{ message: { content: 'Local reply.' } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  const first = await createCompanion({ userData: dir, fetchImpl, which: async () => '' });
  await first.apply({ persistMemory: true });
  await first.converse('Miso secret');
  await first.apply({ profile: 'mochi', preset: '', voice: '' });
  assert.equal(first.snapshot().persistMemory, false);
  await first.converse('Mochi question');
  await assert.rejects(() => readFile(join(dir, 'mochi', 'memory.json'), 'utf8'));
  await first.apply({ profile: 'miso', preset: '', voice: '' });
  assert.equal(first.snapshot().persistMemory, true);
  first.stopServers();

  const relaunched = await createCompanion({ userData: dir, fetchImpl, which: async () => '' });
  assert.equal(relaunched.snapshot().profile, 'miso');
  assert.equal(relaunched.snapshot().persistMemory, true);
  assert.equal(relaunched.followUpActive(), true);
  await relaunched.apply({ profile: 'mochi', preset: '', voice: '' });
  assert.equal(relaunched.snapshot().persistMemory, false);
  relaunched.stopServers();
});

test('explicit clear reports a real deletion failure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-clear-fail-'));
  const memoryPath = join(dir, 'memory.json');
  const conversation = createConversation({
    persist: true,
    memoryPath,
    brain: brain('Saved.'),
    unlinkFile: async () => {
      const error = new Error('EACCES');
      error.code = 'EACCES';
      throw error;
    },
  });
  await conversation.answer('Keep until clear');
  await assert.rejects(() => conversation.reset({ disk: true }), /EACCES|clear|delet/i);
});

test('Miso and Mochi keep separate session memory', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-iso-'));
  const companion = await createCompanion({
    userData: dir,
    fetchImpl: async () => new Response(JSON.stringify({
      choices: [{ message: { content: 'Hello from the local brain.' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    which: async () => '',
  });
  await companion.converse('Miso question');
  assert.equal(companion.followUpActive(), true);
  await companion.apply({ profile: 'mochi', preset: '', voice: '' });
  assert.equal(companion.followUpActive(), false);
  companion.stopServers();
});
