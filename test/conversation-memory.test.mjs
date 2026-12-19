import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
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
