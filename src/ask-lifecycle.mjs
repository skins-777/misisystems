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

  function setIdleMs(ms) {
    idleMs = ms;
  }

  function hear() {
    const turn = guard.begin();
    guard.wait(idleMs);
    return turn.token;
  }

  function speaking() {
    guard.interrupt();
    guard.wait(speakMs);
  }

  function infer(token) {
    guard.hold(token);
  }

  function release(token) {
    if (!guard.current(token)) return;
    guard.release(token);
    guard.wait(idleMs);
  }

  function interrupt() {
    guard.interrupt();
  }

  function playback(on = true) {
    if (on) {
      const token = guard.token();
      if (token) guard.hold(token);
    }
    guard.speaking(on);
  }

  function stop() {
    guard.interrupt();
    guard.stop();
  }

  return {
    setIdleMs,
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
