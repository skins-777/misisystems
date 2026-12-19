import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCompanion } from '../src/companion.mjs';
import { saveCompanionConfig } from '../src/profiles.mjs';

async function seedHistory(dir, profile, text) {
  await mkdir(join(dir, profile), { recursive: true });
  await writeFile(join(dir, profile, 'memory.json'), JSON.stringify({
    turns: [
      { role: 'user', content: text },
      { role: 'assistant', content: text + ' reply' },
    ],
  }, null, 2) + '\n');
}

async function readHistory(dir, profile) {
  return JSON.parse(await readFile(join(dir, profile, 'memory.json'), 'utf8'));
}

async function readConfig(dir) {
  return JSON.parse(await readFile(join(dir, 'companion.json'), 'utf8'));
}

function delayedCompanion(dir, hold) {
  return createCompanion({
    userData: dir,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
    saveConfig: async (path, config) => {
      if (config.profile === 'mochi' && hold.waiting) {
        hold.entered?.();
        await hold.waiting;
      }
      await saveCompanionConfig(path, config);
    },
  });
}

function delaySwitch() {
  let release;
  let entered;
  const hold = {
    waiting: new Promise(resolve => { release = resolve; }),
    started: new Promise(resolve => { entered = resolve; }),
    entered: () => entered(),
    release: () => release(),
  };
  return hold;
}

test('Clear during a delayed Miso to Mochi switch leaves both histories', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-switch-clear-'));
  await saveCompanionConfig(join(dir, 'companion.json'), {
    profile: 'miso',
    preset: '',
    voice: '',
    persistMemory: { miso: true, mochi: true },
  });
  await seedHistory(dir, 'miso', 'Miso pasta');
  await seedHistory(dir, 'mochi', 'Mochi tabs');
  const hold = delaySwitch();
  const companion = await delayedCompanion(dir, hold);
  try {
    const switching = companion.apply({ profile: 'mochi', preset: '', voice: '' });
    await hold.started;
    await companion.resetConversation({ disk: true, profile: 'miso' }).catch(() => {});
    assert.equal((await readHistory(dir, 'miso')).turns[0].content, 'Miso pasta');
    assert.equal((await readHistory(dir, 'mochi')).turns[0].content, 'Mochi tabs');
    hold.release();
    const snap = await switching;
    assert.equal(snap.profile, 'mochi');
    assert.equal((await readHistory(dir, 'miso')).turns[0].content, 'Miso pasta');
    assert.equal((await readHistory(dir, 'mochi')).turns[0].content, 'Mochi tabs');
    await companion.resetConversation({ disk: true, profile: 'mochi' });
    await assert.rejects(() => readHistory(dir, 'mochi'));
    assert.equal((await readHistory(dir, 'miso')).turns[0].content, 'Miso pasta');
  } finally {
    companion.stopServers();
  }

  const reopened = await createCompanion({
    userData: dir,
    fetchImpl: async () => { throw new Error('offline'); },
    which: async () => '',
  });
  try {
    assert.equal(reopened.snapshot().profile, 'mochi');
    assert.equal(reopened.followUpActive(), false);
    await reopened.apply({ profile: 'miso', preset: '', voice: '' });
    assert.equal(reopened.followUpActive(), true);
  } finally {
    reopened.stopServers();
  }
});

test('Remember during a delayed Miso to Mochi switch leaves both consents', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-switch-remember-'));
  await saveCompanionConfig(join(dir, 'companion.json'), {
    profile: 'miso',
    preset: '',
    voice: '',
    persistMemory: { miso: false, mochi: false },
  });
  await seedHistory(dir, 'miso', 'Miso secret');
  await seedHistory(dir, 'mochi', 'Mochi secret');
  const hold = delaySwitch();
  const companion = await delayedCompanion(dir, hold);
  try {
    const switching = companion.apply({ profile: 'mochi', preset: '', voice: '' });
    await hold.started;
    await companion.apply({ persistMemory: true, expectedProfile: 'miso' }).catch(() => {});
    const during = await readConfig(dir);
    assert.equal(during.persistMemory.miso, false);
    assert.equal(during.persistMemory.mochi, false);
    hold.release();
    const snap = await switching;
    assert.equal(snap.profile, 'mochi');
    assert.equal(snap.persistMemory, false);
    const after = await readConfig(dir);
    assert.equal(after.persistMemory.miso, false);
    assert.equal(after.persistMemory.mochi, false);
    await companion.apply({ persistMemory: true, expectedProfile: 'mochi' });
    const granted = await readConfig(dir);
    assert.equal(granted.persistMemory.mochi, true);
    assert.equal(granted.persistMemory.miso, false);
  } finally {
    companion.stopServers();
  }
});
