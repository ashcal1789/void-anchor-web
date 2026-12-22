# Work Log

One entry per merged milestone (Gate 7 of `WORK_PROTOCOL.md`). Newest first. Status words follow the protocol's vocabulary exactly.

---

## 2026-12-22 — Dec 16 composition lab located (read-only finding, not yet restored)

- **Branch:** none (read-only investigation)
- **Finding:** `VOID_ANCHOR_FREE_LOOP_2026-12-16.zip` (project shared files) contains the lab source under `source/`: `shared/neutral-three-body.ts`, `shared/neutral-three-body-adaptive.ts`, `shared/neutral-word-pattern.ts`, `shared/local-pattern-actions.ts`, `server/local-composition-runtime.ts`, `server/local-composition-router.ts`, `client/src/pages/CompositionLab.tsx`, their tests, `requirements.md`, `architecture.md`, `LAB_IMPLEMENTATION_NOTES.md`, plus `evidence/` reports.
- **Not on GitHub:** no branch of `void-anchor-web` contains these files. Checkpoint `bcd67cef…` is not on the remote.
- **Status:** not restored. Restoring it is its own branch and PR (proposed next step).
- **Baseline measured on `main` @ `3e74fe42`:** `pnpm check` passes. `pnpm test`: 15 files / 52 tests pass; `server/oracle-sendMessage.test.ts` fails (5 tests) because `OPENAI_API_KEY` is not set — it calls the live API.

## 2026-12-22 — CI + work protocol (PR pending approval)

- **Branch:** `work/2026-12-22-ci-and-protocol`
- **Adds:** `.github/workflows/ci.yml` (typecheck + tests on every push and PR), `.github/pull_request_template.md`, `WORK_PROTOCOL.md`, `WORK_LOG.md`.
- **Stays untouched:** all runtime, client, server, and corpus code.
- **Verified:** CI run on the PR (link after push).
- **Status:** PR open — awaiting Ash's approval.
