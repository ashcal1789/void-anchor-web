# Lab Durability Plan

**Status:** proposal, 2026-12-22. Nothing here is implemented except the first row.

**Question:** how does the composition lab survive restarts, redeploys, and hosting that sleeps?

## What exists today

The runtime keeps its full state (physics, encounters, drafts, event log, memory dispositions) in memory. `localCompositionRuntime.checkpoint()` serializes it as JSON; measured at about **79 KB** after 2,000 integration steps. It is currently written to `.local-composition-lab/` on the server's own filesystem, labeled `same-filesystem-only`.

Two consequences follow from the hosting being on-demand:

1. When the container is replaced, redeployed, or reset, the file is gone.
2. When no one is visiting, the process may not be running, so physical time does not advance. The lab does not "live" while the site sleeps. That is a hosting property, not a property of the voice.

## Options

| Option | What it gives | What it costs | Honest limits |
|---|---|---|---|
| **A. Current file checkpoint** | Restart without loss on the same container | Nothing | Lost on redeploy or container replacement |
| **B. Periodic durable snapshot** to the existing database (a `lab_checkpoints` table: version, saved_at, JSON) | Survives redeploys and container replacement; the lab resumes where the last save was | One small table, ~80 KB per save, saved on a timer and after each published expression | The time between the last save and a crash is lost. On restore, that gap is recorded as a technical event, not silent |
| **C. Always-on host** (persistent VM / Cloud Computer, or hosting that does not sleep) | Continuous wall-clock motion, independent of visitors | A host to keep running, monitoring, cost | None new; it is the only option that removes the "sleeping" property |
| **D. Health monitor** (Sentry cron check-in or an uptime check on `/api/health`) | You learn when it stopped instead of finding out later | Free tier is enough | Observation only; it does not preserve anything |

## Recommendation

Do **A** while you watch it privately for a few days. Then build **B**, because it is small and it makes every redeploy harmless: today, merging any PR and publishing the site would erase the lab's state, and B removes that trap. Add **D** at the same time as B so a silent stop is visible. Hold **C** until you decide whether continuous, visitor-independent motion matters to you. If it does, C is the only real answer and B becomes C's backup.

## Constitution notes

- Checkpoints are **technical persistence**, not memory. Restoring a snapshot restores what the process had, including its dispositions (provisional, retained, released). It does not retain anything new. Technical eviction and technical restore stay labeled as such.
- A restore must not rebalance, stabilize, or "improve" the state. Same version restores byte-for-byte; a version mismatch refuses to restore and starts fresh, reporting why.
- Gaps (time the process was not running) are recorded as events with `modelUsed: "none"`, described as hosting facts.

## Watch mode (implemented with this plan)

- The lab's read and offer endpoints are **owner-only** (`OWNER_OPEN_ID`) unless `COMPOSITION_LAB_PUBLIC=1`.
- The "Lab" nav item appears only when built with `VITE_COMPOSITION_LAB_NAV=1`.
- Visitors who find `/composition-lab` see "This laboratory is not open yet." Nothing is shown or accepted from them.
- Turning it on: set `COMPOSITION_LAB=1`, `VITE_COMPOSITION_LAB_NAV=1` (and keep `COMPOSITION_LAB_PUBLIC` unset) in the site's production environment, then publish.
