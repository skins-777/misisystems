# Backlog

Ordered by impact. Verify an item before changing code. Do not widen a pull request to the next item.

## Fast speech

One pull request each. Measure every change on `bench/fastspeech/` (espeak-ng tiers + `routeSpeechResult` routing). Audio and weights stay out of git. Full ASR matrix: `node bench/fastspeech/install-deps.mjs --full`, then `node bench/fastspeech/run.mjs` (not CI).

1. ~~**Sherpa-ONNX Parakeet TDT 0.6B v2 int8 install + opt-in second listen hook.**~~ `scripts/install-parakeet.ps1` pins weights under `out/parakeet/`; `MISO_PARAKEET_SECOND=1` routes the natural-mode second pass through `scripts/decode-parakeet-pcm.py` (sherpa-onnx Python). Whisper base stays the default when the flag is unset. **Still open:** C# sherpa in `MisoVoice.exe`, Parakeet-first on fast tiers in `check:speech`, and gate at 1.25×–1.75× when CI can run sherpa.
2. **Moonshine Tiny (sherpa-onnx ORT) under ~30 MB.** Sub-100 ms median here; weaker than Parakeet at 1.25×–1.75× but smallest strong decoder — compare before shipping both.
3. **Vosk grammar for natural commands.** Keep the live `MisoVoice.exe` path; grammar + `[unk]` may recover routing without swapping the live decoder.
4. **whisper.cpp small.en second listen.** Lowest WER among whisper.cpp models in the matrix; ~1.9 s median per utterance on this CPU (borderline for a second pass).
5. **Synthetic training audio generator.** Piper TTS, several voices, 1.2–1.8× speed; output under `.cache/` or `private/`, not committed.
6. **Fine-tune on fast speech (Parakeet 0.6B or whisper-small).** Worth it: even the best decoders still drop routing and WER at 1.75× (see survey); train on synthetic + licensed + `private/` with routing-aware loss or hard-example mining; weights off CI, sha256 release like MiniLM.
7. ~~**Loop rule for speech model changes.**~~ CI enforces `bench/fastspeech/ci-baseline.json` on `run.mjs --ci`, and the gate compares Vosk-small 1.0× routing, wrong-route count, and mean WER between `origin/main` and the pull request head; `IMPROVE.md` documents both. Extend the gate to 1.25×–1.75× when a second-listen or live decoder swap is ready for CI.

## Next

1. ~~**Revert PR #34 (restore Mochi name).**~~ Merge `aabb4ccf` renamed the voice assistant to Miso; `git revert -m 1` on that merge restores **Mochi** wake word, dock/settings/viewer copy, and tests (`test/navigation.test.mjs`, `test/intent.test.mjs`). Product name **Miso Systems** and `MisoVoice.exe` are unchanged.

2. ~~**Voice summary of changed files.**~~ “What files changed?”, “how many changes are there?”, and similar inventory phrases read the current Git diff locally and speak each filename with its stop count (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). Does not switch files or repeat the last explanation.

3. ~~**Repeat last diff explanation on “say that again”.**~~ Walkthrough phrases re-speak the current stop without advancing; gesture repeats stay on `lastAction` (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`).

4. ~~**Voice named-file diff explain and per-file summary.**~~ “Explain changes in checkout.ts”, “what changed in util.mjs”, and similar phrases match changed paths in the current diff, speak that file’s stops or inventory, and walkthrough follow-ups keep `progress.file` without requiring the editor title to stay on that file (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`).

5. ~~**Jarvis-level local conversation.**~~ Open questions, everyday conversation, and short follow-ups now go to a local `llama-server` on `127.0.0.1` through the Miso/Mochi profiles (`src/local-brain.mjs`, `src/conversation.mjs`, `src/ask.mjs`, `profiles/*.json`, `test/local-brain.test.mjs`). Fast desktop commands stay on the existing rules. Spoken replies use a pluggable local voice with text fallback (`src/local-voice.mjs`, `test/local-tts.test.mjs`). Session memory across restarts is still a later item.

6. **Multi-step PC tasks with confirm.** Chains like open repo → run script → read output, stopping for yes before destructive steps. ~~**Run tests in trusted repo.**~~ “Run the tests” / “run unit tests” asks for yes, then runs `pnpm test` or `npm test` in the chosen Git folder and speaks pass or fail (`src/repo-tasks.mjs`, `src/repo-task-dialogue.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/repo-tasks.test.mjs`). ~~**Read test output after a run.**~~ “Read test output” / “what did the tests say” re-speaks the last confirmed test run with extra failure lines when output was long (`src/repo-tasks.mjs`, `src/repo-task-dialogue.mjs`, `test/repo-tasks.test.mjs`). ~~**Page through long test logs.**~~ “Read more test output” and similar phrases continue chunked reads of the stored stdout and stderr after a confirmed run (`src/repo-tasks.mjs`, `src/repo-task-dialogue.mjs`, `test/repo-tasks.test.mjs`). ~~**Run build / lint / check by voice.**~~ “Run build”, “run lint”, “run typecheck”, and similar phrases on a whitelisted `package.json` script ask for yes, then run `pnpm run` / `npm run` in the trusted repo; output re-use matches test runs (`src/repo-tasks.mjs`, `src/repo-task-dialogue.mjs`, `test/repo-tasks.test.mjs`). ~~**Open a changed file in the editor.**~~ “Open checkout.ts”, “switch to util.mjs”, and “open this file” resolve against the trusted repo’s Git diff and launch the file with the default app so you can scan line numbers in the editor (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). ~~**Build and lint output follow-ups.**~~ “Read build output”, “what did the lint say”, and matching paging phrases replay only the last confirmed run of that script; test-output phrases no longer reuse a build or lint log (`src/repo-tasks.mjs`, `src/repo-task-dialogue.mjs`, `test/repo-tasks.test.mjs`). ~~**Voice-pick trusted Git repo folder.**~~ “Choose git repository”, “pick a git repo”, and similar phrases open the same folder picker as Mochi’s menu, persist the choice, and speak which repo is now active (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). ~~**Open first changed file by voice.**~~ “Open first changed file”, “open my first change”, and similar phrases launch the first path in the current Git diff so explain-this-code can follow without hunting the file in the dock menu (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). ~~**One-shot begin code walkthrough.**~~ “Start explaining my changes”, “walk me through my changes”, and similar phrases open the first changed file when possible, reset walkthrough progress to that file’s first stop, and speak the explanation in one step (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). ~~**Pick repo then explain in one voice step.**~~ “Pick a git repo and explain my changes”, “choose git repository and walk me through my changes”, and similar phrases open the trusted-repo folder picker, adopt the folder, then open the first changed file and speak the first walkthrough stop when the diff has changes (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). ~~**Pick repo then run tests in one voice step.**~~ “Pick a git repo and run the tests”, “choose git repository and run unit tests”, and similar phrases open the trusted-repo folder picker, adopt the folder, then ask once to confirm running the test script (`src/code-question.mjs`, `src/desktop.mjs`, `src/repo-task-dialogue.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`, `test/repo-tasks.test.mjs`). ~~**Sample diff and active-repo by voice.**~~ “Use sample”, “switch to sample repo”, and “which git repo am I using” reset or report the trusted folder vs the bundled checkout sample (`src/repo-tasks.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/repo-tasks.test.mjs`); “open a git repository” also opens the picker; adopt feedback includes changed-file counts (`repositoryPickFeedback`). ~~**Run then read output in one voice step.**~~ “Run tests then read the output”, “run build and read the output”, and similar whitelisted run-then-read phrases ask once for yes, then run and speak the first output page in one turn (`src/repo-tasks.mjs`, `src/repo-task-dialogue.mjs`, `test/repo-tasks.test.mjs`). ~~**Auto-read after any confirmed script run.**~~ Bare “run tests” / “run build” (and other whitelisted scripts) also speak that first output page after yes without a separate read phrase; “read more … output” and explicit read follow-ups continue from the stored offset (`src/repo-task-dialogue.mjs`, `test/repo-tasks.test.mjs`). Still open: arbitrary scripts, destructive commands, and full open-repo → editor → run chains without multiple phrases.

7. **Session memory across restarts.** Persist open confirmations and short conversational context in `userData` with explicit sleep/reset boundaries. ~~Trusted Git repo choice and diff walkthrough position survive app restarts (`src/desktop-session.mjs`, `src/desktop.mjs`, `test/desktop-session.test.mjs`).~~

8. ~~**Open diff viewer by voice.**~~ “Open diff viewer”, “show the diff viewer”, and similar phrases launch the existing viewer window for visual diff navigation without the dock menu (`src/code-question.mjs`, `src/ask.mjs`, `src/main.mjs`, `test/code-question.test.mjs`).

## Next

1. ~~**Page read position survives listening idle.**~~ Listening idle no longer calls `reader.reset()`, so “read more” still works after the fifteen-second timeout when Chrome stays on the same window. Explicit sleep, pause, and blocked paths still clear page progress with the rest of voice context.

2. ~~**Conversation memory is partial.**~~ Idle timeout dismisses the pointer UI without clearing locate context, keeps `heard` and open browser confirmations, and leaves video-dialogue state until its own fifteen-second hold expires. `lastAction` still powers repeats and post-completion tab, video, and seek corrections. Explicit sleep, pause, and blocked paths still fully reset voice context.

3. ~~**Short confirmation window after idle.**~~ Pointer confirmation now matches the fifteen-second listening idle, hides on idle without dropping a pending yes, and refreshes while speech keeps the turn open. Video dialogue holds refresh on the same cadence and stop their expiry timer on idle dismiss without clearing the question.

4. ~~**Open-ended questions fall through to unknown.**~~ Voice now routes "explain this code" and related phrases to the local Git diff walkthrough (spoken explanation, same step cycle as Ctrl+Alt+M). Weather, time, and joke questions get a clear decline. Arbitrary screen questions still need OpenAI or a future local path; README explain-back for editor UI is unchanged.

5. ~~**Speech routing scores are outside CI.**~~

## Next

- ~~**Changed-files overview by voice.**~~ “What files changed?”, “summarize my changes”, and similar phrases speak a local repo-wide list (paths and change counts) from the same Git diff as the walkthrough, without stepping line by line (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`).

- ~~**Page-reader phrases.**~~ “Keep going” and “go on” continue page reading like “read more”, with the same window guardrails (`src/page-reader.mjs`, `test/local-voice.test.mjs`).
- ~~**Open screen questions without OpenAI.**~~ “What does this button do?”, “what will this button do?”, and similar link/control phrasing in natural mode now list visible controls through the page reader (`controls` UIA pass), same as “what can I click here?”. Free-form semantics still need OpenAI or README explain-back; `unclear` transcripts still skip the page-reader path.

## Next

- ~~**Screen questions on uncertain transcripts.**~~ Natural mode now routes low-confidence control questions through the page reader’s `controls` pass (`pageReaderWanted` in `src/page-reader.mjs`, `src/ask.mjs`). Uncertain “read more” and full-page reads still wait for a clearer line.
- ~~**Named control explain-back.**~~ Phrases like “what does the Save button do?” or “what is the Help link?” call a local `control` UIA describe pass and speak the matched accessible name and role (`src/page-reader.mjs`, `native/Desktop.cs`, `test/local-voice.test.mjs`). Generic “this button” questions still list controls; semantics beyond name and role still need OpenAI or README explain-back.

## Next

- ~~**Follow-up after a control list.**~~ After a controls listing, “tell me about …” and ordinals like “the second one” resolve against the last list and call the local `control` describe pass instead of running another full-page controls scan. The list stays on the stack for further follow-ups until a full voice reset.
- ~~**Named control on uncertain short labels.**~~ One-word labels under four characters skip a single-control UIA describe when speech is uncertain, and a failed describe falls back to the on-screen controls list (`src/page-reader.mjs`, `test/local-voice.test.mjs`). Desktop still requires an exact match for short names when a describe is attempted.

## Next

- ~~**On-page control listing phrasing.**~~ “What buttons are on this page?”, “what links are here?”, and “what are the controls on this screen?” list visible controls through the page reader like “what can I click here?” (`src/page-reader.mjs`, `test/local-voice.test.mjs`).
- ~~**Local declines for common chit-chat.**~~ Volume, mouse or cursor location, and “move this file” now get the same spoken decline as weather, time, and jokes in natural mode (`src/code-question.mjs`, `test/code-question.test.mjs`). Also declines volume level questions (`what is the volume`, `how loud is it`), `where is the pointer`, and `raise the volume a little`. Gesture commands, code explain, and page-reader screen questions are unchanged.
- ~~**Page-reader continuations.**~~ “Read the rest” and “read on” continue chunked page reading like “read more” (`src/page-reader.mjs`, `test/local-voice.test.mjs`).

## Next

- ~~**More chit-chat declines.**~~ Weather phrasing (“tell me about the weather”, “how’s the weather”, “what is the weather like”) and simple arithmetic questions (“what is two plus two”) now get the same spoken decline before MiniLM (`src/code-question.mjs`, `test/code-question.test.mjs`). Code explain, page reader, and gesture commands are unchanged.
- ~~**Chit-chat decline gaps after apostrophe normalize.**~~ Stripped contractions (`what's the weather`, `what's the time`), `decrease`/`bring` volume phrasing, and bare `increase volume` now decline like the phrases shipped in #28–#30 (`src/code-question.mjs`, `test/code-question.test.mjs`).
- ~~**Conversational filler declines.**~~ Spinning-page complaints, window or cursor commentary, bedtime chatter, and “I like dancing” style filler now get the spoken decline before MiniLM (`src/code-question.mjs`, `test/code-question.test.mjs`). Idle “never mind”, “nevermind”, and “forget it” say “Okay.” after pointer, browser, and video-dialogue confirmations (`src/ask.mjs`). “Stay where you are” and similar empathy cases stay on MiniLM until a gesture is chosen.

## Next

- ~~**Voice continues the Git diff walkthrough.**~~ Phrases like “next change”, “what else changed”, and “continue explaining” call the same local `explainChange()` step as “explain this code”, matching repeated Ctrl+Alt+M (`src/code-question.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`).
- ~~**Voice walks the diff backward or from the start.**~~ “Previous change” / “last change” and “restart walkthrough” / “start over” step backward or reset progress in the same local `explainChange()` path (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`).
- ~~**Repeat last spoken diff step.**~~ “Say that again”, “repeat what you said”, and similar phrases re-speak the current walkthrough stop without advancing (`src/code-question.mjs`, `src/desktop.mjs`, `src/ask.mjs`, `test/code-question.test.mjs`). Gesture repeats (“do that again”) stay on `lastAction`.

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

### Open-source ASR survey + fastspeech matrix, 2026-12-16

**Leaderboard context (not this bench):** On the [Hugging Face Open ASR Leaderboard](https://huggingface.co/spaces/hf-audio/open-asr-leaderboard), English leaders for clean broadcast speech include **NVIDIA Parakeet TDT 0.6B v3** (~6% avg WER, CC-BY-4.0), **Parakeet TDT-CTC 110M** (fast, smaller), and **distil-whisper / lite-whisper** variants (MIT/Apache, ~0.2–0.8B). Those numbers are LibriSpeech/GigaSpeech-class test sets at realtime factors on GPU-class harnesses — not Mochi’s sixteen espeak command phrases at 1.5×–1.75×.

**Windows-local candidates (license, typical disk, runtime):**

| Family | Size (order of magnitude) | License | Local runtime on Windows CPU |
| --- | ---: | --- | --- |
| Vosk small / 0.22 lgraph | 40–130 MB | Apache-2.0 | Kaldi inside `MisoVoice.exe` today |
| whisper.cpp tiny/base/small/large-v3-turbo q5 | 75–550 MB | MIT | `whisper-cli` / existing `scripts/install-whisper.ps1` |
| Moonshine Tiny/Base ONNX | 30–100 MB (quantized) | MIT | ONNX via sherpa-onnx or `useful-sensors/moonshine` |
| NVIDIA Parakeet (CTC/TDT) int8 | 100–500 MB | CC-BY-4.0 | sherpa-onnx (C#/Python); Nemo native is heavier |
| sherpa-onnx Zipformer streaming en | 100–300 MB | Apache-2.0 | OnlineRecognizer; int8 CPU |
| distil-whisper small/large | 200–800 MB | MIT | Hugging Face / ONNX — **not** in whisper.cpp (not benched here) |
| Kyutai STT (Dec 2025) | varies | Apache-2.0 | Rust streaming stack — **not benched** (no stable Windows CPU path in this spike) |
| Earlybird 29M | ~100 MB | MIT weights | PyTorch; already scored in this file — behind Vosk on routing |

**Measured on `bench/fastspeech/`** (espeak-ng en-US 150 wpm, sox tempo tiers, `routeSpeechResult()`; Vosk open recognizer + 0.60 mean-word `unclear`; whisper.cpp b5907 CPU 4 threads; sherpa-onnx pip + ORT CPU). Machine: 4 vCPU Intel Xeon, ~16 GB RAM, no GPU. Install: `node bench/fastspeech/install-deps.mjs --full`.

| Decoder | MB | License | 1.0× WER | 1.0× rout | 1.25× WER | 1.25× rout | 1.5× WER | 1.5× rout | 1.75× WER | 1.75× rout | 1.0× med ms |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vosk small | 40 | Apache-2.0 | 16.1% | 8/16 | 29.1% | 6/16 | 45.9% | 2/16 | 44.5% | 3/16 | 775 |
| Vosk 0.22 lgraph | 128 | Apache-2.0 | 21.7% | 6/16 | 38.9% | 3/16 | 59.0% | 1/16 | 61.9% | 2/16 | 6419 |
| whisper.cpp tiny.en | 75 | MIT | 24.8% | 10/16 | 21.1% | 11/16 | 26.9% | 9/16 | 34.4% | 7/16 | 326 |
| whisper.cpp base.en | 142 | MIT | 15.9% | 12/16 | 18.9% | 10/16 | 27.9% | 6/16 | 28.6% | 9/16 | 564 |
| whisper.cpp small.en | 466 | MIT | 9.2% | 12/16 | 8.6% | 12/16 | 14.6% | 11/16 | 18.2% | 9/16 | 1893 |
| whisper large-v3-turbo q5 | 548 | MIT | 9.2% | 12/16 | 8.3% | 13/16 | 11.4% | 12/16 | 16.7% | 12/16 | 17952 |
| Parakeet 110M int8 | 99 | CC-BY-4.0 | 24.9% | 7/16 | 25.6% | 6/16 | 35.0% | 5/16 | 37.1% | 4/16 | 83 |
| Parakeet TDT 0.6B v2 int8 | 460 | CC-BY-4.0 | 11.4% | 13/16 | 11.4% | 13/16 | 11.7% | 11/16 | 43.9% | 11/16 | 349 |
| Moonshine Tiny quant | 29 | MIT | 19.2% | 9/16 | 29.7% | 5/16 | 42.3% | 7/16 | 34.1% | 7/16 | 64 |
| Zipformer stream 20M int8 | 122 | Apache-2.0 | 87.3% | 1/16 | 87.3% | 1/16 | 91.8% | 1/16 | 92.8% | 0/16 | 208 |

**Not run in matrix:** distil-whisper (no whisper.cpp build); Kyutai STT (no Windows CPU decoder wired).

**Recommendations**

- **Best under ~100 MB:** **Moonshine Tiny (quantized, ~29 MB)** — fastest median latency and better 1.0× routing than Parakeet 110M, but both beat Vosk small on routing only when you ignore Vosk’s `unclear` gate (whisper/sherpa rows always emit `speech …`).
- **Best overall on CPU with median under ~1 s:** **whisper.cpp tiny.en** (326 ms, 10/16 routed at 1.0×, holds 7/16 at 1.75×) or **Parakeet 0.6B v2 int8** (349 ms, **13/16 at 1.0×–1.25×**, **11/16 at 1.5×–1.75×** with rising WER at 1.75×). **small.en** wins WER but ~1.9 s median. **large-v3-turbo q5** matches **small.en** WER/routing on this bench (e.g. 12/16 at 1.75×, 16.7% WER) but **~18 s median per clip** on this CPU — offline second-pass only.
- **Fine-tuning:** **Yes, still worth it** for the fast tiers. The gap at **1.5×/1.75×** remains large for Vosk and Moonshine; Parakeet 0.6B keeps routing count but **WER spikes at 1.75×** (43.9%), so text is often wrong even when a route matches. Target **Parakeet 0.6B** or **whisper-small** with phrase-aware fine-tuning on espeak/Piper fast speech plus real `private/` clips.
- **Good enough without fine-tuning?** **Parakeet 0.6B int8** is the only decoder tested here that is close on **routing** at 1.5×–1.75× without abandoning sub-second latency; it is not “done” for natural Mochi phrases until WER at 1.75× improves. Keeping **Vosk small live + Parakeet second listen** is the pragmatic stack.

**Windows integration**

- **Vosk:** already in `native/` / `MisoVoice.exe`; larger 0.22 model is a drop-in path + grammar (but 0.22 was slower and worse than small on this bench).
- **whisper.cpp:** `scripts/install-whisper.ps1`, `src/second-listen.mjs` — extend hashes for `ggml-small.en.bin` / turbo if product accepts latency.
- **sherpa-onnx:** official [C# API](https://k2-fsa.github.io/sherpa/onnx/csharp-api/index.html) and CPU NuGet-style builds; ship Parakeet/Moonshine weights beside Vosk under `out/` with sha256 install, spawn recognizer in the voice helper or a second executable like the whisper pass.
- **Moonshine:** same sherpa-onnx path (ORT models in `asr-models` release).

### Fast speech benchmark baseline, 2026-12-16

Sixteen speech-score phrases (`test/long-speech.ps1`), espeak-ng en-US at 150 wpm with the fixture silences, then sox tempo for **1.25×**, **1.5×**, and **1.75×**. **Vosk** is `vosk-model-small-en-us-0.15` with an **open recognizer** and natural-mode `unclear` when mean word confidence is below 0.60 (`bench/fastspeech/decode-vosk.py`). **Whisper** is whisper.cpp **b5907** CPU on Ubuntu, four threads. Routing uses `routeSpeechResult()` with the expectations in `bench/fastspeech/phrases.json`. Machine: 4 vCPU Intel Xeon, no GPU, about 16 GB RAM.

| Decoder | 1.0× WER | 1.0× routed | 1.25× WER | 1.25× routed | 1.5× WER | 1.5× routed | 1.75× WER | 1.75× routed | 1.0× median ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Vosk small | 20.8% | 7 / 16 | 30.2% | 5 / 16 | 42.6% | 3 / 16 | 43.0% | 3 / 16 | 742 |
| Whisper tiny.en | 24.8% | 10 / 16 | 15.7% | 12 / 16 | 27.2% | 10 / 16 | 33.1% | 7 / 16 | 317 |
| Whisper base.en | 15.9% | 12 / 16 | 18.7% | 10 / 16 | 27.9% | 8 / 16 | 35.1% | 8 / 16 | 632 |

Full local run: `node bench/fastspeech/run.mjs` (~109 s for 64 clips × three decoders). CI runs `node bench/fastspeech/run.mjs --ci` (1.0×, Vosk only, ~14 s decode after deps).
