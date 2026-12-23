# Work Protocol — Void Anchor / Oracle / avoidthinking.art

**Status:** Proposed 2026-12-22. Not yet adopted; becomes binding once Ash approves the pull request that adds it.

**Who this binds:** every agent, every subagent, and every human collaborator who touches this repository. The rules do not change with the number of agents. If three agents work at once, each one follows the same gates, on its own branch, and each one opens its own pull request.

**Why it exists:** the 2026-12-16 composition-lab work (`shared/neutral-three-body.ts`, `server/local-composition-runtime.ts`, `client/src/pages/CompositionLab.tsx`, and their tests) was completed, tested, and archived in `VOID_ANCHOR_FREE_LOOP_2026-12-16.zip`, but it never reached GitHub. As of 2026-12-22 no branch contains it. Work that is not pushed and tagged is treated as lost. This protocol is the fix.

It sits underneath the Project Constitution. Where the constitution says *what* the environment must remain, this protocol says *how* work on it is done and preserved. Article XVI (implementation review) and Article XVIII (preservation of prior work) are the constitution articles it serves most directly.

---

## The gates

Every unit of work passes through these gates in order. A gate that is skipped is recorded as skipped, with a reason. Silent skipping is a protocol violation.

| Gate | Name | What must be true before moving on |
|---|---|---|
| 0 | **Claim** | The starting commit (`git rev-parse HEAD`), the branch, and `git status` are recorded before any edit. Dirty or untracked state is noted, not "cleaned." |
| 1 | **Branch** | Work happens on a branch named `work/YYYY-MM-DD-short-slug`. `main` is never edited directly. Never rewrite `main`. Never force-push `main`. A pushed `work/` branch may be force-pushed with `--force-with-lease` only when no review has started, and the reason is recorded in the PR; otherwise bring `main` in with a merge commit. |
| 2 | **Scope** | One milestone. Three statements in writing: what changes, what stays untouched, what remains unknown. Acceptance criteria are named before code is written. |
| 3 | **Verify** | `pnpm check` and `pnpm test:ci` pass locally (the CI test script; plain `pnpm test` also runs the live-API test) (or the failure is explained in the PR). CI (`.github/workflows/ci.yml`) must be green before approval. Manual evidence (screenshots, logs, exported traces) where behavior is visible. |
| 4 | **Commit** | Small logical commits. Message format: `type(scope): summary`, then a body with the commands run and their results, and an explicit "not claimed" line. |
| 5 | **Pull request** | The branch is pushed and a PR opened using the template. Every checkbox in the template is answered honestly. |
| 6 | **Approval** | **Ash approves. Agents never self-merge.** Approval happens in the PR review. An agent may only merge after an explicit approval comment on that PR. |
| 7 | **Record** | The ledger (`WORK_LOG.md`) gets one entry: date, branch, commits, what was verified, what is live / submitted / confirmed, and the link. |
| 8 | **Checkpoint** | At the end of a milestone, the merged `main` is tagged `checkpoint/YYYY-MM-DD-slug`. Evidence files and any large archives go to the project's shared files with a `.sha256`. |

---

## Rules that hold in every gate

**Preserve before changing.** Original files, prompts, and rules are kept or recorded before being retired (Constitution Article XVIII). Restoring lost work (like the composition lab) is its own branch and its own PR, not a side effect of other work.

**Reversible or it doesn't merge.** Every PR states how to undo it.

**Event versus interpretation.** PRs and commit messages describe what happened and what was verified. They do not claim intent, feeling, or meaning for the local voice (Constitution Article XI). Phrases like "the voice now understands" are not acceptable summaries of a code change.

**Provenance stays visible.** Any change that adds or moves a pathway producing text, image, or sound states which pathway it is: local engine, model-generated, or human-authored (Constitution Articles VI and XII).

**Approval is per-PR.** Approval of one PR is not approval of the next one. A standing approval like "you can merge CI fixes without asking" may be granted by Ash in writing; record it in the "Standing approvals" section below.

---

## Multiple agents

Several agents may work at the same time. The rules do not relax. The practical shape:

1. Each agent works from the latest `main`, on its own `work/` branch.
2. Each agent opens one PR per milestone. Two agents do not share a branch.
3. A coordinating agent (if one exists) reviews every PR for gate compliance before Ash sees it. The coordinator's review does not replace Ash's approval.
4. When a branch falls behind `main`, merge `main` into it (a merge commit keeps shared history; see Gate 1 for the narrow force-push exception). Conflicts are resolved by reading both changes. Another agent's work is never discarded to resolve a conflict.
5. If two PRs touch the same file, the second one to merge is re-verified against the new `main` before it merges. CI on the updated branch is the evidence.

---

## Status vocabulary

Use these words with exactly these meanings in PRs, the ledger, and messages to Ash:

| Word | Means |
|---|---|
| local commit | committed on a branch, not pushed |
| pushed | branch exists on GitHub |
| PR open | review requested |
| approved | Ash (or a standing approval) said yes on this PR |
| merged | on `main` |
| deployed-submitted | a deployment was requested |
| deployed-confirmed | the live site was checked after deployment |

---

## Known live-API tests

`server/oracle-sendMessage.test.ts` calls the live Forge LLM API (`https://forge.manus.im/v1/chat/completions`). The send path uses `invokeLLM` (`server/_core/llm.ts`), which reads `BUILT_IN_FORGE_API_KEY` (and optional `BUILT_IN_FORGE_API_URL`) from `server/_core/env.ts`. Its "OPENAI_API_KEY is not configured" message is legacy wording; setting `OPENAI_API_KEY` alone does not enable the test. CI excludes the test on purpose (no secrets in CI, deterministic runs). If it is changed so it can run against a mock, remove the exclusion in the same PR.

## Standing approvals

<!-- Ash records standing approvals here, with date. -->
_None yet._

**Proposed (pending Ash's approval of this PR):**

- **2026-12-22 — Docs-only merges.** Manus may merge a PR without asking when every changed file is Markdown (`*.md`), for example `WORK_LOG.md` ledger entries and protocol wording. Conditions: CI is green; no code, corpus JSON, configuration, workflow, or deployment file is touched; the merge comment records that the standing approval was used. Anything else still needs one approval per PR. Proposed by Ash in conversation on 2026-12-22 ("you have like the approval to push it please"), after noting that per-entry approvals had become too frequent.

## Adoption record

- Proposed: 2026-12-22
- Code changed by this proposal: CI workflow and PR template only
- Runtime changed: no
- Corpus changed: no
- Deployment changed: no
