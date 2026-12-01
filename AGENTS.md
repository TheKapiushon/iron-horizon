# AGENTS.md — Iron Horizon

This file is read automatically by coding agents. Everything here is binding for any task in this repository.

## Project summary

Iron Horizon is a War Thunder-style, single-vehicle, third-person 3D combat simulator built with vanilla ES modules and Three.js (no gameplay framework), bundled by Vite. The player picks one of five vehicle classes (fighter/bomber, tank, warship, S-400 SAM, Patriot SAM), chooses a faction, one of seven maps, weather and time of day, configures a data-driven loadout, spawns from a tactical spawn selector, and fights an AI opposition that uses utility scoring, six personalities and seeded match plans. Simulation is a deterministic fixed 60 Hz step; every vehicle, weapon, sensor, model dimension and map is defined in `data/*.json`, so balance and geometry work is data work first and code work second. Rendering (`src/render/`) is decoupled from simulation (`src/core/`, `src/ai/`), the HUD/menu layer lives in `src/ui/`, and PeerJS WebRTC gives host-authoritative 20 Hz multiplayer. The project carries a long stage history (documented in `PROGRESS.md`), and the per-area stage records now live in `stages/`.

## Where the project's memory lives

- `PROGRESS.md` (project root) — the long-form historical audit: every stage ever completed, its root causes, fixes, test counts, screenshots and known bugs. Read the stage-status table first; the detail sections below it are chronological history.
- `stages/INDEX.md` — one-row-per-stage index with scope, current verified status and a link to the stage file.
- `stages/*.md` — one file per stage/area: what the area contains in the code today (files, systems, data schemas), known issues specific to that area, and a running log for future entries.
- `Start.bat` / `scripts/launcher_prep.js` — the only supported way to run the game; also `start.bat test` for the headless suites.

## Standing rules

These apply to every task from now on.

**(a) Read before you act, and verify against the real code.**
Before any task: read this file, `PROGRESS.md` (at minimum its stage table and the sections for the area you are touching) and the relevant `stages/` file. Treat those documents as claims, not facts — open the actual source and data files and confirm. If a document and the code disagree, the code wins, and part of the task becomes correcting the document.

**(b) Reproduce before fixing; state the root cause.**
Do not patch symptoms. Reproduce the bug first (headless script, a probe in the real browser, or instrumented logs), then write down the root cause — the specific line, the wrong sign, the missing guard, the stale field — before changing anything. If you cannot reproduce it, say so instead of guessing.

**(c) Every fix gets a test that fails before and passes after.**
Pure-logic/state work: a Node script under `scripts/` in the project's existing style (plain `node scripts/test_x.js`, asserts, non-zero exit on failure). Runtime/interaction work: the browser check from rule (d) is the test, and it must actually exercise the broken path. A fix with no failing-before evidence is not finished.

**(d) Runtime interaction is verified in a real browser with real input.**
Anything involving controls, camera, Tab tactical map, FLIR/targeting pod, radar/RWR, HUD layout, menus, pause/defeat screens or any other in-game interaction must be checked in a real Chromium instance using real key and mouse events — not only simulated DOM events in unit tests. In this environment: `npx playwright` / `puppeteer` are **not installed** in `package.json`, so the available real-browser route is the agent's local Browser panel (`preview_open` on the loopback dev server, then `preview_navigate` / `preview_press` / `preview_click` / `preview_type` / `preview_logs` / `preview_screenshot`), which drives the packaged desktop Chromium with native input. If neither Playwright nor the Browser panel is usable for the case at hand, state plainly in the report that runtime verification could not be performed and why — never silently downgrade to a simulated-event test and call it verified.

**(e) Git checkpoints around every task.**
Make a checkpoint commit **before** starting a task (so pre-existing uncommitted work is preserved and the "before" state is recoverable) and another commit **after** the change passes verification. Commit messages follow the repo's existing `feat(area): ...` / `fix(area): ...` style.

**(f) Scope guard.**
When a task says to change only certain things, change only those. At the end of the task run `git diff --stat` (and against the pre-task checkpoint, e.g. `git diff --stat <checkpoint>` when you also committed) and paste/verify the result so the actual footprint is proven, not asserted.

**(g) Close the task by updating the paper trail.**
At the end of every task: update `Start.bat` if anything about how the project runs changed (ports, flags, npm scripts, suites, prerequisites), append/refresh the relevant section of `PROGRESS.md`, and add an entry to the running log of the relevant `stages/` file (and `stages/INDEX.md` if a status changed).

## Environment facts (verified 2026-12-01)

- Windows 10/11 host, Git Bash shell. Node **v20.10.0**, npm **10.2.3**, Vite **5.4.21** (local dev dependency).
- Run: `Start.bat` (double-click) or `Start.bat clean`; from Git Bash the batch file must be invoked as `cmd.exe /c '.\Start.bat'` — a bare `Start.bat` is not resolved by cmd when launched that way.
- The launcher allocates the first free port in **5173–5190**, serves on loopback, waits for HTTP 200 and then opens the default browser. It validates `data/`, checks the height-grid cache, regenerates the build stamp and starts Vite.
- `Start.bat test` runs the **28** headless suites listed in `scripts/launcher_prep.js`.
- The game is also reachable at `http://127.0.0.1:<port>/`; `?lab=1` opens the Model Lab, `?maplab=1` the Map Lab.
- Chrome test profiles (`.chrome_test_profile_*`) and `*.log` files are git-ignored; keep ad-hoc browser profiles out of the repo.
