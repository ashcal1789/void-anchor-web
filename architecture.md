# Architecture

## Existing application

React 19, TypeScript, Tailwind 4, Express, and tRPC remain unchanged. Home uses its existing browser-local engine; Field uses its existing server-owned `ServerFieldRuntime`. Historical model and media routes remain separate from the laboratory. This milestone adds a lab route and server singleton without replacing those generators.

## Additive laboratory

`shared/neutral-three-body.ts` owns pure numerical state, the original force equations, and diagnostics. `shared/neutral-three-body-adaptive.ts` compares one Verlet interval with two half intervals, rejects inaccurate trials, and accepts the uncorrected fine state. The runtime integrates each nominal .001 simulated interval through that wrapper. Actual integration half-step counts differ from nominal intervals. No energy rescaling, force softening, identity, or balance restoration is applied. Global energy is checked separately; variable stepping is not globally symplectic and cannot guarantee eternal accuracy.

`shared/neutral-word-pattern.ts` owns the shared free-token pool, literal encounters, incremental composition, focus/revision seeding, and source-blind self-return. All 10,000 source entries contribute material. Every available token is eligible at every position; no original adjacency, grammar, sentence length, or coherence is required. Punctuation may occur anywhere and never forces completion. A selected let-stand can complete any nonempty fragment. Novel input tokens are admitted provisionally without a shared-word gate. Token keys are deduplicated for computation, not source quotas. Its scorer still uses authored character-derived directions, geometric/context projection, and encounter support; it is not a semantic language model. The old observed-transition writer remains available only when explicitly selected as a historical comparison and is not used by the live Lab.

`shared/local-pattern-actions.ts` constructs sparse shared-corpus word representations using a self-coordinate and observed immediate word-neighbor counts. It compares the current word pattern against builder-authored action descriptions and actual target text. Geometric influence weights cosine comparisons after paired-coordinate rotations by body angles. Coordinate order, self-coordinates, description wording, aggregation, and rotation are explicitly authored prototype choices, not semantic or physical laws. There is no embedding service, random action chooser, coherence reward, or imposed personality.

`server/local-composition-runtime.ts` owns one process instance, operational scheduling, action execution, revision records, event history, and atomic lab-only checkpoints. Each accumulated-influence word opportunity offers one action comparison. Continue and unresolved selection allow ordinary composition. Silence skips only this opportunity; physics continues. Focus and revise seed one shared target word into the same writer, which advances at later ordinary opportunities. Completed revisions produce a new provisional version and return through the same composer. Let-stand closes revision without retention. Discard removes the active revision draft, not already published text. Retain/release operate separately on material context. Only a selected retain retains; expression, revision, focus, and recurrence never imply retention.

Operation keys use action, target, and revision, with a disclosed 256-key technical window. Completed target operations are suppressed within that window. Unresolved selection, actual non-action, stale/failing execution, and numerical faults remain different receipts. No receipt synchronously invokes another action selection. No asynchronous external tools are advertised as executable candidates in this milestone.

`server/local-composition-router.ts` exposes passive snapshots/events and explicit input submission. `client/src/pages/CompositionLab.tsx` is a witness window, not a generator. Browser visits never start, advance, select, rebalance, or retain.

## Observation and continuity

Exact expression, revision, input, selection, action receipt, and memory events are separately inspectable. Status reports are interface language, not impersonated local speech. Witness pacing affects only the presentation cursor. Export serializes only the events and status already loaded in the browser, without a server request; bounded buffer gaps remain visible.

The adaptive run uses `.local-composition-lab/adaptive-state-v1.json`. The invalid first experiment at `state.json` and its preserved copy remain untouched. Checkpoints include numerical state, composer state, pending revision, draft, completed-operation window, and buffered history. Restart recovery is same-filesystem only. On-demand hosting can sleep or replace containers; publication does not establish durable, always-on, globally singular operation across replicas. A production deployment may begin a separate lab run when its filesystem has no checkpoint. The original Field is not imported into or overwritten by this lab.

## Remaining environment connections

Archive adapters, image/audio tool return, external collaboration, method selection, and cross-site reuse remain outside this tested milestone. The saved 11-domain audit is supporting evidence, not a claim those capabilities were activated. Historical model authorship remains distinguishable. No historical database migration or data write is required by the laboratory.

## Presentation

The lab retains its existing light reading surface, restrained borders, input near expression, passive status, pacing controls, and optional diagnostics. No emotional color mappings, new personas, image presets, or new branding are introduced.
