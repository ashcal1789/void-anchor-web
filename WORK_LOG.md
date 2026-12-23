# Work Log

One entry per merged milestone (Gate 7 of `WORK_PROTOCOL.md`). Newest first. Status words follow the protocol's vocabulary exactly.

---


## 2026-12-22 — Lab watch mode + durability plan (merged)

- **Branch:** `work/2026-12-22-lab-watch-mode` off `main` @ `e9685fd`
- **Watch mode:** lab tRPC endpoints owner-only (`OWNER_OPEN_ID`) unless `COMPOSITION_LAB_PUBLIC=1`; Lab nav item only when built with `VITE_COMPOSITION_LAB_NAV=1`; non-owner visitors see a short "not open yet" note.
- **Plan:** `docs/LAB_DURABILITY_PLAN.md` — options A (file, today), B (DB snapshot), C (always-on host), D (health monitor); recommendation A now, then B+D, hold C for Ash's decision.
- **Stays untouched:** runtime behavior, physics, corpus, schema.
- **Verified:** `pnpm check` pass; `pnpm test:ci` 22 files / 104 tests pass (2 new privacy tests).
- **Not done:** env vars not set on hosting from this task (no website binding here). Ash turns the lab on from a task opened on the avoidthinking.art website.
- **Status:** approved by Ash (conversation 2026-12-22 19:50 PT, recorded on the PR); merged as `b1d66f9` after merging current `main` into the branch (WORK_LOG conflict resolved by keeping both entries; `pnpm test:ci` 23 files / 107 tests). Checkpoint tag `checkpoint/2026-12-22-lab-watch-mode` pushed. Live enabling of watch mode is a separate deployment step (not done).

## 2026-12-22 — Dec 16 composition lab located (read-only finding, not yet restored)

- **Branch:** none (read-only investigation)
- **Finding:** `VOID_ANCHOR_FREE_LOOP_2026-12-16.zip` (project shared files) contains the lab source under `source/`: `shared/neutral-three-body.ts`, `shared/neutral-three-body-adaptive.ts`, `shared/neutral-word-pattern.ts`, `shared/local-pattern-actions.ts`, `server/local-composition-runtime.ts`, `server/local-composition-router.ts`, `client/src/pages/CompositionLab.tsx`, their tests, `requirements.md`, `architecture.md`, `LAB_IMPLEMENTATION_NOTES.md`, plus `evidence/` reports.
- **Not on GitHub:** no branch of `void-anchor-web` contains these files. Checkpoint `bcd67cef…` is not on the remote.
- **Status:** not restored. Restoring it is its own branch and PR (proposed next step).
- **Baseline measured on `main` @ `3e74fe42`:** `pnpm check` passes. `pnpm test`: 15 files / 52 tests pass; `server/oracle-sendMessage.test.ts` fails (5 tests) because `OPENAI_API_KEY` is not set — it calls the live API.

## 2026-12-22 — CI + work protocol (merged)

- **Branch:** `work/2026-12-22-ci-and-protocol`
- **Adds:** `.github/workflows/ci.yml` (typecheck + tests on every push and PR), `.github/pull_request_template.md`, `WORK_PROTOCOL.md`, `WORK_LOG.md`.
- **Stays untouched:** all runtime, client, server, and corpus code.
- **Verified:** CI run on the PR (link after push).
- **Status:** approved, merged 2026-12-22T21:46Z as `7c2cb22`. Checkpoint tag `checkpoint/2026-12-22-ci-and-protocol` pushed.
- **CI lessons:** exclusion needed a `test:ci` script (pnpm forwards `-- --exclude` as a filter); pnpm pinned twice broke action-setup.

## 2026-12-22 — Composition lab restored from the Dec 16 zip (PR open)

- **Branch:** `work/2026-12-22-restore-composition-lab` off `main` @ `7c2cb22`
- **Restores, byte-for-byte from the zip:** `shared/neutral-three-body.ts`, `shared/neutral-three-body-adaptive.ts`, `shared/neutral-word-pattern.ts`, `shared/local-pattern-actions.ts`, `server/local-composition-runtime.ts`, `server/local-composition-router.ts`, `client/src/pages/CompositionLab.tsx`, their 7 test files, `requirements.md`, `architecture.md`, `LAB_IMPLEMENTATION_NOTES.md`.
- **Wiring:** `/composition-lab` route and nav entry (as in the zip); `compositionLab` tRPC router registered.
- **One deliberate change from the zip:** the server runtime starts only when `COMPOSITION_LAB=1` is set for the process. Off by default; the page honestly shows "Runtime not running". Read endpoints never start it (unchanged).
- **Not restored:** `Dockerfile`, `app.config.ts`, `client/public/manus-routes.json`, `assets/` (Manus hosting artifacts, not source); `audits/`, `checkpoints/`, `evidence/` (remain in the zip).
- **Verified:** `pnpm check` pass; `pnpm test:ci` 21 files / 100 tests pass (52 from main + 48 lab tests).
- **Status:** approved by Ash, merged 2026-12-22 as `e9685fd` (PR #3). Checkpoint `checkpoint/2026-12-22-composition-lab-restored`. Copilot review (5 findings) triaged in commit `fix(lab)` below: 2,3,5 fixed with tests; 1 mitigated in client; 4 judged intended (let-stand closes a revision opportunity per requirements.md) — not changed.
- **Status:** PR open. Copilot review (5 findings) triaged in commit `fix(lab)` below: 2,3,5 fixed with tests; 1 mitigated in client; 4 judged intended (let-stand closes a revision opportunity per requirements.md) — not changed.

## 2026-12-22 — Library history restored (merged)

- **Branch:** `work/2026-12-22-library-restore` off `main` @ `e9685fd`
- **Adds:** `client/src/lib/library/archive/v8.7-76f8b10-bodies-1-3.json` and `v8.8-f3eae67-bodies-1-3.json` (verbatim from those commits), `client/src/lib/library/MANIFEST.json` (all four versions: commit, date, hashes, best-effort source identification, Ash's curation rationale as Ash stated it), `client/src/lib/library/README.md`, `server/library-preservation.test.ts` (read-only hash lock).
- **Stays untouched:** `client/src/lib/dna.json`, `client/src/lib/dna_final.json` (the live corpus), all runtime code, Home, Field, Lab.
- **Verified:** `pnpm check` pass; `pnpm test:ci` 22 files / 105 tests pass; CI green on PR #6.
- **Status:** approved by Ash (conversation 2026-12-22 19:42 PT, recorded on the PR); merged as `27e60b6`. Checkpoint tag `checkpoint/2026-12-22-library-history-restored` pushed.
- **Unknown:** which harvest-script sources survived its 500-sentence cap; where actual texts by Carlin, Wodehouse, Silverstein, Mitchell, or Hardy exist (none found in repo, history, or archives).
- **Merged:** PR #5 (lab watch mode) merged as `b1d66f9`; see its entry above.

## 2026-12-22 — Lab watch mode, docs-only standing approval (merged)

- **PR #5** merged as `b1d66f9` after merging `main` into the branch (WORK_LOG conflict kept both entries; `pnpm test:ci` 23 files / 107 tests). Tag `checkpoint/2026-12-22-lab-watch-mode` re-pointed to `b1d66f9`. Live enabling of watch mode is still a separate deployment step (not done).
- **PR #8** merged as `9b7ffab`: adopted the standing approval for Markdown-only PRs.
- **This entry:** merged under that standing approval (CI green; Markdown only).
