export function createSpeakCancel({
  turns,
  cancelSynthesis,
  stopPlayback,
  releaseNative,
  bumpTurn,
} = {}) {
  function stopSpeech() {
    bumpTurn?.();
    cancelSynthesis?.();
    turns.playback(false);
    stopPlayback?.();
  }

  function cancelSpeech() {
    stopSpeech();
    turns.fallback();
    releaseNative?.();
  }

  function playbackDone(play) {
    if (!turns.playbackDone(play)) return false;
    releaseNative?.();
    return true;
  }

  return { stopSpeech, cancelSpeech, playbackDone };
}

export function registerSpeakEscape(shortcuts, cancelSpeech) {
  return shortcuts.register('Escape', cancelSpeech);
}
