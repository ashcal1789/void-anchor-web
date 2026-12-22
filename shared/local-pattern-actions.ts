import { tokenizePatternText, type SharedCorpus } from "./neutral-word-pattern";

export type LocalActionKind = "continue" | "silence" | "leave-undecided" | "focus" | "revise" | "let-stand" | "discard-draft" | "retain" | "release";
export type LocalActionCandidate = {
  kind: LocalActionKind;
  targetId?: string;
  revision?: number;
  text: string;
};
export type LocalActionDecision = {
  outcome: "selected" | "unresolved";
  selected?: LocalActionCandidate;
  scores: { operationKey: string; kind: LocalActionKind; score: number; representedWords: number }[];
  reasonCode: string;
};
type Vector = Map<number, number>;

/** Builder-authored descriptions are inspectable interface material, not identity prompts. */
export const ACTION_DESCRIPTIONS: Record<LocalActionKind, string> = Object.freeze({
  continue: "continue with the current words",
  silence: "remain silent at this opportunity",
  "leave-undecided": "leave this question open",
  focus: "look again at these words",
  revise: "write these words another way",
  "let-stand": "let these words stand as they are",
  "discard-draft": "put this draft aside",
  retain: "keep these words in memory",
  release: "release these words from memory",
});
export const LOCAL_ACTION_POLICY = Object.freeze({
  version: "local-corpus-actions-v1",
  representation: "Sorted shared-corpus word coordinates; each word has a self-coordinate and observed immediate word-neighbor counts. Text vectors sum those rows and normalize. No external embedding or model.",
  comparison: "Rotate the current text vector in consecutive coordinate pairs by each body's center-of-mass angle; sum influence-weighted cosine comparisons against description plus target text. Same formula for every candidate.",
  unresolved: "No represented current words, no candidates, or scores tied within 1e-12 leave the action unresolved; ordinary local composition continues.",
  timing: "One comparison per existing geometric word opportunity. A selected silence skips only that word opportunity. No forced duration or retry-until-answer.",
  memory: "Only a selected retain action retains. Revision, publication, focus, and let-stand do not retain. Release removes active context, not transcript history.",
  descriptions: ACTION_DESCRIPTIONS,
});

export function actionOperationKey(candidate: LocalActionCandidate): string {
  return JSON.stringify([candidate.kind, candidate.targetId ?? null, candidate.revision ?? 0]);
}
function normalize(vector: Vector): Vector {
  const length = Math.sqrt(Array.from(vector.values()).reduce((sum, value) => sum + value * value, 0));
  return length ? new Map(Array.from(vector, ([key, value]) => [key, value / length])) : vector;
}

/** Sparse lexical/co-occurrence comparison. The coordinate order, self-coordinate,
 * descriptions and rotation are authored prototype choices, NOT a semantic law.
 * Witness/local provenance and historical lens labels are never scoring inputs.
 */
export class LocalPatternActionSelector {
  private readonly rows = new Map<string, Vector>();
  private readonly cache = new Map<string, { vector: Vector; representedWords: number }>();

  constructor(corpus: SharedCorpus) {
    const words = Array.from(new Set(corpus.sources.flatMap(source => source.tokens.filter(token => token.isWord).map(token => token.key)))).sort();
    const indices = new Map(words.map((word, index) => [word, index]));
    for (const word of words) this.rows.set(word, new Map([[indices.get(word)!, 1]]));
    for (const source of corpus.sources) {
      for (let i = 1; i < source.tokens.length; i++) {
        const a = source.tokens[i - 1]; const b = source.tokens[i];
        if (!a.isWord || !b.isWord) continue;
        const rowA = this.rows.get(a.key)!; const rowB = this.rows.get(b.key)!;
        const ia = indices.get(a.key)!; const ib = indices.get(b.key)!;
        rowA.set(ib, (rowA.get(ib) ?? 0) + 1);
        rowB.set(ia, (rowB.get(ia) ?? 0) + 1);
      }
    }
  }

  private represent(text: string): { vector: Vector; representedWords: number } {
    const cached = this.cache.get(text);
    if (cached) return cached;
    const vector: Vector = new Map();
    let representedWords = 0;
    for (const token of tokenizePatternText(text)) {
      if (!token.isWord) continue;
      const row = this.rows.get(token.key);
      if (!row) continue;
      representedWords++;
      for (const [index, value] of Array.from(row)) vector.set(index, (vector.get(index) ?? 0) + value);
    }
    const result = { vector: normalize(vector), representedWords };
    // Technical cache only. Eviction changes work cost, never the representation.
    if (this.cache.size >= 512) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(text, result);
    return result;
  }

  compare(text: string, candidates: readonly LocalActionCandidate[], influences: readonly number[], angles: readonly number[]): LocalActionDecision {
    if (influences.length !== 3 || angles.length !== 3 || ![...influences, ...angles].every(Number.isFinite)) throw new RangeError("Action comparison requires three finite influences and angles.");
    const current = this.represent(text);
    if (!current.representedWords || !candidates.length) return { outcome: "unresolved", scores: [], reasonCode: "no-represented-pattern-or-candidates" };
    const rotated = angles.map(angle => {
      const vector: Vector = new Map();
      const cosine = Math.cos(angle); const sine = Math.sin(angle);
      for (const [index, value] of Array.from(current.vector)) {
        const paired = index % 2 === 0 ? index + 1 : index - 1;
        vector.set(index, (vector.get(index) ?? 0) + value * cosine);
        vector.set(paired, (vector.get(paired) ?? 0) + value * (index % 2 === 0 ? sine : -sine));
      }
      return vector;
    });
    const scores = candidates.map(candidate => {
      const target = this.represent(`${ACTION_DESCRIPTIONS[candidate.kind]} ${candidate.text}`);
      const score = rotated.reduce((sum, vector, i) => {
        let dot = 0;
        for (const [index, value] of Array.from(target.vector)) dot += value * (vector.get(index) ?? 0);
        return sum + influences[i] * dot;
      }, 0);
      return { operationKey: actionOperationKey(candidate), kind: candidate.kind, score, representedWords: target.representedWords };
    });
    const represented = scores.map((score, index) => ({ ...score, index })).filter(score => score.representedWords > 0);
    const highest = Math.max(...represented.map(score => score.score));
    const winners = represented.filter(score => Math.abs(score.score - highest) <= 1e-12);
    if (winners.length !== 1) return { outcome: "unresolved", scores, reasonCode: "no-unique-represented-candidate" };
    return { outcome: "selected", selected: { ...candidates[winners[0].index] }, scores, reasonCode: "current-corpus-pattern-comparison" };
  }
}
