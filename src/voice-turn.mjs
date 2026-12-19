export function createTurnGuard({
  idleMs = 15000,
  inferMs = 45000,
  onIdle,
  onSpeakStart,
  onSpeakEnd,
} = {}) {
  let token = 0;
  let abort = null;
  let timer = null;
  let speaking = false;

  function clear() {
    clearTimeout(timer);
    timer = null;
  }

  function arm(ms) {
    clear();
    timer = setTimeout(() => {
      timer = null;
      onIdle?.();
    }, ms);
  }

  function begin() {
    abort?.abort();
    abort = new AbortController();
    token += 1;
    arm(idleMs);
    return { token, signal: abort.signal };
  }

  function interrupt() {
    abort?.abort();
    abort = null;
    token += 1;
    clear();
    if (speaking) {
      speaking = false;
      onSpeakEnd?.();
    }
  }

  function wait(ms) {
    arm(ms);
  }

  function hold(id) {
    if (id !== token) return;
    arm(inferMs);
  }

  function release(id) {
    if (id !== token) return;
    arm(idleMs);
  }

  function setSpeaking(on) {
    if (on && !speaking) {
      speaking = true;
      onSpeakStart?.();
      return;
    }
    if (!on && speaking) {
      speaking = false;
      onSpeakEnd?.();
    }
  }

  return {
    begin,
    interrupt,
    wait,
    hold,
    release,
    speaking: setSpeaking,
    current: id => id === token,
    token: () => token,
    signal: () => abort?.signal,
    stop: clear,
  };
}
