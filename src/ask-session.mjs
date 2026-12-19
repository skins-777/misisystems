import { createAskLifecycle } from './ask-lifecycle.mjs';

export function createAskSession({
  idleMs = 15000,
  inferMs = 45000,
  speakMs = 32000,
  playMs = 45000,
  onIdle,
  onSpeakStart,
  onSpeakEnd,
} = {}) {
  const life = createAskLifecycle({
    idleMs,
    inferMs,
    speakMs,
    onIdle,
    onSpeakStart,
    onSpeakEnd,
  });
  let playId = 0;
  let playing = 0;
  let held = 0;

  function setIdleMs(ms) {
    life.setIdleMs(ms);
  }

  function hear() {
    playing = 0;
    held = life.hear();
    return held;
  }

  function speaking() {
    playing = 0;
    life.speaking();
  }

  function infer() {
    held = held || life.token() || life.hear();
    life.infer(held);
    return held;
  }

  function playback(on = true) {
    if (!on) {
      life.playback(false);
      return playing;
    }
    held = held || life.token() || life.hear();
    life.infer(held);
    playing = ++playId;
    life.playback(true);
    return playing;
  }

  function playbackDone(id) {
    if (!id || id !== playing) return false;
    playing = 0;
    life.playback(false);
    if (held && life.current(held)) life.release(held);
    return true;
  }

  function fallback() {
    playing = 0;
    life.playback(false);
    if (held && life.current(held)) life.release(held);
  }

  function interrupt() {
    playing = 0;
    life.speaking();
  }

  function stop() {
    playing = 0;
    held = 0;
    life.stop();
  }

  return {
    setIdleMs,
    hear,
    speaking,
    infer,
    playback,
    playbackDone,
    fallback,
    interrupt,
    stop,
    current: token => life.current(token),
    token: () => life.token(),
    playMs,
  };
}
