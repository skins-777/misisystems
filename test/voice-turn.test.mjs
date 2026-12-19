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
