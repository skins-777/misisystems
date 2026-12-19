import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNativeListen } from '../src/native-listen.mjs';

test('a slow reply past 15 seconds still accepts a spoken interruption', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const listen = createNativeListen({ listeningMs: 15000, holdMs: 45000 });
  assert.equal(listen.emit('wake'), true);
  assert.equal(listen.emit('speech what is the weather'), true);
  listen.hold();
  t.mock.timers.tick(16000);
  assert.equal(listen.awake(), true);
  assert.equal(listen.emit('speech stop'), true);
});

test('finishing a held reply returns to the normal listening deadline', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const listen = createNativeListen({ listeningMs: 15000, holdMs: 45000 });
  listen.emit('wake');
  listen.emit('speech what is the weather');
  listen.hold();
  t.mock.timers.tick(16000);
  listen.release();
  assert.equal(listen.awake(), true);
  t.mock.timers.tick(14999);
  assert.equal(listen.awake(), true);
  t.mock.timers.tick(2);
  assert.equal(listen.awake(), false);
});

test('sleep and cancellation stop the native recognizer immediately', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const listen = createNativeListen({ listeningMs: 15000, holdMs: 45000 });
  listen.emit('wake');
  listen.hold();
  listen.sleep();
  assert.equal(listen.awake(), false);
  assert.equal(listen.emit('speech hello'), false);
});

test('native sources hold and release the Windows recognizer deadline', async () => {
  const { readFile } = await import('node:fs/promises');
  const commands = await readFile(new URL('../native/Commands.cs', import.meta.url), 'utf8');
  const vosk = await readFile(new URL('../native/Vosk.cs', import.meta.url), 'utf8');
  const windows = await readFile(new URL('../src/ask-windows.mjs', import.meta.url), 'utf8');
  assert.match(commands, /public static void Hold\(\)/);
  assert.match(commands, /public static void Release\(\)/);
  assert.match(commands, /HoldMs=45000/);
  assert.match(vosk, /line=="hold"/);
  assert.match(vosk, /line=="release"/);
  assert.match(windows, /child\.stdin\.write\('hold\\n'\)/);
  assert.match(windows, /child\.stdin\.write\('release\\n'\)/);
});

test('speech onset keeps the 32 second native deadline through a long request', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { createAskSession } = await import('../src/ask-session.mjs');
  const { createSpeakCancel } = await import('../src/speak-cancel.mjs');
  const listen = createNativeListen({ listeningMs: 15000, holdMs: 45000 });
  const session = createAskSession({ idleMs: 15000, inferMs: 45000, speakMs: 32000 });
  const speak = createSpeakCancel({
    turns: session,
    releaseNative: () => listen.release(),
  });
  listen.emit('wake');
  listen.beginTurn();
  session.hear();
  session.speaking();
  speak.stopSpeech();
  t.mock.timers.tick(16000);
  assert.equal(listen.awake(), true);
  t.mock.timers.tick(15000);
  assert.equal(listen.awake(), true);
  assert.equal(listen.emit('speech what is the weather today'), true);
  session.stop();
});

test('a held native listen expires if the hold is never released', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const listen = createNativeListen({ listeningMs: 15000, holdMs: 45000 });
  listen.emit('wake');
  listen.hold();
  t.mock.timers.tick(44999);
  assert.equal(listen.awake(), true);
  t.mock.timers.tick(2);
  assert.equal(listen.awake(), false);
});
