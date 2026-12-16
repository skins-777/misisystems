# Backlog

Ordered by impact. Verify an item before changing code. Do not widen a pull request to the next item.

1. **No conversation memory across turns.** After an action finishes, or after the 15-second idle timeout, `ask.mjs` `sleep()` clears the dialogue, the pointer context, and the last heard phrase. The next utterance cannot mean "do that again", "the other one", or "no, that tab". `heard` is only used to strip a correction prefix. A follow-up has nothing to attach to unless a question is still open.

2. **Open-ended questions fall through to unknown.** "explain this code", "what does this do", and "what time is it" are explicit `unknown` examples in `src/intent.mjs`. A spoken question never reaches the deterministic diff explanations. The gesture interpreter misses, and Mochi answers with a shrug or `Heard …`. The README still lists explain-back as future work. Prefer a local deterministic reply, or a clear "I can't explain that yet", over treating the question as a gesture.

3. **Speech routing scores are outside CI.** `test/site-score.mjs` and `test/speech-score.mjs` need Windows voices and the compiled helper, so a transcript regression is invisible to the loop. When a headless fixture exists that does not record a microphone or open Chrome, fold that score into the gate.
