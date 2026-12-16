# Backlog

Ordered by impact. Verify an item before changing code. Do not widen a pull request to the next item.

## Fast speech

One pull request each. Measure every change on `bench/fastspeech/` (espeak-ng tiers + `routeSpeechResult` routing). Audio and weights stay out of git.

1. **Vosk grammar for natural commands.** Command list with `[unk]` for natural-mode phrases, scored on the fastspeech benchmark (WER + routing at 1.25×–1.75× without regressing 1.0×).
2. **whisper.cpp tiny.en q8_0 second listen.** Compare against base.en on the same benchmark; CPU-only, pinned sha256 like `install-deps.mjs`.
3. **Synthetic training audio generator.** Piper TTS, several voices, 1.2–1.8× speed; output under `.cache/` or `private/`, not committed.
4. **tiny.en fine-tune on fast speech.** Synthetic + licensed (`manifest-licensed.json`) + `private/` recordings, hard-example mining; training off CI; release assets fetched by sha256 like MiniLM.
5. **Loop rule for speech model changes.** A model swap must beat held-out WER and routing on fast tiers without regressing 1.0×, or the change is reverted (document in IMPROVE.md / gate when wired).

## Next

1. ~~**Page read position survives listening idle.**~~ Listening idle no longer calls `reader.reset()`, so “read more” still works after the fifteen-second timeout when Chrome stays on the same window. Explicit sleep, pause, and blocked paths still clear page progress with the rest of voice context.

2. ~~**Conversation memory is partial.**~~ Idle timeout dismisses the pointer UI without clearing locate context, keeps `heard` and open browser confirmations, and leaves video-dialogue state until its own fifteen-second hold expires. `lastAction` still powers repeats and post-completion tab, video, and seek corrections. Explicit sleep, pause, and blocked paths still fully reset voice context.

3. ~~**Short confirmation window after idle.**~~ Pointer confirmation now matches the fifteen-second listening idle, hides on idle without dropping a pending yes, and refreshes while speech keeps the turn open. Video dialogue holds refresh on the same cadence and stop their expiry timer on idle dismiss without clearing the question.

4. ~~**Open-ended questions fall through to unknown.**~~ Voice now routes "explain this code" and related phrases to the local Git diff walkthrough (spoken explanation, same step cycle as Ctrl+Alt+M). Weather, time, and joke questions get a clear decline. Arbitrary screen questions still need OpenAI or a future local path; README explain-back for editor UI is unchanged.

5. ~~**Speech routing scores are outside CI.**~~

## Next

- ~~**Page-reader phrases.**~~ “Keep going” and “go on” continue page reading like “read more”, with the same window guardrails (`src/page-reader.mjs`, `test/local-voice.test.mjs`).
- ~~**Open screen questions without OpenAI.**~~ “What does this button do?”, “what will this button do?”, and similar link/control phrasing in natural mode now list visible controls through the page reader (`controls` UIA pass), same as “what can I click here?”. Free-form semantics still need OpenAI or README explain-back; `unclear` transcripts still skip the page-reader path.

## Next

- ~~**Screen questions on uncertain transcripts.**~~ Natural mode now routes low-confidence control questions through the page reader’s `controls` pass (`pageReaderWanted` in `src/page-reader.mjs`, `src/ask.mjs`). Uncertain “read more” and full-page reads still wait for a clearer line.
- ~~**Named control explain-back.**~~ Phrases like “what does the Save button do?” or “what is the Help link?” call a local `control` UIA describe pass and speak the matched accessible name and role (`src/page-reader.mjs`, `native/Desktop.cs`, `test/local-voice.test.mjs`). Generic “this button” questions still list controls; semantics beyond name and role still need OpenAI or README explain-back.

## Next

- ~~**Follow-up after a control list.**~~ After a controls listing, “tell me about …” and ordinals like “the second one” resolve against the last list and call the local `control` describe pass instead of running another full-page controls scan. The list stays on the stack for further follow-ups until a full voice reset.
- **Named control on uncertain short labels.** One-word names under four characters still need an exact UIA match; partial names could fall back to listing when confidence is low.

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

### Fast speech benchmark baseline, 2026-12-16

Sixteen speech-score phrases (`test/long-speech.ps1`), espeak-ng en-US at 150 wpm with the fixture silences, then sox tempo for **1.25×**, **1.5×**, and **1.75×**. **Vosk** is `vosk-model-small-en-us-0.15` with an **open recognizer** and natural-mode `unclear` when mean word confidence is below 0.60 (`bench/fastspeech/decode-vosk.py`). **Whisper** is whisper.cpp **b5907** CPU on Ubuntu, four threads. Routing uses `routeSpeechResult()` with the expectations in `bench/fastspeech/phrases.json`. Machine: 4 vCPU Intel Xeon, no GPU, about 16 GB RAM.

| Decoder | 1.0× WER | 1.0× routed | 1.25× WER | 1.25× routed | 1.5× WER | 1.5× routed | 1.75× WER | 1.75× routed | 1.0× median ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vosk small | 20.8% | 7 / 16 | 30.2% | 5 / 16 | 42.6% | 3 / 16 | 43.0% | 3 / 16 | 742 |
| Whisper tiny.en | 24.8% | 10 / 16 | 15.7% | 12 / 16 | 27.2% | 10 / 16 | 33.1% | 7 / 16 | 317 |
| Whisper base.en | 15.9% | 12 / 16 | 18.7% | 10 / 16 | 27.9% | 8 / 16 | 35.1% | 8 / 16 | 632 |

Full local run: `node bench/fastspeech/run.mjs` (~109 s for 64 clips × three decoders). CI runs `node bench/fastspeech/run.mjs --ci` (1.0×, Vosk only, ~14 s decode after deps).
