# Zach Lifting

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

## Tests and the main branch

`main` is protected: changes go in on a branch, open a pull request, and the **Tests** check has to pass before merging. Merging to `main` deploys to GitHub Pages, so nothing untested reaches the phone.

```
npm ci
npx playwright install chromium   # once; locally an installed Chrome is used automatically
npm test                          # unit tests, then browser tests
npm run test:unit                 # plan data, generator, plan validator (fast)
npm run test:e2e                  # the real app in a browser with GitHub mocked
npm run serve                     # preview docs/ at http://127.0.0.1:4173
```

- `tests/unit/` checks `docs/program.json` (12 weeks, at most 2 supersets a day, safe exercise list, stretch suggestions, and that it matches what `tools/build-program.mjs` generates) and every rule in `tools/validate-plan.mjs`.
- `tests/e2e/` drives the app in a phone-sized browser: navigation, logging, weight suggestions, plan updates, settings and looks, sync, the Update button, and offline use. GitHub is faked, so no token or network is needed.
- Add a test with every new feature or bug fix. If you change the plan, regenerate `docs/program.json` and bump `PROGRAM_VERSION`; the generator test fails otherwise.

