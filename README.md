# Miso Systems · v0.1 preview

Miso is the default everyday companion. Mochi remains available as a code-tutor profile on the same Windows wrapper. Both can click, type, and walk through a Git change locally. Open-ended questions go to a local `llama-server` on `127.0.0.1`. Screen questions can still use your OpenAI API key directly.

## Local Miso and Mochi profiles

Click the label under the companion, or open **Ask Mochi settings**, and pick a profile.

- **Miso** is the default everyday companion. Wake him with **“Hey Miso”**. The default preset is **Pocket TTS on the CPU** plus **MolmoWeb2-4B on the GPU** through local `llama-server`. `Qwen3-VL-4B` is a drop-in fallback if you point `llama-server` at that GGUF instead. Conversation memory stays in the current session unless that profile opts in. Miso’s opt-in does not turn on Mochi’s memory. Saved history is deleted only when you choose **Clear saved conversation**.
- **Mochi** is the code-tutor and explainer profile. Wake him with **“Hey Mochi”**. The default preset is ready for **Qwen3-8B** or another coding model on the same local `llama-server`. Its optional saved memory lives in a separate `mochi` folder.
- An optional Miso preset, **Haru-4B (GPU) + MolmoWeb2-2B (CPU)**, is in `profiles/miso.json` so you can benchmark the other split on an 8 GB RTX 2070. Change the preset or spoken voice in settings. Switching voices also switches the local endpoint: Pocket TTS on port 8000, Qwen3-TTS on port 8100, Haru-4B on port 8090, Kokoro by local CLI, or text only.

Local conversation stays on this PC. After setup, the app talks only to `127.0.0.1` or `localhost` for the brain and voice. If `llama-server` is healthy but still serving the previous model, Miso asks you to restart that server unless this app started the process itself. If the brain or voice engine is not running, Miso shows a plain-English message or keeps the reply on screen.

These are separate from local conversation:

- The PowerShell install scripts may download llama.cpp, optional GGUF weights, or Pocket TTS when you run them. `pnpm test` never downloads model weights.
- **Answer screen questions · OpenAI** is the existing optional hosted mode. It still uses your API key and is not part of the local Miso/Mochi conversation path.

On Windows, after the usual `pnpm install`:

```powershell
./scripts/install-llama.ps1
./scripts/install-llama.ps1 -DownloadModel -Preset pocket-molmo4b
./scripts/install-pocket-tts.ps1
./scripts/start-local-companion.ps1
pnpm start
```

`install-llama.ps1` fetches the pinned CUDA llama.cpp build. Add `-Cpu` for the CPU build. `-DownloadModel` is optional and is the only step that fetches GGUF weights. Then say **“Hey Miso”**, wait for **Listening**, and ask something like “What should I cook tonight?”. Instant commands such as “open chrome” or “scroll down” still use the existing local rules. Press **Esc** or start talking again to stop spoken playback. Live Windows wake, profile switching, interruption, and offline fallback still need a desktop session with a microphone; those checks are not run in CI.

To try the alternate 8 GB split, choose **Haru-4B (GPU) + MolmoWeb2-2B (CPU)** in settings, start `llama-server` with `./scripts/start-llama.ps1 -Preset haru-molmo2b`, and run Haru through a local `speech.cpp` install.

## Ask about an app

Click the label under the companion to open settings directly, or click the body and choose **Ask Mochi settings**. Pick a profile, then a mode under the profile wake word (**“Hey Miso”** or **“Hey Mochi”**). Listening pauses while settings are open. Click **Done** to resume. A cyan circle beside the name means the selected engine is listening locally on the default microphone. In natural mode, the profile name alone also wakes the companion.

- **Natural commands · Desktop control** combines Vosk and MiniLM with Windows controls. The previous Natural and YouTube selections both use this mode. Say **“Mochi”**, pause for **Listening**, then make one request at a time. The idle timeout is 15 seconds after a recognized phrase. Speaking extends the turn up to 30 seconds (220 recognized characters). Speech processing stays local. The language model suggests targets and reactions. Explicit commands can click and type in real apps. Background speech can trigger them. Use **React only** for gestures without desktop control or **Off** to stop listening.
  - “Open Google Chrome”, “Open YouTube”, “Search for PewDiePie”, “Click on the first video”. Chrome opens maximized on the foreground display using its normal profile. For two minutes after a YouTube request, “search for” targets YouTube. Otherwise it uses Google. Searches and navigation can appear in browser history. Mochi counts unique regular watch links in Chrome’s accessibility tree on YouTube, skipping Shorts and playlists. It waits briefly if the list is loading. If Windows keeps focus with the requesting app, Mochi can resolve a video in the YouTube window it just opened. Say “Mochi, play the first video” to wake and select in one phrase. Page layout can affect ordering.
  - “Click the search button” targets a unique accessible name. “Click the search bar” focuses a matching field. “Scroll down” or “scroll up” pages the active window. “Type hello world” inserts recognized text into the focused field without pressing Enter. Avoid dictating secrets. Password fields marked by Windows are rejected. Input can fail in elevated windows or apps with limited accessibility.
  - “You're covering the button” and “Show me a little twirl” trigger gestures. When speech is unclear, Mochi shows what he heard or a reason the action failed. He doesn't keep a transcript log.

- **React only** offers Windows and Vosk. Both work offline without a key. Say **“Hey Mochi”**, pause for **Listening**, then try **“come here”** to glide beside your cursor, **“move out of the way”** to retreat to a corner, or **“look at this”** to follow your pointer with his eyes. Try **“what are you doing”**, **“dance”**, **“hello”**, **“thank you”**, **“spin”** and **“jump”** for gestures. Mochi returns to standby after eight seconds without a command. The helper sends only command names and volume levels to Electron. It does not save audio, capture your screen or contact an API for these reactions.
- **Answer screen questions · OpenAI** requires a saved API key. Say **“Hey Mochi”**, wait for **Listening**, then ask. About 1.5 seconds of quiet ends the question and submits it automatically. Six seconds without sustained sound cancels. Background voices or noise can cause unintended submissions. Press **Esc** while recording to discard.
- **Off** stops standby listening. “Go to sleep” returns to standby and still listens for the wake phrase.

For push-to-talk instead, follow these steps.

1. Launch Miso on Windows and press **Ctrl+Shift+Space**. Save your OpenAI API key in the setup window. Click Mochi and choose **Ask Mochi settings** to replace or remove it from Windows Credential Manager.
2. Focus your app and hover over a control. Hold **Ctrl+Shift+Space**, wait for **Listening**, then ask “What will this button do?” or name a visible control. Release to submit. Press **Esc** while holding to discard. Recording cancels after 25 seconds.
3. Keep the window still. Mochi glides to the estimated location and shows a click-through explanation. A broad question or low-confidence answer appears near the dock without an arrow. Press **Esc** to dismiss or wait 18 seconds.

Hide sensitive information first. When a question ends, Miso grabs the visible rectangle of the foreground window on the cursor’s monitor, including anything overlapping it. Question audio goes to OpenAI for transcription. The question, relative cursor position and JPEG go to OpenAI for vision with response storage disabled. API charges and provider data policies apply. Miso does not save recordings, transcripts or images to disk. Esc cannot retract data already sent. Screen questions do not trigger clicks or repository lookup. Scrolling or changing tabs can invalidate the answer.

## Meet Mochi

Double-click **Launch Miso.cmd** in this folder. In a terminal with the dependencies installed, `pnpm start` does the same thing.

Mochi appears in the center of the display containing your pointer and has a Windows taskbar entry. Double-click **Launch Miso.cmd** again to bring him back there. This ends an active voice request or walkthrough. Three.js renders a floating ghost in real time. The eyes lead each glance. Ripples travel through the solid body, with a slower response near the base. Hover for a greeting, sweep the pointer out and back in within 1.2 seconds for a twirl, or drag and release to see the body spring back. Reduced motion disables these gestures.

1. Drag Mochi to move it. Click for **Choose Git repository** or **Show sample file**. This selection lasts for the current session.
2. Open a saved, changed file in your editor. Keep absolute line numbers visible. Hover over the number column and press **Ctrl+Alt+M**. Miso reads the latest diff and checks the foreground title for a unique matching filename. It starts at the first changed line in that file.
3. Press again to dismiss, then repeat to advance. If the line is offscreen, scroll it into view and retry. The scan only runs on demand. Click Mochi to restart the walkthrough or quit.

The idle companion accepts mouse input inside its small window. The pointer and explanation pass clicks through. The shortcut stays registered while Mochi is on the desktop. Close other Miso instances before running desktop checks.

## Try the sample viewer

Click Mochi and choose **Open diff viewer**. This optional viewer has its own repository selection. Closing it returns to the desktop companion. Run `pnpm exec electron . --viewer` to launch the viewer alone.

1. Mochi lands on line 5 in `src/checkout.ts`. Read the card, then use **Next change** or the arrow keys to visit lines 9 and 11.
2. Click a green row to jump to it. Scroll or select text through the card. Use **Hide Mochi** or **Esc** to clear it.
3. Choose **Open repo** to load a trusted local Git repository. Use the filename menu to switch files and **Ctrl+R** to refresh. Choose **Try sample** to return.

The sample compares [before/checkout.ts](sample/before/checkout.ts) and [src/checkout.ts](sample/src/checkout.ts) with Git on every load. The three explanations are written for that change. For other repositories, Mochi reports added or replaced text. This build does not infer intent, identify an agent or send code to a model.

## Point from the optional viewer

1. Select a change in Miso. Open the same saved file in a normal editor view with absolute line numbers. The sample file is [sample/src/checkout.ts](sample/src/checkout.ts).
2. Choose **Point in editor** in Miso. Switch to your editor and keep the target and a few neighboring lines visible.
3. Hover over the number column and press **Ctrl+Alt+M** within 90 seconds. The editor title must contain the filename. Keep the editor still during the scan.
4. Press the shortcut again to dismiss, or return to Miso. The pointer also disappears after 18 seconds. To point again after scrolling or changing files, repeat from step 2.

The shortcut requests one narrow strip around the mouse, clipped to the active window and display. Windows OCR reads it in memory. No image is saved or uploaded. The helper returns numbers and coordinates. A missing line can be interpolated between visible labels when other rows confirm their spacing. Ambiguous matches produce a hint.

This is a single snapshot. It does not follow scrolling in another application. Similar filenames, split views, folded code, relative line numbers and customized title bars can interfere. The title check only verifies the basename. The built-in viewer tracks its own rows directly.

## What the diff includes

- `simple-git` compares the working tree to HEAD, including staged and unstaged changes. Before the first commit, the comparison uses the empty Git tree.
- `parse-diff` supplies new-side line numbers. Nonblank additions and replacements become stops. Untracked files, deletion-only changes and binary patches have no stops. The preview limits diff text to two million characters.
- Every stop has `file`, `line`, `explanation` and `confidence`. The fixed confidence of 1 describes a deterministic diff entry, not screen-position accuracy.
- The overlay is a transparent, non-focusable Electron window. It passes mouse input through to the window beneath it. It never moves the system cursor or edits the repository.

## Fresh checkout

Use 64-bit Windows 10 or 11, Git on PATH, Node.js 24 and pnpm 11. The editor shortcut uses Windows OCR with an installed recognition language. On first use it compiles [Gutter.cs](native/Gutter.cs) with the Windows .NET Framework compiler into `out/`.

```sh
pnpm install --frozen-lockfile
pnpm exec install-electron
pnpm start
```

## Checks

For natural speech, install Vosk as below and run `./scripts/install-minilm.ps1`. It downloads a pinned [MiniLM ONNX model](https://huggingface.co/Xenova/all-MiniLM-L6-v2) and vocabulary into `out/minilm` and verifies SHA-256 hashes. No model server is required. Intent examples are in [intent.mjs](src/intent.mjs).

- `./test/natural-speech.ps1` checks synthetic English phrases. Set the environment variable `MISO_FIXTURE_TIMING` to `1` to print audio tail durations in milliseconds. These measure buffered audio after the last sample over the volume threshold, excluding processing and network time.
- `node scripts/train-video.mjs` fits the video-selection classifier on 224 labeled examples over frozen MiniLM embeddings. The generated weights are in `src/video-head.json`. The recognizer extracts the rank independently and rejects ambiguous selections. `./test/video-speech.ps1` exercises five synthetic voices where installed.
- `./test/chrome-check.ps1` opens a muted Chrome test profile, checks maximization and verifies that the first video opens at the expected watch URL. `pnpm exec electron test/desktop-smoke.mjs` verifies typing and named clicks in a disposable form. `./test/command-speech.ps1` compares synthetic command transcripts.

On a fresh checkout, run `./scripts/install-vosk.ps1` in PowerShell 7 before selecting Vosk. This installs the Windows x64 libraries from the Vosk 0.3.45 wheel and the [small US English model](https://alphacephei.com/vosk/models) in the ignored `out/vosk` folder. The installer checks both SHA-256 hashes. Windows speech works without this download.

- Run `./test/compare-speech.ps1` in PowerShell 7 for a repeatable offline comparison. The script produces synthetic 16 kHz PCM fixtures in `out` using installed English voices. Each phrase is scored independently, including two unrelated phrases that should be ignored. This does not measure room noise, real wake-up reliability or latency. The synthetic voices are confined to the test script.
- Both local grammars use [Commands.cs](native/Commands.cs). Add aliases there and map each new action to a permitted reaction in the main process. The app does not train on microphone input.
- `pnpm exec electron test/movement.mjs --commands` renders a command animation preview to `out/mochi-commands.webp`.

- `pnpm motion` renders ten seconds at 60 fps to `out/mochi-motion.webp` using simulated gestures and checks each frame for clipping.
- `pnpm portrait` renders transparent 1,024 and 8,192 pixel square stills in `out`. Desktop rendering scales with the display.

### Mochi's model

[The concept sheet](designs/Mochi-Moca-Coco.png) supplies the opal surface colors. Keep this local texture alongside the source. [The mesh](src/ui/droplet.mjs) follows the outline of the leftmost character, with a rounded back and tapered curl sculpted from that single view. [The shader](src/ui/opal.mjs) draws the eyes, moving four-point reflections and cheek lights directly on the deforming surface. [The motion controller](src/ui/motion.mjs) gives the eyes, body and tail separate response times. The turn and drag preview uses the same geometry and materials as the desktop window.

### Desktop tests

- `pnpm test` covers Git, motion, coordinate mapping, cancellation, API errors and an isolated temporary Windows credential.
- `pnpm exec electron . --check-ask` uses synthetic audio, a test window and mocked OpenAI responses to check the overlay without API usage. It simulates shortcut release.
- `pnpm exec electron . --check-dock` checks the desktop character, file matching, pointing and return from the viewer. It writes a still of the rendered character to `out/mochi.png`.
- `pnpm run smoke` opens the real overlay. Keep its test windows in front until the run ends. It checks the three sample positions, an OS hit test through the card, shortcut registration and dismissal, and 20 controlled changed files in a separate editor-like window. The shortcut handler is invoked with a test coordinate so your mouse stays put. A hit must land within four logical pixels of the expected row center. The minimum is 18 of 20.
- The smoke run writes a preview of the two sample app surfaces to `out/preview.png`. The test windows use synthetic files in disposable temporary repositories. The result only measures these controlled windows. VS Code and Cursor still need a separate hands-on pass.

Ollama, agent logs, explain-back, quiz and extra sounds remain future work. Local `llama-server` conversation and pluggable speech are described above.

### Clarifying a video choice

In Natural mode, with Chrome showing YouTube search results, say “Hey Mochi”, then “play that one”. Answer the on-screen question with “the third one” or “cancel”. For a personal shortcut, say “play my usual” and answer “third and remember that”. This remembers the result position for that phrase until you quit or say “forget video shortcuts”. It does not identify a particular video. The helper checks the active document URL locally and compares a temporary fingerprint before acting. No screenshots, training files or audio recordings are saved by this flow.

### Moving and confirming a click

In Natural mode, wake Mochi, wait for Listening, then say “move top left”, “top right corner”, “go to the bottom”, or “move to the center”. Directions use the monitor with your mouse.

Keep the account picker in front. Try “click Gio”, “click G I O”, or “click the first account”. Mochi looks for a visible, actionable Windows accessibility label. Account order runs top to bottom, then left to right, among controls with an account, profile or email label. An exact Joe takes precedence over a Gio fallback. If Mochi finds a match, the companion becomes a click-through opal pointer. After “This one?” say “yes” within ten seconds, or “no” to cancel. Moving or renaming the target, or changing windows, can invalidate the selection. Named clicks use this preview, while existing video, typing and scrolling commands work separately.

### Screen descriptions and teaching

In Natural mode, wake Mochi and wait for Listening. Keep the app you are describing in front.

- Say “spell name”, wait for “Say letters together”, then say “G I O” in one utterance. Vosk uses a local letter-only vocabulary for the next utterance. Say “cancel” to leave it. A recognized spelling starts a preview.
- Try “click on my account in the middle of the screen”. If several accounts match, answer “the one in the middle” or “top right”. Position is relative to the active window. Accounts need accessible account, profile, avatar or email labels.
- Try “click the black circle”. When resolving a dark circle, the helper checks a temporary image of the foreground window locally for dark, roughly circular components inside actionable Windows controls. It checks again on confirmation. It does not save the image. Dark backgrounds, occlusion, small icons and custom-drawn controls can prevent a match.
- For a correction, try “click my badge”, then “I meant my account”. With the correct preview visible, “yes” clicks once. “Yes and learn that” clicks and, only on success, updates local classifier weights for the original phrasing. The supported teaching categories are account, black circle and the Chrome new tab button. Related phrases can now get a preview even if an exact label is missing. Each click still needs confirmation. Training does not store a transcript, an image or a user dataset. Updates last until the local model worker exits, such as when quitting Miso or turning off Natural mode.

The five-way classifier is trained on 1,120 synthetic examples with frozen MiniLM features. Rebuild the baseline with node scripts/train-target.mjs. The online update changes the classification layer, leaving speech recognition and the MiniLM encoder unchanged.

### Chrome, speech and demonstrations

With Chrome in front, say “Hey Mochi” and wait for Listening. Speak one request at a time. Local captions show an interim transcript on the desktop. Other people can see the captions. Background speech can trigger actions. Do not speak secrets. The helper combines Vosk segments and normally waits for about 1.45 seconds of quiet, or 2.1 seconds after an unfinished phrase. A second local decoder checks some likely tab mishearings. It uses only an in-memory buffer during an active utterance. Suggestions from that decoder need a clear “yes” in the original window.

- “Open a new tab” uses the active Chrome window. “Click the plus sign at the top” previews Chrome’s New tab button before clicking. “Next tab”, “switch to the third tab” and “go to the previous tab” use Chrome’s accessible tab strip.
- “Skip to two minutes and thirty seconds”, “jump to one twenty three”, “rewind ten seconds” and “skip ahead by a minute” use a compatible player timeline. If asked for a time, say “one minute twenty seconds”. YouTube seeking uses the verified on-screen timeline and checks the reported playback time. It leaves the address bar alone. Keep the player visible and Chrome in front. Hidden controls, multiple players, an ad or a live stream may prevent seeking.
- To demonstrate a new-tab request, say “watch me when I say open a clean slate” in Chrome. Wait for “Watching tabs”, open one tab in that same window, and answer “yes” to teach it. You can also say “watch me” immediately after a missed phrase. For up to ten seconds, Mochi checks tab count and selected index. No idle screen monitoring, event recording or screenshots are involved. A tab opened by another source can also be detected. Say “no” to reject. An accepted example adjusts the session classifier. Future matches suggest the plus button for confirmation. Closing Miso clears those updates.

Run test/long-speech.ps1 with PowerShell 7 followed by node test/speech-score.mjs for synthetic speech checks, including added noise and reduced volume. The routing score counts expected actions, clarification candidates and ignored commands, not exact transcription accuracy. Use test/chrome-player.ps1 for a separate muted local Chrome profile. Keep the fixture in front. The optional test/chrome-check.ps1 opens YouTube in a separate profile and checks the first regular search result. Set MISO_SEEK_TEST to 1 for its timestamp check.

When Mochi asks which account, answer with the name, the position, or both. “In the middle where it says Gio” and “the one that says Gio in the middle” describe the same target. A follow-up like “no, the one on the right” keeps the name and changes the position. If Vosk transcribes Gio as Geo or Joe, Mochi also considers Gio. Matching account labels take priority over incidental matches. Check the pointer and say “yes” to click or “cancel” to drop the request. This context is limited to the foreground window and active conversation.

### Playing a video by title

With YouTube in front in Chrome, wake Mochi, wait for Listening, and say “can you click the video” followed by its title. “Open the video called …” and “play the clip titled …” also work. A title like “I spent five years building the game I actually wanted to play” is matched against accessible regular watch links. Mochi compares ordered words, handles common spoken numbers and tolerates small differences. A number inside the title is separate from “play the fifth video”.

If one title stands out, Mochi points to the link. Say “yes” to open it. If several match, give more title words. If no title matches, he can offer a YouTube search. “Yes” to that prompt sends the query to YouTube, then Mochi previews a match for a separate confirmation. Searches can appear in browser history. Say “cancel” to stop. YouTube must expose the links through accessibility. Shorts, unloaded recommendations, ads and channels do not use the regular watch-link matching path.

The MISO_TITLE_TEST option on test/chrome-check.ps1 tests title selection in a separate muted Chrome profile. MISO_TITLE_FIXTURES on test/video-speech.ps1 exercises synthetic title and rank speech.

### Named tabs and offline practice

In Natural mode say “Hey Mochi”, wait for Listening, then try “can we open a YouTube tab?” or “get a fresh tab for Google”. With Chrome in front, Mochi checks for a new tab and a focused, empty address bar before entering a fixed address. In other apps he can launch Chrome. A less certain request gets a yes/no question. Changing foreground windows cancels the confirmation.

With MiniLM installed, `pnpm practice` compares the tab suggestion model with the general target model. It also runs simulated Chrome actions in memory, checking the destination, the active tab, return to the original tab, cancellation and changed windows. It never opens Chrome or uses the microphone. The 3,600 direct requests are template combinations, so they measure coverage of the supported grammar. The separate 32 phrases test less familiar wording. They are a regression set once used to guide changes.

`pnpm practice --train` fits a small binary classifier on labeled synthetic examples, evaluates it, and saves the weights to `src/navigation-head.json` only if the checks pass. The classifier can propose a confirmation. It cannot choose a URL. MiniLM and Vosk weights stay fixed. Restart Mochi to load updated weights.

To repeat the audio and desktop checks in a disposable Windows desktop with the project dependencies, Vosk, MiniLM, English test voices and Chrome installed, run these commands in PowerShell 7. The last command opens a real YouTube page in a separate Chrome profile and needs focus. It does not run inside a VM automatically.

```powershell
pnpm practice
$env:MISO_SITE_FIXTURES='1'
./test/video-speech.ps1
$env:MISO_SITE_TEST='1'
./test/chrome-player.ps1
```

### Reading and learning website controls

In Natural mode, wake Mochi and wait for Listening. Try “read this page”, “read more”, or “what can I click?” in Chrome. The bubble displays short excerpts of the visible accessibility text, up to roughly 2,400 characters per page scan. Reading stops if the text changes. The page is display data only. There is no voice output or background collection of browsing history. Canvas content, icons without accessible names, and controls outside the visible view may be unavailable.

Try “hit the pricing button” or “press where it says sign in”. A proposed control is highlighted for confirmation. If the name is wrong, say “I meant Help Center” and verify the new point. “Yes and learn that” associates the original spoken request with that corrected label after a successful click. This association stays in memory for the current session, keyed by the window handle. It can apply across tabs in that window. Mochi still previews each match and rechecks the target on confirmation.

### Local speech and training

Vosk listens for the wake phrase and decodes commands. Run `./scripts/install-whisper.ps1` in PowerShell 7 to install an optional English whisper.cpp CPU model. For faster second listens on fast speech, run `./scripts/install-parakeet.ps1`, then set `MISO_PARAKEET_SECOND=1` before starting (requires Python 3 with sherpa-onnx; whisper stays the default without that flag). Restart Mochi. Difficult commands after wake can get a second transcription locally. Recovered times and destinations require confirmation. The second pass costs extra time and never authorizes a click on its own. Set `MISO_WHISPER=0` before starting to disable it. Live command audio travels in memory and is not written as a recording.

- `pnpm run train:local` regenerates seek, website and tab classifier weights from the examples in `scripts/train-seek.mjs`, `scripts/train-web.mjs` and `scripts/practice-navigation.mjs`. It runs the playback evaluation and project tests. Close Mochi first if the native helper needs rebuilding. Inspect the results before restarting. This updates small classifiers on top of frozen MiniLM embeddings. To improve coverage, add varied labeled successes and failures and keep new evaluation phrases separate.
- `pnpm run check:speech` uses two installed English test voices and the local Vosk and Whisper executables. Set `MISO_NEW_SPEECH=1` for the second set. The output in `out/speeds` or `out/speeds-extra` contains synthetic fixtures and transcripts. Scores measure the proposed action, including cases requiring confirmation, without a live microphone or browser.
- `./test/website.ps1` exercises the Windows helper on three local fixture pages in an isolated Chrome profile. Run this in a foreground desktop session. It opens no external site.
