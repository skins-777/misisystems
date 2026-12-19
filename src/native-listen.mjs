export function createNativeListen({
  listeningMs = 15000,
  holdMs = 45000,
  now = () => Date.now(),
} = {}) {
  let until = 0;

  function awake() {
    return now() < until;
  }

  function emit(action) {
    if (!action || (action !== 'wake' && now() >= until)) return false;
    until = action === 'sleep' ? 0 : now() + listeningMs;
    return true;
  }

  function beginTurn(speakMs = 32000) {
    if (now() < until) until = now() + speakMs;
  }

  function hold() {
    until = now() + holdMs;
  }

  function release() {
    if (until) until = now() + listeningMs;
  }

  function sleep() {
    until = 0;
  }

  return { awake, emit, beginTurn, hold, release, sleep, listeningMs, holdMs };
}
