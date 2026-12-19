export function createTurnFeedback({ getToken, isAwake, speak }) {
  return function feedback(text, origin) {
    if (typeof text !== 'string' || !text) return false;
    if (origin !== getToken() || !isAwake()) return false;
    speak(text);
    return true;
  };
}
