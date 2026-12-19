import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_PROFILE, listProfiles, loadProfile, resolveCompanion, resolvePreset,
  saveCompanionConfig,
} from '../src/profiles.mjs';
import { localUrl } from '../src/local-url.mjs';

test('default Miso and Mochi profiles load with separate wake words and data dirs', async () => {
  const profiles = await listProfiles();
  const ids = profiles.map(profile => profile.id).sort();
  assert.deepEqual(ids, ['miso', 'mochi']);
  const miso = await loadProfile('miso');
  const mochi = await loadProfile('mochi');
  assert.equal(DEFAULT_PROFILE, 'miso');
  assert.equal(miso.wakeWord, 'Hey Miso');
  assert.equal(mochi.wakeWord, 'Hey Mochi');
  assert.equal(miso.dataDir, 'miso');
  assert.equal(mochi.dataDir, 'mochi');
  assert.notEqual(miso.dataDir, mochi.dataDir);
  assert.match(miso.systemPrompt, /everyday companion/i);
  assert.match(mochi.systemPrompt, /code tutor/i);
});

test('Miso presets switch Pocket TTS plus MolmoWeb2-4B and the Haru alternate', async () => {
  const miso = await loadProfile('miso');
  const primary = resolvePreset(miso, 'pocket-molmo4b');
  const alternate = resolvePreset(miso, 'haru-molmo2b');
  assert.equal(primary.brain.model, 'MolmoWeb2-4B');
  assert.equal(primary.brain.fallbackModel, 'Qwen3-VL-4B');
  assert.equal(primary.brain.device, 'gpu');
  assert.equal(primary.voice.backend, 'pocket');
  assert.equal(alternate.brain.model, 'MolmoWeb2-2B');
  assert.equal(alternate.brain.device, 'cpu');
  assert.equal(alternate.voice.backend, 'haru');
  assert.equal(resolvePreset(miso, 'pocket-molmo4b', 'kokoro').voice.backend, 'kokoro');
});

test('Mochi profile is ready for Qwen3-8B and keeps a localhost brain', async () => {
  const mochi = await loadProfile('mochi');
  const preset = resolvePreset(mochi, mochi.defaultPreset);
  assert.equal(preset.brain.model, 'Qwen3-8B');
  assert.equal(preset.brain.endpoint, 'http://127.0.0.1:8080');
});

test('profile endpoints reject remote hosts', () => {
  assert.throws(() => localUrl('https://api.openai.com/v1'), /127\.0\.0\.1 or localhost/);
  assert.equal(localUrl('http://127.0.0.1:8080').hostname, '127.0.0.1');
  assert.equal(localUrl('http://localhost:8000').hostname, 'localhost');
});

test('companion config can switch profiles without mixing memory dirs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'miso-profile-'));
  await saveCompanionConfig(join(dir, 'companion.json'), { profile: 'mochi', preset: 'qwen-coder', voice: 'kokoro' });
  const resolved = await resolveCompanion(dir);
  assert.equal(resolved.profile.id, 'mochi');
  assert.equal(resolved.preset.id, 'qwen-coder');
  assert.equal(resolved.preset.voice.backend, 'kokoro');
  assert.equal(resolved.dataDir, join(dir, 'mochi'));
  const saved = JSON.parse(await readFile(join(dir, 'companion.json'), 'utf8'));
  assert.equal(saved.profile, 'mochi');
});
