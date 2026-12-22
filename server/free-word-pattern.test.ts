import { describe, expect, it } from "vitest";
import { buildSharedCorpus, NeutralWordPattern } from "../shared/neutral-word-pattern";

function direction(word: string): number {
  return Array.from(word.toLowerCase()).reduce((sum, char, i) => sum + (char.codePointAt(0)! % 257) * (i + 1), 0) / 257;
}
function nextPhase(word: string, previous = ""): number { return Math.PI / 2 - direction(word) + direction(previous); }

describe("free local token composition", () => {
  it("can choose an unobserved word pair across unrelated source fragments", () => {
    const corpus = buildSharedCorpus({ sentences: ["amber moves", "cobalt waits"] });
    expect(corpus.adjacency.amber.some(position => corpus.sources.find(source => source.id === position.sourceId)?.tokens[position.tokenIndex].key === "cobalt")).toBe(false);
    const process = new NeutralWordPattern(corpus);
    expect(process.mode).toBe("free");
    expect(process.advance([0, 0, 0], nextPhase("amber")).text).toBe("amber");
    expect(process.advance([0, 0, 0], nextPhase("cobalt", "amber")).text).toBe("amber cobalt");
  });

  it("does not force closure at the end of an original fragment", () => {
    const process = new NeutralWordPattern(buildSharedCorpus({ lexicon: ["alone"] }));
    process.advance([0, 0, 0], nextPhase("alone"));
    const output = process.advance([0, 0, 0], nextPhase("alone", "alone"));
    expect(output).toMatchObject({ kind: "token", text: "alone alone", completed: false });
    expect(process.inspect().encounters).toBe(0);
    expect(process.finishExpression()).toMatchObject({ kind: "expression", text: "alone alone", completed: true });
    expect(process.encounterStatus("local-expression:1")?.disposition).toBe("provisional");
    expect(process.inspect().retained).toBe(0);
    expect(process.finishExpression()).toBeUndefined();
  });

  it("makes literal unknown words available without a shared-word gate", () => {
    const process = new NeutralWordPattern(buildSharedCorpus({ lexicon: ["amber"] }));
    expect(process.encounter("new-text", "zzqx", "witness")).toMatchObject({ matchedWords: 0, disposition: "provisional", outcome: "pending" });
    const output = process.advance([0, 0, 0], nextPhase("zzqx"));
    expect(output.text).toBe("zzqx");
    expect(output.inputId).toBe("new-text");
    expect(process.inspect().retained).toBe(0);
  });

  it("does not require a word before punctuation and does not invent vocabulary", () => {
    const process = new NeutralWordPattern(buildSharedCorpus({ sentences: ["amber."] }));
    expect(process.advance([0, 0, 0], nextPhase("."))).toMatchObject({ kind: "token", text: ".", completed: false });
    const empty = new NeutralWordPattern(buildSharedCorpus({}));
    expect(empty.advance([1, 1, 1], 0).kind).toBe("silence");
  });

  it("releases active context without deleting previously published fragments", () => {
    const process = new NeutralWordPattern(buildSharedCorpus({ lexicon: ["amber"] }));
    process.advance([0, 0, 0], nextPhase("amber"));
    const published = process.finishExpression();
    expect(published?.text).toBe("amber");
    process.releaseEncounter("local-expression:1");
    expect(published?.text).toBe("amber");
    expect(process.encounterStatus("local-expression:1")?.disposition).toBe("released");
  });
});
