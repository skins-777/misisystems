# Local-only fast speech clips

This folder is **gitignored**. Put PCM or WAV files here for bench runs that should never leave your machine—for example the owner's own fast recordings.

- Do **not** add Twitch, streamer, or other third-party voice clips without a license you can document in `manifest-licensed.json`.
- Reference transcripts go in a sibling `manifest-local.json` (also ignored) or pass paths via `bench/fastspeech/run.mjs --extra-manifest path`.

Expected format: 16 kHz mono signed 16-bit PCM (`.pcm`), same as `test/long-speech.ps1`.