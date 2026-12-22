import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildSharedCorpus,
  DEFAULT_PATTERN_LIMITS,
  NeutralWordPattern as FreeWordPattern,
  PATTERN_RETENTION_RULE,
  tokenizePatternText,
  type SharedCorpus,
  type PatternStep,
} from "../shared/neutral-word-pattern";

// Preserve historical constraints only in an explicitly selected comparison mode.
// The live runtime uses FreeWordPattern's free default, tested separately.
class NeutralWordPattern extends FreeWordPattern {
  constructor(shared: SharedCorpus) { super(shared, { mode: "observed-transitions" }); }
}

const corpus = (...sentences: string[]) =>
  buildSharedCorpus({ anySection: { sentences } });
// Put a requested literal word at the peak of the public content projection,
// using geometry/phase rather than injecting random numbers or a persona ID.
function phaseFor(word: string): number {
  const points = Array.from(word.normalize("NFC").toLocaleLowerCase("und"));
  const direction =
    points.reduce(
      (sum, char, index) => sum + (char.codePointAt(0)! % 257) * (index + 1),
      0
    ) / 257;
  return Math.PI / 2 - direction;
}
function expression(
  pattern: NeutralWordPattern,
  startWord: string
): PatternStep[] {
  const result = [pattern.advance([0, 0, 0], phaseFor(startWord))];
  for (let i = 0; i < 40 && !result.at(-1)!.completed; i++) {
    result.push(pattern.advance([0, 0, 0], 0));
  }
  expect(result.at(-1)!.completed).toBe(true);
  return result;
}

describe("Historical observed-transition comparison mode (not the active default)", () => {
  it("includes every corpus section and lexicon, including the fourth historical source", () => {
    const shared = buildSharedCorpus({
      Pole_A: { sentences: ["Copper turns."], nouns: ["Vessel"] },
      Pole_B: { sentences: ["Shade waits."], verbs: ["Remember"] },
      Pole_C: { sentences: ["Light falls."], adjectives: ["Bright"] },
      Subconscious: {
        sentences: ["History opens."],
        lexicon: ["Earlier echo"],
        infusion: "Historical Echo",
      },
    });
    expect(shared.sources).toHaveLength(8);
    expect(shared.sources.map(source => source.text)).toContain("Earlier echo");
    expect(shared.sources.map(source => source.text)).not.toContain(
      "Historical Echo"
    );
    for (const word of [
      "Copper",
      "Shade",
      "Light",
      "History",
      "Vessel",
      "Remember",
      "Bright",
      "Earlier",
    ]) {
      const process = new NeutralWordPattern(shared);
      expect(process.advance([0, 0, 0], phaseFor(word)).text).toBe(word);
    }
    expect(Object.keys(shared.adjacency)).not.toContain("Pole_A");
    expect(JSON.stringify(shared)).not.toContain("Subconscious");
  });

  it("imports the real dna_final library without mutating it or sampling infusion labels", () => {
    const dna = JSON.parse(
      readFileSync(
        new URL("../client/src/lib/dna_final.json", import.meta.url),
        "utf8"
      )
    );
    const before = JSON.stringify(dna);
    const shared = buildSharedCorpus(dna);
    const expectedSources = Object.values(dna).reduce(
      (count: number, section: any) =>
        count +
        section.sentences.length +
        section.nouns.length +
        section.verbs.length +
        section.adjectives.length,
      0
    );
    expect(shared.sources.length).toBe(expectedSources);
    expect(
      shared.sources.some(
        source => source.text === dna.Subconscious.sentences[0]
      )
    ).toBe(true);
    expect(shared.sources[0].text).toBe(dna.Pole_A.nouns[0]);
    expect(
      shared.sources.some(source => source.text === dna.Pole_C.sentences[1])
    ).toBe(true);
    expect(shared.sources.some(source => source.text === "Stalker-Logic")).toBe(
      false
    );
    expect(JSON.stringify(dna)).toBe(before);
  });

  it("uses literal encountered words at the next advance, not just an input presence flag", () => {
    const baseline = new NeutralWordPattern(corpus("Amber moves."));
    const withInput = new NeutralWordPattern(corpus("Amber moves."));
    const receipt = withInput.encounter("human-1", "Amber cobalt.", "witness");
    expect(receipt).toMatchObject({
      matchedWords: 1,
      disposition: "provisional",
      outcome: "pending",
      reasonCode: "exact-shared-word-match",
    });
    const first = withInput.advance([0, 0, 0], phaseFor("amber"));
    expect(first).toMatchObject({
      kind: "token",
      text: "Amber",
      inputId: "human-1",
    });
    const nextPhase =
      Math.PI / 2 -
      (Math.PI / 2 - phaseFor("cobalt")) +
      (Math.PI / 2 - phaseFor("amber"));
    const continued = withInput.advance([0, 0, 0], nextPhase);
    expect(continued.text).toBe("Amber cobalt");
    baseline.advance([0, 0, 0], phaseFor("amber"));
    expect(baseline.advance([0, 0, 0], nextPhase).text).toBe("Amber moves");
    expect(withInput.encounterStatus("human-1")).toMatchObject({
      usedInExpressions: 1,
      lastUsedAtAdvance: 2,
    });
    expect(withInput.inspect().corpusTokens).toBe(
      baseline.inspect().corpusTokens
    );
  });

  it("records exact-transition evidence and only tags input if a path was actually selected", () => {
    const process = new NeutralWordPattern(corpus("Amber cobalt."));
    process.encounter("phrase", "Amber cobalt.", "witness");
    const steps = expression(process, "amber");
    expect(steps.every(step => step.inputId === "phrase")).toBe(true);
    expect(process.encounterStatus("phrase")?.reasonCode).toBe(
      "used-exact-word-transition"
    );
    const choices = Array.from({ length: 30 }, (_, index) => {
      const unused = new NeutralWordPattern(
        corpus("Amber moves.", "History opens.")
      );
      unused.encounter("other", "Amber cobalt.", "witness");
      const first = unused.advance([0, 0, 0], index / 3);
      return { first, receipt: unused.encounterStatus("other") };
    });
    const untagged = choices.find(choice => !choice.first.inputId);
    expect(untagged).toBeDefined();
    expect(untagged?.receipt).toMatchObject({
      outcome: "deferred",
      usedInExpressions: 0,
      reasonCode: "not-selected-by-current-lexical-pattern",
    });
  });

  it("distinguishes literal no-match/no-reply from validation errors and semantic refusal", () => {
    const process = new NeutralWordPattern(corpus("Amber moves."));
    expect(
      process.encounter("unmatched", "quasarxyz nebulaabc", "witness")
    ).toMatchObject({
      disposition: "released",
      outcome: "no-reply",
      matchedWords: 0,
      reasonCode: "no-exact-shared-word-match",
    });
    expect(process.inspect().provisional).toBe(0);
    expect(
      process.advance([0, 0, 0], phaseFor("amber")).inputId
    ).toBeUndefined();
    expect(process.encounter("punctuation", "!!!", "local").outcome).toBe(
      "no-reply"
    );
    const before = process.snapshot();
    expect(() => process.encounter("", "Amber", "witness")).toThrow(TypeError);
    expect(() => process.advance([NaN], 0)).toThrow(RangeError);
    expect(process.snapshot()).toEqual(before);
  });

  it("self-returns every completion once, influences actual future paths, and clears attribution", () => {
    const process = new NeutralWordPattern(corpus("Amber moves."));
    const first = expression(process, "amber");
    expect(first.at(-1)).toMatchObject({
      kind: "expression",
      text: "Amber moves.",
      completed: true,
    });
    expect(first.at(-1)?.inputId).toBeUndefined();
    expect(process.encounterStatus("local-expression:1")).toMatchObject({
      text: "Amber moves.",
      origin: "local",
      outcome: "pending",
      disposition: "provisional",
    });
    expect(process.inspect().encounters).toBe(1);
    expect(process.inspect().currentText).toBe("");
    const returned = process.advance([0, 0, 0], phaseFor("amber"));
    expect(returned).toMatchObject({
      kind: "token",
      text: "Amber",
      inputId: "local-expression:1",
    });
    expect(returned.provenance?.sourceId).toBe("encounter-1");
    expect(JSON.stringify(returned)).not.toMatch(
      /Pole_|Architect|Ghost|Pulse|lens/
    );
    process.advance([0, 0, 0], 0);
    process.advance([0, 0, 0], 0);
    expect(process.inspect().encounters).toBe(2);
    expect(process.snapshot().inputId).toBeUndefined();
    expect(process.snapshot().currentUsedIds).toEqual([]);
  });

  it("has source-blind encounter selection and recurrence rules for witness and local origins", () => {
    const witness = new NeutralWordPattern(corpus("Amber cobalt."));
    const local = new NeutralWordPattern(corpus("Amber cobalt."));
    witness.encounter("same", "Amber cobalt.", "witness");
    local.encounter("same", "Amber cobalt.", "local");
    for (let i = 0; i < 3; i++) {
      expect(witness.advance([0.3, -0.2, 0.7], phaseFor("amber"))).toEqual(
        local.advance([0.3, -0.2, 0.7], phaseFor("amber"))
      );
    }
    const witnessState = witness.snapshot();
    const localState = local.snapshot();
    expect(
      witnessState.encounters.map(entry => ({ ...entry, origin: "neutral" }))
    ).toEqual(
      localState.encounters.map(entry => ({ ...entry, origin: "neutral" }))
    );
  });

  it("records recurrence without forcing retention; retain and release are separate actions", () => {
    const process = new NeutralWordPattern(corpus("Amber moves."));
    expression(process, "amber");
    expect(process.encounterStatus("local-expression:1")?.disposition).toBe(
      "provisional"
    );
    expression(process, "amber");
    expect(process.encounterStatus("local-expression:1")?.disposition).toBe(
      "provisional"
    );
    expression(process, "amber");
    expect(process.encounterStatus("local-expression:1")).toMatchObject({
      disposition: "provisional",
    });
    expect(process.inspect().retained).toBe(0);
    expect(
      process.snapshot().encounters[0].recurrence[
        JSON.stringify(["amber", "moves"])
      ]
    ).toEqual([2, 3]);
    expect(PATTERN_RETENTION_RULE).toContain("No automatic retention");
    expect(process.retainEncounter("local-expression:1").disposition).toBe("retained");
    expect(process.inspect().retained).toBe(1);
    expect(process.releaseEncounter("local-expression:1").reasonCode).toBe("explicit-local-release-action");
    expect(process.inspect().retained).toBe(0);
    expect(process.encounterStatus("local-expression:1")?.disposition).toBe("released");
    const singleton = new NeutralWordPattern(corpus("Hi."));
    expression(singleton, "hi");
    expression(singleton, "hi");
    expression(singleton, "hi");
    expect(singleton.inspect().retained).toBe(0);
    expect(process.inspect().corpusSources).toBe(1);
    const interrupted = new NeutralWordPattern(corpus("Amber, moves."));
    interrupted.encounter("pair", "Amber moves.", "witness");
    const base = new NeutralWordPattern(corpus("Amber, moves."));
    expression(base, "amber");
    expect(base.snapshot().encounters[0].recurrence).toEqual({});
    expect(interrupted.snapshot().encounters[0].disposition).toBe(
      "provisional"
    );
  });

  it("exposes technical capacity releases without timers or claims of a forgetting choice", () => {
    const process = new NeutralWordPattern(corpus("Amber moves."));
    for (let i = 0; i <= DEFAULT_PATTERN_LIMITS.activeEncounters; i++) {
      process.encounter(
        `memory-${i}`,
        "Amber comet.",
        i % 2 ? "local" : "witness"
      );
    }
    expect(process.inspect().provisional).toBe(
      DEFAULT_PATTERN_LIMITS.activeEncounters
    );
    expect(process.encounterStatus("memory-0")).toMatchObject({
      disposition: "released",
      outcome: "no-reply",
      reasonCode: "technical-capacity-release",
    });
    for (let i = 0; i < DEFAULT_PATTERN_LIMITS.releaseRecords + 3; i++)
      process.encounter(`no-match-${i}`, "xyzunknown", "witness");
    expect(process.snapshot().releases).toHaveLength(
      DEFAULT_PATTERN_LIMITS.releaseRecords
    );
    expect(process.encounterStatus("memory-0")).toBeUndefined();
    expect(DEFAULT_PATTERN_LIMITS.releaseRule).toContain(
      "No time-based expiry"
    );
    const temporary = new NeutralWordPattern(corpus("Amber moves."));
    temporary.encounter("temporary", "Amber cobalt.", "witness");
    for (let i = 0; i < DEFAULT_PATTERN_LIMITS.activeEncounters; i++)
      temporary.encounter(`replacement-${i}`, "Amber moves.", "local");
    const phase = phaseFor("cobalt") + (Math.PI / 2 - phaseFor("amber"));
    temporary.advance([0, 0, 0], phaseFor("amber"));
    expect(temporary.advance([0, 0, 0], phase).text).toBe("Amber moves");
  });

  it("has copied nonmutating reads, immutable constructor input, and deterministic restore", () => {
    const shared = corpus("Amber moves.", "History opens.");
    const process = new NeutralWordPattern(shared);
    process.encounter("human", "Amber cobalt.", "witness");
    process.advance([0, 0, 0], phaseFor("amber"));
    const before = process.snapshot();
    const read = process.snapshot();
    read.encounters[0].text = "changed";
    read.currentTokens.push("polluted");
    process.inspect();
    process.encounterStatus("human")!.text = "changed";
    expect(process.snapshot()).toEqual(before);
    const restored = new NeutralWordPattern(shared);
    restored.restore(JSON.parse(JSON.stringify(before)));
    for (let i = 0; i < 10; i++) {
      expect(restored.advance([Math.sin(i), 0.2, -0.4], i / 3)).toEqual(
        process.advance([Math.sin(i), 0.2, -0.4], i / 3)
      );
    }
    expect(restored.snapshot()).toEqual(process.snapshot());
    const isolated = new NeutralWordPattern(shared);
    (shared.sources[0] as { text: string }).text = "mutated";
    expect(isolated.advance([0, 0, 0], phaseFor("amber")).text).toBe("Amber");
    const valid = restored.snapshot();
    expect(() => restored.restore({ ...valid, version: 2 } as any)).toThrow(
      TypeError
    );
    expect(restored.snapshot()).toEqual(valid);
    expect(() =>
      restored.restore({ ...valid, releases: [{ id: "invalid" }] } as any)
    ).toThrow(TypeError);
    expect(restored.snapshot()).toEqual(valid);
  });

  it("tokenizes Unicode and punctuation with original capitalization and no cross-source edge", () => {
    const tokens = tokenizePatternText("Été l’esprit — 東京。 Cafe\u0301!");
    expect(tokens.map(token => token.text)).toEqual([
      "Été",
      "l’esprit",
      "—",
      "東京",
      "。",
      "Cafe\u0301",
      "!",
    ]);
    expect(tokens[0].key).toBe("été");
    expect(tokens[5].key).toBe("café");
    const shared = buildSharedCorpus({
      one: {
        sentences: ["Été finit", "東京 attend。"],
        lexicon: ["other separate"],
      },
    });
    expect(shared.adjacency["été"]).toHaveLength(1);
    expect(shared.adjacency["finit"]).toBeUndefined();
    expect(shared.wordTransitions["finit"]).toBeUndefined();
    expect(shared.wordTransitions["été"]).toEqual(["finit"]);
    expect(shared.sources[0].text).toBe("Été finit");
    const process = new NeutralWordPattern(shared);
    process.advance([0, 0, 0], phaseFor("été"));
    expect(process.advance([0, 0, 0], 0).text).toBe("Été finit");
    expect(process.advance([0, 0, 0], 0)).toEqual({
      kind: "expression",
      text: "Été finit",
      completed: true,
    });
    expect(process.encounterStatus("local-expression:1")?.text).toBe(
      "Été finit"
    );
    const punctuation = corpus("Alpha, Beta.");
    expect(punctuation.wordTransitions.alpha).toBeUndefined();
    expect(punctuation.adjacency.alpha[0].tokenIndex).toBe(1);
  });

  it("does not impose a minimum length, a compulsory sentence or fallback word", () => {
    const short = new NeutralWordPattern(corpus("Hi."));
    expect(short.advance([0, 0, 0], phaseFor("hi"))).toMatchObject({
      kind: "token",
      text: "Hi",
    });
    expect(short.advance([0, 0, 0], 0)).toMatchObject({
      kind: "expression",
      text: "Hi.",
      completed: true,
    });
    const fragment = new NeutralWordPattern(corpus("Alone"));
    expect(fragment.advance([], phaseFor("alone")).text).toBe("Alone");
    expect(fragment.advance([], 0)).toEqual({
      kind: "expression",
      text: "Alone",
      completed: true,
    });
    expect(fragment.encounterStatus("local-expression:1")?.text).toBe("Alone");
    const seeded = new NeutralWordPattern(corpus("Alone"));
    seeded.encounter("fragment-human", "Alone", "witness");
    seeded.advance([], phaseFor("alone"));
    expect(seeded.advance([], 0)).toEqual({
      kind: "expression",
      text: "Alone",
      completed: true,
      inputId: "fragment-human",
      inputIds: ["fragment-human"],
    });
    expect(seeded.snapshot().inputId).toBeUndefined();
    const empty = new NeutralWordPattern(buildSharedCorpus({}));
    expect(empty.advance([1, 2, 3], 99)).toEqual({
      kind: "silence",
      text: "",
      completed: false,
    });
    expect(empty.inspect().encounters).toBe(0);
  });

  it("evolving geometry affects content selection with all perspectives in the same graph", () => {
    const shared = corpus(
      "Amber moves.",
      "History opens.",
      "Copper turns.",
      "Shade waits."
    );
    const phaseChoices = new Set(
      Array.from(
        { length: 30 },
        (_, i) =>
          new NeutralWordPattern(shared).advance([0.8, -0.4, 0.2], i / 3).text
      )
    );
    expect(phaseChoices.size).toBeGreaterThan(1);
    const noInfluence = new NeutralWordPattern(shared).advance([0, 0, 0], 0);
    const choices = Array.from(
      { length: 30 },
      (_, i) =>
        new NeutralWordPattern(shared).advance([i / 3, -i / 4, i / 5], 0).text
    );
    expect(choices.some(text => text !== noInfluence.text)).toBe(true);
    const a = new NeutralWordPattern(shared);
    const b = new NeutralWordPattern(shared);
    for (let i = 0; i < 20; i++)
      expect(a.advance([0.7, -0.2, 0.5], i / 7)).toEqual(
        b.advance([0.7, -0.2, 0.5], i / 7)
      );
  });
});

describe("Multi-encounter attribution (Copilot review of PR #3)", () => {
  it("a completed expression reports every encounter it used in inputIds, not only inputId", () => {
    const process = new NeutralWordPattern(corpus("Amber cobalt."));
    process.encounter("amber", "Amber", "witness");
    const finished = expression(process, "amber").at(-1);
    expect(finished).toMatchObject({ kind: "expression", inputId: "amber" });
    expect(finished?.inputIds).toEqual(expect.arrayContaining(["amber"]));
    // inputIds is the full used-encounter list the runtime now marks as replied.
    expect(finished?.inputIds?.length).toBeGreaterThanOrEqual(1);
  });
});
