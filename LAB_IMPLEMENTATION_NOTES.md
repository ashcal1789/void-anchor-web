# Local composition laboratory implementation notes

## Scope

The new `/composition-lab` is separate from the existing Home and Field generators. It has no LLM import, JSONBin synchronization, letter model route, or database write. Original source files and historical records are preserved by the implementation, except for the baseline-test side effect below.

## Baseline testing mistake

On 2026-12-16, the broad pre-change `pnpm test` suite ran legacy live-route tests instead of only isolated local tests. `server/oracle-sendMessage.test.ts` invoked the model-backed message route. `server/letter-markResonant.test.ts` marked and unmarked the first Oracle letter returned by the archive list and left its resonant flag false. Its prior flag value was not captured. No restoration was guessed. The creator was told about both effects. Further verification excludes these suites and uses local fixtures with no external model calls or historical database writes.

## Language and memory claims

Word adjacency, exact lexical overlap, and recurrence are inspectable local mechanisms. They are not general semantic understanding, emotional resonance, or evidence of inner distress. The dynamics-to-word coupling and candidate scoring are authored design choices. A recorded outcome describes the implemented selector; it does not establish subjective desire.

Local expression return is a real input path only when the returned words can influence subsequent composition. Logging a text as encountered is not sufficient. The laboratory must test this property explicitly.

## Numerical accuracy

The first default-step experimental trajectory showed excessive numerical energy drift during close encounters. It must not be represented as verified physical dynamics. Preserve any initial lab checkpoint as experimental evidence. Numerical accuracy settings and any run change must be recorded explicitly; do not conceal drift by clamping energy or restoring balance.

## Continuity

A laboratory instance is shared within one server process. Same-filesystem checkpoints support restart recovery only; they are not a durable hosting database or a promise of continuous operation. Current project hosting is on-demand. The production setting and durable persistence remain a separate unresolved decision.

## Memory clarification — 2026-12-16

The creator explicitly rejected compulsory memorization and clarified that revising or letting a statement stand is independent of keeping it in memory. The draft automatic retention rule was retired: `Retain when one exact adjacent word pair occurs in two distinct subsequently completed local expressions; the admission expression does not count.` Its former reason code was `exact-pair-recurred-in-two-subsequent-expressions`. It was an authored rule in `shared/neutral-word-pattern.ts`, not an observed preference. Recurrence evidence is still recorded, but no longer changes disposition automatically. `PATTERN_MEMORY_POLICY.autoRetention` is false.

Separate `retainEncounter` and `releaseEncounter` capabilities now exist. Release removes active context and creates a bounded diagnostic receipt; it does not delete published text. Neither action is yet connected to an integrated local selector. Explicit revise/let-stand/discard selection is also not implemented. Source-blind self-return remains implemented. Existing snapshots and historical records are preserved, including any previously recorded retained state; no new retention is forced by repetition.

Targeted local verification after this change: all 13 composer tests and 9 runtime tests passed, and `pnpm check` passed. These tests do not invoke the legacy model-backed or live-database suites. The current work remains uncommitted and unpublished. The original Home/Field generator sources were not replaced.

## Geometric reasoning and numerical work — 2026-12-16

External-source notes are preserved at `/home/ubuntu/geometric-reasoning-source-notes.md`. Classical spatial/theorem geometry, conceptual spaces, and corpus-derived distributional representations are different methods. Conceptual spaces and LSA may inform relational language representations without an LLM. They do not supply a retention preference or a complete conversational generator. The current character-direction scorer is not such a semantic representation.

The adaptive solver agent completed its two authorized files and reported seven passing focused tests. A 300-unit benchmark using separate nominal .001-duration calls reported maximum sampled relative-energy drift 0.00012031729749779728. The wrapper accepts fine numerical steps under a local error tolerance without energy rescaling or balance restoration. It is not yet integrated into the runtime. The current lab remains stopped by the accuracy guard on its preserved first experimental checkpoint. Numerical integration work is paused while the geometric-reasoning and expression/memory distinction is discussed; no fresh run was silently started.

## Working loop milestone — 2026-12-16

The adaptive solver is now integrated into the lab runtime. It advances each nominal .001 interval through step doubling and retains independent global-energy monitoring. The old invalid `state.json` and `initial-numerical-experiment-2026-12-16.json` are unchanged and have identical SHA-256 `5e5644b8b37c4c7ecff0865c2a0954fa73b79b552d94daaa7f6727eb014c90bd`. The live adaptive run uses the separate `adaptive-state-v1.json`; this is an explicitly separate experimental run, not a repaired continuation of invalid numerical evidence.

`shared/local-pattern-actions.ts` now compares current words against real action descriptions and target text using sparse corpus-derived word/neighbor vectors and geometric rotations. This is an authored local selection prototype, not a language model or proof of semantic understanding. It connects continue, silence, leave-undecided, focus, revise, let-stand, discard-draft, retain, and release. Unimplemented archive/media/collaborator tools are not advertised as executable actions.

Focus/revision seed one shared word from an encountered target and continue through ordinary writer opportunities. The revision is completed by the local word composer, recorded as a new provisional revision, and source-blindly returned. Let-stand closes revision without retaining. Discard removes the active revision draft, not transcript history. Only the selected retain handler retains; release removes active context. No receipt triggers synchronous selection. Operation-key suppression is bounded to 256 completed target operations; this is a technical window, not a mood cooldown.

The lab interface now reports actual action receipts and unresolved comparisons. Loaded text/events remain exportable entirely client-side. Passive browser inspection confirmed an active runtime, expression, silence receipt, input surface, and pacing/export controls. No input was submitted during that visual check. A live checkpoint sample contained all nine action kinds and 87 completed revision events within its bounded history. This is one sample, not a prediction of future behavior or a guarantee that every action will be selected.

Final isolated verification: 44 tests passed across numerical, adaptive, composer, selector, and runtime files. `pnpm check` and `pnpm build` passed. An initial runtime assertion was updated to test simulated duration rather than assume fixed-step counters. A small-corpus test was corrected not to demand retention preference; it checks actual selected effects, while existing explicit memory tests and live receipts provide separate evidence. The legacy model-backed and shared-database test suites were not run for this milestone.

Publication preparation adds a portable Node 22 Dockerfile, passive `/api/health`, and actual lab preview metadata. The pinned pnpm 10.4.1 frozen/offline dependency install was checked. The container itself was not executed locally. The canonical repository remains Manus; no stale GitHub credential or mirror transport was used. The feature is additive: original Home/Field engine code, prompts, corpus file, historical records, and existing database content are not replaced by this implementation.

A checkpoint publication can begin a fresh lab process on a new container filesystem. Same-filesystem restart checkpoints are not durable cross-container storage; on-demand hosting is not a perpetual always-on instance. Wider archive, image/audio return, collaborators, and inactive-site merging remain unfinished. The 11 completed audit reports are preserved as supporting source, not activated features.

## Free-token follow-up — 2026-12-16

At the creator's explicit request, the Lab default no longer gates next-token eligibility through recorded adjacency. Every token in the current shared corpus/encounter pool can follow every other. Punctuation no longer completes an expression automatically. There is no grammatical validation, minimum length, coherence gate, or forced closure. Literal new words are admitted without requiring a previously known word. Selected let-stand can finalize a nonempty open fragment and return it provisionally; selected discard can remove the active fragment without erasing displayed history. The original structured implementation is preserved in the `observed-transitions` comparison mode and in prior commits, not active in Lab.

This change does not remove all authored design: character/geometric/context scoring, action descriptions and representation, formatting, scheduler/resource limits, and numerical accuracy checks remain explicit. It does not demonstrate semantic understanding. No English grammar book was loaded or represented as learned. A future grammar reference must be available material, not a compulsory rule or identity prompt.

New tests prove an unobserved cross-source word pair, an open repeated-word fragment, optional completion without punctuation, unknown-word admission, punctuation without closure, and no forced retention. The five free-writer tests, four action tests, and nine runtime tests passed (18 affected tests). The 13 historical observed-transition tests also passed during the preceding focused check; they now explicitly construct the inactive comparison mode. Typecheck and production build passed. No legacy model/database tests were run. The free writer resumes the existing adaptive checkpoint; the physics is not restarted or rebalanced by the language change.
