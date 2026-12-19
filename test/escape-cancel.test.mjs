import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAskSession } from '../src/ask-session.mjs';
import { createNativeListen } from '../src/native-listen.mjs';
import { createSpeakCancel, registerSpeakEscape } from '../src/speak-cancel.mjs';

function fakeShortcuts() {
  const registered = new Map();
  return {
    registered,
    register(key, handler) {
      registered.set(key, handler);
      return true;
    },
    unregister(key) {
      registered.delete(key);
    },
  };
}

function harness(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const events = [];
  const releases = [];
  const stops = [];
  const shortcuts = fakeShortcuts();
  const listen = createNativeListen({ listeningMs: 15000, holdMs: 45000 });
  const session = createAskSession({
    idleMs: 15000,
    inferMs: 45000,
    speakMs: 32000,
    playMs: 45000,
    onIdle: () => events.push('idle'),
    onSpeakStart: () => {
      registerSpeakEscape(shortcuts, harnessSpeak.cancelSpeech);
      events.push('escape-on');
    },
    onSpeakEnd: () => {
      shortcuts.unregister('Escape');
      events.push('escape-off');
    },
  });
  const speak = createSpeakCancel({
    turns: session,
    cancelSynthesis() {},
    stopPlayback() { stops.push('speak-stop'); },
    releaseNative() {
      releases.push('release');
      listen.release();
    },
  });
  harnessSpeak = speak;
  return { events, releases, stops, shortcuts, listen, session, speak };
}

let harnessSpeak;

test('the registered Escape callback stops playback, releases once, and idles after 15 seconds', t => {
  const { events, releases, stops, shortcuts, listen, session, speak } = harness(t);
  listen.emit('wake');
  listen.emit('speech what is the weather');
  session.hear();
  session.infer();
  listen.hold();
  const play = session.playback();
  assert.equal(typeof shortcuts.registered.get('Escape'), 'function');
  assert.equal(shortcuts.registered.get('Escape'), speak.cancelSpeech);

  shortcuts.registered.get('Escape')();

  assert.deepEqual(stops, ['speak-stop']);
  assert.deepEqual(releases, ['release']);
  assert.equal(speak.playbackDone(play), false);
  assert.deepEqual(releases, ['release']);
  t.mock.timers.tick(14999);
  assert.equal(events.includes('idle'), false);
  assert.equal(listen.awake(), true);
  t.mock.timers.tick(2);
  assert.deepEqual(events.filter(item => item === 'idle'), ['idle']);
  assert.equal(listen.awake(), false);
  session.stop();
});

test('speech onset keeps the 32 second window after the production stop path', t => {
  const { listen, session, speak } = harness(t);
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

test('ask.mjs registers the shared production Escape cancel', () => {
  const ask = readFileSync(new URL('../src/ask.mjs', import.meta.url), 'utf8');
  assert.match(ask, /createSpeakCancel/);
  assert.match(ask, /registerSpeakEscape\(\s*globalShortcut\s*,\s*speakCancel\.cancelSpeech\s*\)/);
});
