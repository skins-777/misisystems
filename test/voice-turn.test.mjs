import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTurnGuard } from '../src/voice-turn.mjs';

test('speech onset cancels the previous local-brain turn', async () => {
  const guard = createTurnGuard({ idleMs: 15000, inferMs: 45000 });
  const first = guard.begin();
  let aborted = false;
  first.signal.addEventListener('abort', () => { aborted = true; });
  guard.interrupt();
  assert.equal(aborted, true);
  assert.equal(guard.current(first.token), false);
  const second = guard.begin();
  assert.equal(guard.current(second.token), true);
});

test('a 16 second answer is kept alive while inference is running', async () => {
  const slept = [];
  const guard = createTurnGuard({
    idleMs: 20,
    inferMs: 80,
    onIdle: () => slept.push('idle'),
  });
  const turn = guard.begin();
  guard.hold(turn.token);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(slept, []);
  assert.equal(guard.current(turn.token), true);
  guard.release(turn.token);
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.deepEqual(slept, ['idle']);
});

test('interrupt clears a released idle timer so it cannot fire later', async () => {
  const slept = [];
  const guard = createTurnGuard({
    idleMs: 30,
    inferMs: 80,
    onIdle: () => slept.push('idle'),
  });
  const turn = guard.begin();
  guard.release(turn.token);
  guard.interrupt();
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(slept, []);
  guard.stop();
});

test('ask lifecycle keeps one captured turn across inference, playback and the idle timer', async () => {
  const { createAskLifecycle } = await import('../src/ask-lifecycle.mjs');
  const events = [];
  const life = createAskLifecycle({
    idleMs: 40,
    inferMs: 90,
    speakMs: 70,
    onIdle: () => events.push('idle'),
    onSpeakStart: () => events.push('escape-on'),
    onSpeakEnd: () => events.push('escape-off'),
  });
  const turn = life.hear();
  life.infer(turn);
  await new Promise(resolve => setTimeout(resolve, 55));
  assert.equal(life.current(turn), true);
  assert.deepEqual(events, []);
  life.release(turn);
  life.playback();
  life.interrupt();
  await new Promise(resolve => setTimeout(resolve, 55));
  assert.equal(events.includes('idle'), false);
  assert.deepEqual(events.filter(item => item.startsWith('escape')), ['escape-on', 'escape-off']);
  const next = life.hear();
  assert.equal(life.current(turn), false);
  assert.equal(life.current(next), true);
  life.stop();
});

test('playback finish releases the Escape cancel hook', () => {
  const events = [];
  const guard = createTurnGuard({
    onSpeakStart: () => events.push('escape-on'),
    onSpeakEnd: () => events.push('escape-off'),
  });
  guard.speaking(true);
  guard.speaking(false);
  assert.deepEqual(events, ['escape-on', 'escape-off']);
});
