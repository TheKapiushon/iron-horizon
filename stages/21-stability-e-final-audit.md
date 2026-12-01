# Stability Stage E — Final Verification, Controls & Detached Mesh Audit

**Scope:** closing audit of stability stages A–D: controls text in both languages, browser test checklist, and a catalog of detached/floating meshes (read-only).
**Status:** 🟢 done (audit/record only, code untouched by design)

## What exists in the code

- **Audit output:** the detached/floating mesh catalog lives in `PROGRESS.md` (Ship and Fighter sections) and the stage-5 evidence PNGs; several of those meshes were later fixed by the mounting/nozzle stages (13, 24, 26).
- **Controls text:** bilingual Controls Help modal in `src/ui/menuManager.js` driven by `src/ui/i18n.js` (`en` from line 7, `fa` from line 309) with RTL.
- **Browser checklist:** the manual checklist from this stage is the ancestor of the rule now written in `AGENTS.md` (rule d) — real browser, real input.
- **Verification:** the eight suites that existed at the time (`test_stageA_freeze.js`, `test_stageB_invariants.js`, `test_stageB_soak.js`, `test_stageC_framing.js`, `test_stageD_speedlines.js`, plus controls/camera suites). Today the launcher runs **28** suites.

## Known issues in this area

1. **Stale test count.** `PROGRESS.md` records "8 automated test suites"; `scripts/launcher_prep.js` now runs 28. Any "all suites pass" claim must state which list it refers to.
2. The mesh catalog is descriptive; it has no machine-readable file, so "is this mesh still floating?" cannot be answered without re-running a visual check.
3. The checklist was manual and lived in a document from the previous tool; it is now partly codified in `AGENTS.md`, but there is no browser automation harness in the repo to enforce it (no Playwright/Puppeteer).
4. Localization completeness is asserted by eye per screen, not by a key-coverage test.

## Running log

- **2026-12-01 — Onboarding.** Folded this stage's manual checklist into `AGENTS.md` rule (d) and recorded the suite-count correction. No code change.
