# Rebuild Tracker

A phone-friendly workout log for a 12-week lifting, running, golf-mobility and calisthenics program. It runs as a web app (PWA) hosted on GitHub Pages, works offline, and syncs your logs to a separate private repo.

## Two repos

| Repo | Visibility | Holds |
|---|---|---|
| `workoutTracker` (this one) | public | The app (`docs/`), the plan (`docs/program.json`), the program write-up. Pages publishes only `docs/`. |
| `workoutTracker-data` | private | Your logs (`data/logs/*.json`, one per session) and `data/targets.json` (next target weights and recent notes, written at each sync). |

Pages needs a public repo on a free GitHub plan, so personal data lives in the private repo instead.

## Layout (this repo)

| Path | What it is |
|---|---|
| `docs/` | The app. |
| `docs/program.json` | The full 12-week plan. Edit this to change the plan and bump `version`. |
| `12-week-program.md` | The human-readable program. |
| `tools/build-program.mjs` | Script that generated `program.json` (`node tools/build-program.mjs docs/program.json`). |

## How adjusting works

1. **Automatic, in the app.** After you log reps, the next time that lift shows up it suggests a weight from what you actually did:
   - Hit the top of the rep range on every set: add weight.
   - In range but not at the top: hold the weight and add reps.
   - Missed the bottom of the range: hold, and after two misses in a row drop about 7.5%.
   - Notes like "too easy" nudge the weight up. Notes like "pain", "tweak" or "felt off" hold the weight and flag it.
   - Deload weeks keep last week's weight with one fewer set.
2. **Plan changes, by Claude.** Open a Claude Code session, ask it to read the private data repo's `data/logs/` and `data/targets.json`, and it edits `docs/program.json` here (swap exercises, change sets, shift weeks) and pushes.

## Sync

Tap **Sync** in the app. It pulls any logs from the data repo, pushes your new logs, writes `data/targets.json`, and checks for a newer plan. It needs a fine-grained GitHub token for the private data repo only (Contents: Read and write), entered in Settings. The token is stored only in that phone's browser storage.

## Pages

Settings > Pages > Build and deployment: Deploy from a branch, `main`, folder `/docs`.
