# Lessons from review

Short examples for Mochi. Link each lesson to the PR and a check that would catch the mistake. Changes to the rules in [IMPROVE.md](IMPROVE.md) need Gio's approval.

## [#57](https://github.com/skins-777/misisystems/pull/57) · Local profiles and speech

- Switch Miso → Mochi → Miso in one running session. Check the model actually serving requests and the voice endpoint, along with the labels.
- Test memory with synthetic text. Check opt-in, profile isolation and reopening after a reset, including a reply that finishes late.
- Interrupt an answer mid-request and simulate a slow one. A cancelled turn must stay silent and a valid pending reply must survive the idle timeout.
- [Follow-up review](https://github.com/skins-777/misisystems/pull/57#pullrequestreview-6422388336) — Opt Miso in, change only the voice, switch to Mochi and back, then reopen. Verify Miso kept its history and Mochi did not inherit permission to save.
- Test the model ID returned for the actual bundled GGUF filename. A mock that always echoes the friendly display name can hide a false mismatch.
- Test profile-specific actions during a delayed switch as well as after it finishes. Clear and Remember must carry the confirmed profile ID, stay disabled until that snapshot is shown, and leave the other profile’s history and consent untouched.
- Hold the Windows recognizer through a slow reply that crosses 15 seconds. Interruption should still work while the answer plays, the normal deadline should return when speech finishes, and sleep or a crash bound must end listening.
- Clear saved conversation while a history write is still pending. Reopening must not restore the deleted turns.
- Speech onset must keep the native 32 second turn deadline. Stopping playback for a new utterance should not shrink that window back to 15 seconds.
- Launch from a shortcut whose working directory is not the app folder. The llama binary and selected GGUF must still resolve under the same app directory.
- Startup tests must use a disposable install fixture. Never create, truncate, or delete files under the real checkout’s `out/llama`.
- Switch profiles while a health check is still pending. The outgoing model must not start after the new profile is confirmed.
- After Miso → Mochi → Miso, the idle label, standby tooltip, and settings hint must show the wake phrase the listener actually accepts.
- Delay a Git summary, then interrupt or sleep before it resolves. The late reply must stay silent and must not cancel newer speech.
- Press Escape while a reply is playing. Both the session idle timer and the Windows recognizer must return to the normal listening window, while speech onset still keeps the 32 second deadline.
- [Follow-up review on #61](https://github.com/skins-777/misisystems/pull/61) — Exercise the Escape callback the app actually registers. A missing `fallback()` or native release in production must fail the test.
- Test shutdown while startup is still pending, as well as after the process starts. A late offline health check must not launch llama-server after quit.
- Test installer reruns with the prior installation present, especially when a later run adds optional components.
- Verify the actual installed bytes and mock requests, and keep installer tests independent of real model files.
- Pass `-3` only to the Windows `py` launcher. A PATH with `python` and no `py` or `uv` must still install Pocket TTS.
- A PATH-isolated fixture must supply every external program it uses. Test the installer's handling of native failure as well as its arguments.
