# Improvement loop

Miso, the everyday companion, is the priority. The same Windows app also supports the Mochi code-tutor profile. The builder called Mochi (Grok Bot) is a separate role.

Mochi reads [lessons](LESSONS.md), builds on a branch and fixes review findings. Cloud Astra reviews the goal, diff and checks on each revision, explains blockers and records short lessons. Local Astra reads GitHub to report status to Gio. Gio approves repository rule changes in advance.

## Rules

- One focused change per pull request. Never apply the `loop` label or enable auto-merge.
- The pull request description states what improved and includes the gate's before and after numbers.
- Speed changes get a one-line timing note.
- Visible UI changes get a screenshot or a short clip as a verification artifact where possible.
- Every bug fix starts with a new regression test or a new holdout case, so the correction becomes a permanent check. Add the failing check first, then make it pass.
- Never edit holdout files to make scores pass. `test/seek-holdout.mjs` and the held-out phrases in `scripts/practice-navigation.mjs` stay independent of the training examples.
- Never touch secrets or API keys. The OpenAI key lives in Windows Credential Manager. Do not print it, copy it, or commit `.env`.
- No new network calls or data collection without Gio's approval. Do not add telemetry, remote logging, or a new hosted model.
- Prefer small local models and deterministic rules. MiniLM heads in `src/*-head.json`, regex parsers, and the existing local speech helpers come before any new service.
- Keep `BACKLOG.md` ordered by impact. When a change starts, say which item it addresses. Add newly found work to the list instead of widening the pull request.
- **Speech decoder changes:** A live-model swap or a new second listen must beat held-out routing and WER on `bench/fastspeech/` fast tiers (1.25×–1.75×) on Gio's machine without regressing 1.0×. CI enforces the committed floor in `bench/fastspeech/ci-baseline.json` via `node bench/fastspeech/run.mjs --ci` (Vosk small, open recognizer). The gate runs that benchmark once on the pull request head and compares it to the committed reference in `bench/fastspeech/ci-gate-snapshot.json` on `origin/main` (not a second live decode on main, which flakes). Lowering `minRouted`, raising `maxMeanWer`, or refreshing the snapshot belongs only in a pull request that ships the new decoder and shows the full matrix in the description.

## How a change lands

1. Branch from the current main. Read `BACKLOG.md` and pick the top item you can verify.
2. Add the regression test or holdout case and confirm it fails for the reason you think.
3. Make the smallest code change that fixes that check. Match the surrounding style.
4. Open an unlabeled pull request describing the goal, evidence and what you could not test.
5. CI runs `pnpm test`, the seek holdout (`node scripts/evaluate-seek.mjs`), navigation practice (`node scripts/practice-navigation.mjs`), speech routing fixtures (`node scripts/evaluate-speech-routing.mjs`), and the fastspeech CI slice (`node bench/fastspeech/run.mjs --ci`, Vosk small at 1.0× on espeak fixtures) on the pull request. The gate (`pnpm gate`) runs those same checks on `origin/main` and on the pull request head.
6. The gate comments a markdown table on the pull request. It fails if the head tests fail, if fewer tests pass, if more tests are skipped, or if a score gets worse: fewer seek `correct`, more `wrongActions`, more `wrongQuestions`, fewer `direct` parses, a smaller holdout `total`, fewer navigation `hits`, more `falsePrompts`, fewer speech routing `correct` / `total`, or a fastspeech regression (fewer `routed`, more `wrongRoute`, higher mean WER, or a smaller phrase `count` at 1.0×).
7. **Gauntlet:** resolve each blocker, push the fix and repeat checks and review on the new commit. Astra decides readiness after checking the goal, safety constraints, relevant desktop evidence and green `headless`, `windows` and `gate` jobs. Only merge manually on the reviewed revision. Mochi never merges.

## Hillclimb for measured improvements

Pick one objective and a finite trial budget before starting. Keep fixtures, environment, dependencies and baseline fixed. In the PR body put a line such as `Hillclimb: seek.correct`. The existing gate comment will compare that metric with main on the next CI run. Ordinary feature work needs no objective.

- Maximize `seek.correct`, `seek.direct`, `navigation.hits`, `speechRouting.correct` or `fastspeech.routed`.
- Minimize `seek.wrongActions`, `seek.wrongQuestions`, `navigation.falsePrompts`, `fastspeech.wrongRoute` or `fastspeech.meanWer`.

For multiple attempts, fetch main once. On each clean candidate commit run `pnpm gauntlet` (same as `pnpm gate`, with CI dependencies installed). Use the JSON paths printed under ignored `out/gauntlet/` in trial order:

```sh
pnpm hillclimb seek.correct path/to/first.json path/to/second.json
```

Keep a candidate only when the objective strictly improves without regressions against the best so far. Ties keep the incumbent. Stop at the budget, include the decisions in the PR, and recheck the winner against current main. A reference snapshot for speech is a floor, so verify apparent improvements on the full matrix before claiming a decoder gain. The score cannot authorize a merge.

`scripts/train-seek.mjs` and `scripts/train-web.mjs` rewrite `src/seek-head.json` and `src/web-head.json`. The gate measures main's committed heads first and does not train. Do not "refresh" a head in the gate or in CI to make a score pass. Training belongs in an explicit change that commits the new head and shows the gate table.

Speech model or decoder changes (Vosk weights, grammar scope, whisper second-listen model, sherpa sidecars) must beat the CI fastspeech row on routing and mean WER at 1.0× without shrinking the fixture count. Faster tiers belong in `bench/fastspeech/run.mjs` locally and in the backlog matrix before landing a live swap. A fastspeech regression blocks merge even when routing fixtures still pass.

## What CI does not run

These need a desktop session, a microphone, a live browser, or installed Windows voices. They stay local on Gio's machine:

- `test/site-score.mjs` and `test/video-speech.ps1`
- `test/speech-score.mjs` and `test/long-speech.ps1`
- `test/natural-speech.ps1`, `test/compare-speech.ps1`, `test/command-speech.ps1`, `test/wake.ps1`
- `test/chrome-player.ps1`, `test/chrome-check.ps1`, `test/website.ps1`
- `pnpm portrait`, `pnpm motion`, `pnpm smoke`, `electron test/desktop-smoke.mjs`, `--check-ask`, `--check-dock`
- `pnpm check:speech`

The Windows CI job runs `pnpm test`, including the credential round trip, which compiles the helper and uses Credential Manager without a desktop session. Ubuntu runs the same suite; that one test skips itself off Windows. Node 24 is required (`fs.mkdtempDisposable` in the diff test).
