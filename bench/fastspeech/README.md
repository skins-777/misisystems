# Fast speech transcription benchmark

Measures word accuracy and **command routing** on sped-up versions of the speech-score phrase set (`test/long-speech.ps1`, sixteen phrases). Speaker identity and non-speech sounds are ignored.

## What it reports

| Metric | Meaning |
| --- | --- |
| **WER** | Normalized word error rate (lowercase, punctuation stripped). |
| **Routing** | `routeSpeechResult()` from `src/speech-routing.mjs`, same expectations as `test/speech-score.mjs`. |
| **Median latency** | Wall time per utterance decode on this CPU (not real-time factor). |

## Speed tiers

Synthetic audio is built with **espeak-ng** en-US at 150 wpm and the same lead, clause pause, and tail silences as the PowerShell fixture, then time-compressed with **sox** `tempo -s` for **1.25×**, **1.5×**, and **1.75×**. **1.0×** uses the base timing only.

Outputs live under `generated/` (not committed).

## Licensed optional clips

`manifest-licensed.json` lists `url` + `sha256` entries for CC0 (Common Voice) or CC BY 4.0 (LibriSpeech) clips. Audio stays in `.cache/licensed/` after download. Placeholders ship in git; replace URLs before fetching.

## Quick start

```bash
node bench/fastspeech/install-deps.mjs       # CI baseline weights (Vosk small + whisper tiny/base)
node bench/fastspeech/install-deps.mjs --full  # + Vosk 0.22, whisper small/turbo q5, sherpa-onnx matrix
node bench/fastspeech/generate.mjs             # generated/speed-*x/phrase-*.pcm (needs espeak-ng + sox)
node bench/fastspeech/run.mjs                  # all models in models.json → generated/results.json
node bench/fastspeech/run.mjs --ci             # 1.0× only, Vosk small (for CI; checks ci-baseline.json)
node bench/fastspeech/run.mjs --models vosk,whisper-tiny,sherpa-moonshine-tiny
```

Decoder catalog (license, on-disk size, runtime) lives in `models.json`. Sherpa decoders use `decode-sherpa.py` (pip: `sherpa-onnx`, `onnxruntime`).

Windows can use the same scripts; `install-deps.mjs` pulls the pinned whisper-bin-x64 zip. Vosk decode uses Python on Linux/macOS CI; on Windows use Python or compare against `MisoVoice-test.exe natural` manually.

## Private clips

See `private/README.md`. The directory is reserved for local recordings only.

## Models (never commit weights)

| Decoder | Location |
| --- | --- |
| Vosk small / 0.22 lgraph | `.cache/vosk/` — hashes in `install-deps.mjs` |
| whisper.cpp GGML | `.cache/whisper/` — tiny.en, base.en (CI); small.en, large-v3-turbo q5 (`--full`) |
| sherpa-onnx ONNX / ORT | `.cache/sherpa-onnx-*` — Parakeet, Moonshine, Zipformer (`--full`) |