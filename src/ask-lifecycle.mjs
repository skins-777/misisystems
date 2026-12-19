import { createTurnGuard } from './voice-turn.mjs';

export function createAskLifecycle({
  idleMs = 15000,
  inferMs = 45000,
  speakMs = 32000,
  onIdle,
  onSpeakStart,
  onSpeakEnd,
} = {}) {
  const guard = createTurnGuard({ idleMs, inferMs, onIdle, onSpeakStart, onSpeakEnd });
  let awake = null;

  function clearAwake() {
    clearTimeout(awake);
    awake = null;
  }

  function armAwake(ms) {
    clearAwake();
    awake = setTimeout(() => {
      awake = null;
      onIdle?.();
    }, ms);
  }

  function hear() {
    const turn = guard.begin();
    armAwake(idleMs);
    return turn.token;
  }

  function speaking() {
    guard.interrupt();
    armAwake(speakMs);
  }

  function infer(token) {
    guard.hold(token);
    armAwake(inferMs);
  }

  function release(token) {
    guard.release(token);
    armAwake(idleMs);
  }

  function interrupt() {
    guard.interrupt();
    clearAwake();
  }

  function playback(on = true) {
    guard.speaking(on);
  }

  function stop() {
    guard.stop();
    clearAwake();
  }

  return {
    hear,
    speaking,
    infer,
    release,
    interrupt,
    playback,
    stop,
    current: token => guard.current(token),
    token: () => guard.token(),
  };
}
