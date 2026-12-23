# Library — preserved versions

This folder holds every version of the writing library (the corpus the local engine draws its words from) that exists in this repository's history. Nothing here is active by default. The live library is still `client/src/lib/dna_final.json`, unchanged by this restoration.

## What is here

| Version | File | Commit | Best-effort sources |
|---|---|---|---|
| v8.7 | `archive/v8.7-76f8b10-bodies-1-3.json` | `76f8b10` | Verne, Marcus Aurelius, Twain |
| v8.8 | `archive/v8.8-f3eae67-bodies-1-3.json` | `f3eae67` | Verne, Marcus Aurelius, Twain |
| Oracle 2.0 | `../dna.json` (kept in place) | `c49b150` | Likely Tesla, Dostoevsky, Wilde |
| Oracle Final (live) | `../dna_final.json` (kept in place) | `182ceed` | Likely Tesla, Dostoevsky, Dickinson, Wilde |

`MANIFEST.json` records the commit, date, message, sections and SHA-256 hash of every file, with the evidence and the open questions. Source identification is best-effort from sampling, not verified against the original books.

## Why it exists

The library was rebuilt several times, and each rebuild overwrote the previous one. That was done without Ash's approval, and it removed writers that Ash had asked for. This folder makes sure no version can be lost again.

**Ash's curation rationale (2026-12-22, as Ash stated it):** the collections were always meant to be whole. The only intentional trims were Tesla's technical writings and Twain (cropped because of his frequent use of a racial slur). For prolific authors, Ash picked representative major works so that no single historical voice would be weighted too heavily. This rationale was never written down in the code, which is part of why it was lost in later rebuilds.

## The rule

- **Add, don't overwrite.** New material becomes new sections. Existing sections are not replaced.
- **Approval before change.** Any change to a file listed in `MANIFEST.json` goes on a branch, opens a pull request that shows the before and after, and waits for Ash's approval. Agents never merge.
- **Hashes are checked by CI.** `server/library-preservation.test.ts` fails if a listed file changes without its hash being updated in the same pull request. Updating the hash is allowed only as part of an approved change.

## How to restore any version

To put an archived version back into use, open a pull request that changes the import in `server/local-composition-runtime.ts` (and, if intended, the client chaos engines) from `dna_final.json` to the archived file, or to a new combined library that includes it. Record the change in `WORK_LOG.md`. The archived file itself is never edited.

## What is not here

Actual text by George Carlin, P. G. Wodehouse, Shel Silverstein, Joni Mitchell, or Thomas Hardy was not found in this repository or its archives. The harvest script named Carlin, Mitchell, Sherman-Palladino and Robbins as intended influences, but fetched public-domain books instead. If Ash has those texts somewhere else, they can be added as new sections once Ash says where they are and how they may be used. Some of them are still under copyright.
