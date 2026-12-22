import { describe, expect, it } from "vitest";
import { LocalPatternActionSelector, ACTION_DESCRIPTIONS } from "../shared/local-pattern-actions";
import { buildSharedCorpus, NeutralWordPattern } from "../shared/neutral-word-pattern";
import { LocalCompositionRuntime } from "./local-composition-runtime";

const influences = [1 / 3, 1 / 3, 1 / 3];
const angles = [0, 0, 0];

describe("local corpus action comparison", () => {
  it("changes the selected real target when only the current words change", () => {
    const selector = new LocalPatternActionSelector(buildSharedCorpus({ lexicon: ["red", "blue"] }));
    const candidates = [{ kind: "focus" as const, targetId: "red-target", text: "red" }, { kind: "focus" as const, targetId: "blue-target", text: "blue" }];
    expect(selector.compare("red", candidates, influences, angles).selected?.targetId).toBe("red-target");
    expect(selector.compare("blue", candidates, influences, angles).selected?.targetId).toBe("blue-target");
  });

  it("leaves exact ties and absent representations unresolved rather than choosing randomly", () => {
    const selector = new LocalPatternActionSelector(buildSharedCorpus({ lexicon: ["red"] }));
    const candidates = [{ kind: "retain" as const, targetId: "a", text: "red" }, { kind: "release" as const, targetId: "b", text: "red" }];
    expect(selector.compare("red", candidates, influences, angles).outcome).toBe("unresolved");
    expect(selector.compare("unknown", candidates, influences, angles).reasonCode).toBe("no-represented-pattern-or-candidates");
  });

  it("actually revisits returned words in the local writer without retaining them", () => {
    const composer = new NeutralWordPattern(buildSharedCorpus({ sentences: ["red blue."] }));
    composer.encounter("returned", "red green.", "local");
    expect(composer.focusEncounter("returned")).toBe("red");
    let output = composer.advance(influences, 0);
    for (let i = 0; i < 20 && output.kind !== "expression"; i++) output = composer.advance(influences, i / 10);
    output = composer.finishExpression()!;
    expect(output.kind).toBe("expression");
    expect(output.text).toMatch(/^red/);
    expect(composer.inspect().encounters).toBeGreaterThan(1);
    expect(composer.inspect().retained).toBe(0);
    expect(composer.encounterStatus("returned")?.usedInExpressions).toBeGreaterThan(0);
  });

  it("executes selected local actions and continues return without witness messages", () => {
    const corpus = buildSharedCorpus({ sentences: Object.values(ACTION_DESCRIPTIONS).map(text => `${text}.`), lexicon: ["red", "blue"] });
    const runtime = new LocalCompositionRuntime({ corpus, checkpointPath: null, now: () => 1000 });
    try {
      const observed = new Set<string>();
      let lastReceipt = 0;
      for (let i = 0; i < 12000; i++) {
        const before = runtime.status().library.retained;
        runtime.advanceSteps(1);
        const receipt = runtime.eventsSince(lastReceipt).events.filter(event => event.kind === "action.receipt").at(-1);
        if (!receipt || receipt.sequence === lastReceipt || receipt.data?.status !== "completed") continue;
        lastReceipt = receipt.sequence;
        const action = receipt.data.action as { kind: string; targetId?: string };
        observed.add(action.kind);
        if (action.kind === "retain") expect(runtime.checkpoint().pattern.encounters.find(entry => entry.id === action.targetId)?.disposition).toBe("retained");
        if (action.kind === "release") expect(runtime.checkpoint().pattern.encounters.some(entry => entry.id === action.targetId)).toBe(false);
        if (["let-stand", "revise", "discard-draft", "focus"].includes(action.kind)) expect(runtime.status().library.retained).toBeLessThanOrEqual(before);
      }
      const checkpoint = runtime.checkpoint();
      const receipts = checkpoint.events.filter(event => event.kind === "action.receipt" && event.data?.status === "completed");
      expect(checkpoint.pattern.expressionSequence).toBeGreaterThan(0);
      expect(observed.size).toBeGreaterThan(1);
      expect(receipts.some(event => (event.data?.action as { targetId?: string }).targetId)).toBe(true);
      expect(receipts.every(event => event.data?.modelUsed === "none")).toBe(true);
      expect(checkpoint.inputs).toHaveLength(0);
      const keys = receipts.filter(event => (event.data?.action as { targetId?: string }).targetId).map(event => event.data?.operationKey);
      expect(new Set(keys).size).toBe(keys.length);
      expect(runtime.status().fault).toBeNull();
    } finally { runtime.stop(); }
  });
});
