# Backlog

Ordered by impact. Verify an item before changing code. Do not widen a pull request to the next item.

1. **Conversation memory is partial.** `ask.mjs` keeps the last executed voice command across idle timeouts so "do that again" and similar phrases can replay scroll, tab, and media actions. Pending tab confirmations accept "the other tab" and related corrections; the same phrases work after a tab switch finishes by flipping `lastAction`. Ambiguous video picks accept "the other one" as the second result while a prompt is open, and the same phrase flips between the first two results after a completed play in the same window. Relative seeks accept "undo that" and "the other way" as a same-window sign flip. After a completed absolute seek in the same window, bare spoken times ("two thirty", "three minutes fifteen seconds") and phrases like "wrong time …" retarget playback without repeating "skip to". Remaining: `sleep()` still clears dialogue, pointer context, and `heard`, so a correction after idle may need the full phrase again.

2. ~~**Open-ended questions fall through to unknown.**~~ Voice now routes "explain this code" and related phrases to the local Git diff walkthrough (spoken explanation, same step cycle as Ctrl+Alt+M). Weather, time, and joke questions get a clear decline. Arbitrary screen questions still need OpenAI or a future local path; README explain-back for editor UI is unchanged.

3. ~~**Speech routing scores are outside CI.**~~ The gate and `test/speech-routing.test.mjs` now check committed natural-mode transcripts through `src/speech-routing.mjs` (the same `route()` as `test/speech-score.mjs`). Full PCM decode checks (`test/speech-score.mjs`, `test/site-score.mjs`, Windows voices, `MisoVoice-test.exe`) stay local.

## Checked, 2026-12-16

OpenDive is https://github.com/sahilmahendrakar/opendive (MIT). The announcement is https://x.com/sahilmdkr/status/2132995615969951816. Earlybird weights are public at https://huggingface.co/sahilmahendrakar/Earlybird-29M (MIT, fine-tuned from Moonshine Tiny, also MIT). Kinglet's weights are not public. `fastcu/live/weights.py` fetches them from the private repo `sahilmahendrakar/fastcu-weights`, and the README says they ship with a later write-up.

### Earlybird does not replace Vosk

Same 31 phrases as `test/command-speech.ps1` and `test/long-speech.ps1` (the speech-score set). Windows System.Speech is not on this machine, so the audio is espeak-ng en-US at 150 words per minute, 16 kHz, with the scripts' lead, pause, and tail silences. All three decoders heard that audio. Routing uses `test/speech-score.mjs`'s `route()` and the natural-mode rule from `native/Vosk.cs`: open Vosk recognizer, average word confidence, `unclear` below 0.60. Vosk is `vosk-model-small-en-us-0.15`, the hash pinned in `scripts/install-vosk.ps1`. Machine: 4 vCPU Intel Xeon, no GPU, about 16 GB RAM. This is not a Windows laptop.

| Decoder | Routed | Wrong action | Median time | RSS after load |
| --- | ---: | ---: | ---: | ---: |
| Vosk small, open recognizer | 20 / 31 | 1 | 676 ms (0.20× audio) | 159 MB |
| Earlybird 29M, `transcribe()` | 15 / 31 | 0 | 86 ms | 1018 MB, PyTorch |
| Earlybird streaming | | | 26 ms per 80 ms step (0.33×) | |
| Whisper base.en (the optional second pass's model, Python, not whisper.cpp) | 24 / 31 | 1 | 546 ms | |

Earlybird is behind Vosk on routing and behind Whisper base.en as well. Stripping its punctuation would pick up "watch me" and "yes and learn that" and still leave it short of Vosk. It is faster as a whole-file call, and one thread stays ahead of realtime while streaming, but the process is about a gigabyte because of PyTorch. Vosk is already inside the Windows helper. Earlybird is Python and does not run in `MisoVoice.exe`. Leave Vosk as the live decoder. Keep Whisper as the optional second listen.

### Kinglet, later, not a spike

Kinglet is two models: a 23M model that decides when there is enough to act, and a 2B model that picks the action. The 2B piece is a Liquid LFM "d1" adapter. The code records the LFM Open License v1.0, which allows commercial use only for entities under $10M annual revenue. The OpenDive repo is MIT; that does not relicense the base weights. Do not vendor them.

The author's figure, not measured here: 87% of 356 commands on screens the model was not trained on. The program itself is an Apple Silicon Mac app (Accessibility, microphone, screen recording). Mochi acts through Windows UI Automation. Kinglet chooses among candidates. It does not write the free-form screen explanation the OpenAI path returns, so it does not replace "what will this button do?".

When the weights are public, the license is accepted, and a Windows build exists: download them into `out/` with the published sha256, the same way MiniLM is installed, and try them only as a chooser in front of the existing confirm-before-click path. No spike until those three are true. A 2B checkpoint does not belong in git.
