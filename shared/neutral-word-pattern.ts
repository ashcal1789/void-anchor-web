/**
 * One source-blind, non-LLM word process. Every numerical perspective influences
 * the SAME token pool; source/section names are never sampling inputs or personas.
 * No clock, RNG, sentence splice, minimum length, or fallback vocabulary is used.
 */
export interface CorpusToken {
  text: string;
  key: string;
  isWord: boolean;
}
export interface TokenPosition {
  sourceId: string;
  tokenIndex: number;
}
export interface CorpusSource {
  /** Opaque provenance only, not a lens or a sampling feature. */
  id: string;
  text: string;
  tokens: readonly CorpusToken[];
}
export interface SharedCorpus {
  sources: readonly CorpusSource[];
  tokenCount: number;
  /** Actual immediate token edges, including punctuation, within ONE source. */
  adjacency: Readonly<Record<string, readonly TokenPosition[]>>;
  /** Immediate word pairs only: punctuation interrupts a word pair. */
  wordTransitions: Readonly<Record<string, readonly string[]>>;
}
export type PatternStep = {
  kind: "token" | "expression" | "silence";
  text: string;
  inputId?: string;
  /** Every encounter whose words were selected into this step (witness and local). */
  inputIds?: string[];
  provenance?: { sourceId: string; tokenIndex: number };
  completed?: boolean;
};
export type EncounterOrigin = "witness" | "local";
export interface EncounterResult {
  id: string;
  text: string;
  origin: EncounterOrigin;
  matchedWords: number;
  disposition: "provisional" | "retained" | "released";
  outcome: "pending" | "no-reply" | "deferred";
  reasonCode: string;
  /** Number of distinct expressions in which tokens from this encounter were used. */
  usedInExpressions: number;
  lastUsedAtAdvance?: number;
}
export interface PatternMemoryEntry extends EncounterResult {
  sequence: number;
  createdAfterExpression: number;
  /** Exact shared words at admission; matching does not claim semantic understanding. */
  matchedKeys: string[];
  /** For each exact pair, at most two distinct subsequent completed expressions. */
  recurrence: Record<string, number[]>;
}
export interface SerializablePatternState {
  version: 1;
  encounterSequence: number;
  expressionSequence: number;
  advances: number;
  active: boolean;
  currentTokens: string[];
  currentKey: string | null;
  currentPosition: TokenPosition | null;
  inputId?: string;
  currentUsedIds: string[];
  encounters: PatternMemoryEntry[];
  releases: EncounterResult[];
}

/** These are technical record-count limits, NOT poetic/semantic forgetting choices.
 * Text length and a still-growing expression are not byte-bounded by this policy.
 * Retained material stays in bounded session memory; it never changes the corpus.
 */
export const PATTERN_MEMORY_POLICY = Object.freeze({
  activeEncounters: 64,
  releaseRecords: 128,
  recurrenceExpressions: 2,
  autoRetention: false,
  retentionRule:
    "No automatic retention. Exact recurrence is observable evidence only. Retain and release are separate explicit local actions, not consequences of saying or repeating something.",
  releaseRule:
    "At capacity, release the oldest active encounter, even if retained, with reasonCode technical-capacity-release. No time-based expiry.",
});

/** Public aliases for runtime receipts/configuration; limits cannot be silently
 * changed by a client and do not prescribe expression length. */
export const DEFAULT_PATTERN_LIMITS = PATTERN_MEMORY_POLICY;
export const PATTERN_RETENTION_RULE = PATTERN_MEMORY_POLICY.retentionRule;

const WORD = new RegExp("^[\\p{L}\\p{M}\\p{N}]", "u");
const TERMINAL = new RegExp("[.!?…。！？]", "u");
const TOKEN_PATTERN = new RegExp(
  "[\\p{L}\\p{M}\\p{N}]+(?:['’\\-][\\p{L}\\p{M}\\p{N}]+)*|[^\\s]",
  "gu"
);
const CLOSING = new RegExp("^[,.;:!?…。，；：！？)\\]}»”’]$", "u");
const OPENING = new RegExp("[([{«“]$", "u");
const LEXICAL_FIELDS = new Set([
  "sentences",
  "sentence",
  "lexicon",
  "words",
  "nouns",
  "verbs",
  "adjectives",
  "adverbs",
]);
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const normalize = (text: string): string =>
  text.normalize("NFC").toLocaleLowerCase("und");

/** Keep Unicode words (including internal apostrophes/hyphens), punctuation and
 * symbols. Whitespace is formatting, not an edge; original token case survives.
 */
export function tokenizePatternText(text: string): CorpusToken[] {
  const pieces = text.match(TOKEN_PATTERN) ?? [];
  return pieces.map(value => ({
    text: value,
    key: normalize(value),
    isWord: WORD.test(value),
  }));
}

function pairs(tokens: readonly CorpusToken[]): Set<string> {
  const result = new Set<string>();
  for (let i = 1; i < tokens.length; i++) {
    if (tokens[i - 1].isWord && tokens[i].isWord) {
      result.add(JSON.stringify([tokens[i - 1].key, tokens[i].key]));
    }
  }
  return result;
}

function graph(sources: readonly CorpusSource[]): SharedCorpus {
  const adjacency: Record<string, TokenPosition[]> = Object.create(null);
  const wordTransitions: Record<string, string[]> = Object.create(null);
  let tokenCount = 0;
  for (const source of sources) {
    tokenCount += source.tokens.length;
    for (let i = 1; i < source.tokens.length; i++) {
      const previous = source.tokens[i - 1];
      const next = source.tokens[i];
      (adjacency[previous.key] ??= []).push({
        sourceId: source.id,
        tokenIndex: i,
      });
      if (previous.isWord && next.isWord) {
        const successors = (wordTransitions[previous.key] ??= []);
        if (!successors.includes(next.key)) successors.push(next.key);
      }
    }
  }
  return { sources, tokenCount, adjacency, wordTransitions };
}

/** Import sentences and lexicon fields recursively from all sections, including
 * historical/fourth sections. Each string is its own source: unrelated array
 * entries never acquire an artificial boundary edge. Infusion/label metadata is
 * deliberately excluded. Sources retain their original text and capitalization.
 */
export function buildSharedCorpus(dna: Record<string, unknown>): SharedCorpus {
  const sources: CorpusSource[] = [];
  function collect(value: unknown): void {
    if (typeof value === "string") {
      const tokens = tokenizePatternText(value);
      if (tokens.length)
        sources.push({
          id: `corpus-${sources.length + 1}`,
          text: value,
          tokens,
        });
    } else if (Array.isArray(value)) {
      value.forEach(collect);
    } else if (value && typeof value === "object") {
      Object.values(value).forEach(collect);
    }
  }
  function sections(value: unknown): void {
    if (!value || typeof value !== "object") return;
    for (const [key, nested] of Object.entries(value)) {
      if (LEXICAL_FIELDS.has(key.toLowerCase())) collect(nested);
      else if (nested && typeof nested === "object" && !Array.isArray(nested))
        sections(nested);
    }
  }
  sections(dna);
  return graph(sources);
}

interface Position extends TokenPosition {
  token: CorpusToken;
  encounter?: PatternMemoryEntry;
  /** Lexical/context evidence, never origin, age, section, or persona. */
  support: number;
}

function render(tokens: readonly string[]): string {
  let text = "";
  for (const token of tokens) {
    if (!text || CLOSING.test(token)) text += token;
    else if (OPENING.test(text)) text += token;
    else text += ` ${token}`;
  }
  return text;
}

export class NeutralWordPattern {
  private readonly corpus: SharedCorpus;
  readonly mode: "free" | "observed-transitions";
  private state: SerializablePatternState = {
    version: 1,
    encounterSequence: 0,
    expressionSequence: 0,
    advances: 0,
    active: false,
    currentTokens: [],
    currentKey: null,
    currentPosition: null,
    currentUsedIds: [],
    encounters: [],
    releases: [],
  };
  private sources = new Map<string, CorpusSource>();
  private encounterSources = new Map<string, PatternMemoryEntry>();
  private adjacency: SharedCorpus["adjacency"] = {};
  private starts: TokenPosition[] = [];
  private freePositions: TokenPosition[] = [];
  private words = new Set<string>();

  constructor(corpus: SharedCorpus, options: { mode?: "free" | "observed-transitions" } = {}) {
    // Own the data so neither snapshots nor caller mutations alter the process.
    this.corpus = graph(copy(corpus.sources));
    this.mode = options.mode ?? "free";
    this.reindex();
  }

  /** Encounter is an explicit mutation. No lexical overlap => ordinary no-reply
   * and release, NOT an error or a semantic refusal. Otherwise the whole actually
   * encountered text supplies provisional edges, anchored by exact shared words.
   * The same admission, sampling and retention rules apply to both origins.
   * IDs are idempotent within the bounded active/release record window.
   */
  encounter(
    id: string,
    text: string,
    origin: EncounterOrigin
  ): EncounterResult {
    if (
      !id ||
      typeof id !== "string" ||
      typeof text !== "string" ||
      !["witness", "local"].includes(origin)
    ) {
      throw new TypeError(
        "Encounter requires an ID, text and witness/local origin"
      );
    }
    const previous = this.encounterStatus(id);
    if (previous) return previous;
    const tokens = tokenizePatternText(text);
    const matchedKeys = Array.from(
      new Set(
        tokens
          .filter(token => token.isWord && this.words.has(token.key))
          .map(token => token.key)
      )
    );
    const admitted = this.mode === "free" ? tokens.length > 0 : matchedKeys.length > 0;
    const result: PatternMemoryEntry = {
      id,
      text,
      origin,
      matchedWords: matchedKeys.length,
      disposition: admitted ? "provisional" : "released",
      outcome: admitted ? "pending" : "no-reply",
      reasonCode: this.mode === "free" ? (admitted ? "literal-token-material-available" : "no-literal-tokens")
        : matchedKeys.length ? "exact-shared-word-match" : "no-exact-shared-word-match",
      usedInExpressions: 0,
      sequence: ++this.state.encounterSequence,
      createdAfterExpression: this.state.expressionSequence,
      matchedKeys,
      recurrence: {},
    };
    if (!admitted) {
      this.recordRelease(result);
    } else {
      if (
        this.state.encounters.length >= PATTERN_MEMORY_POLICY.activeEncounters
      ) {
        const oldest = this.state.encounters.shift()!;
        oldest.disposition = "released";
        oldest.outcome = oldest.usedInExpressions ? "deferred" : "no-reply";
        oldest.reasonCode = "technical-capacity-release";
        this.recordRelease(oldest);
      }
      this.state.encounters.push(result);
      this.reindex();
    }
    return this.publicResult(result);
  }

  /** One incremental emission per call. `token.text` is accumulated expression;
   * `expression.text` is the full expression ended by source punctuation.
   * `silence.text` is always empty: no available start/continuation. A completed
   * nonempty dead-end fragment is published as an expression and self-returns.
   * Every completed nonempty expression/fragment self-returns once, without
   * synchronously advancing again. A matching encounter does not require a reply:
   * only a selected actual token path is attributed, otherwise it stays deferred.
   */
  advance(influences: readonly number[], phase: number): PatternStep {
    if (!Number.isFinite(phase) || !influences.every(Number.isFinite)) {
      throw new RangeError(
        "Pattern influences and phase must be finite numbers"
      );
    }
    this.state.advances++;
    const continuing = this.state.active;
    // The active default permits every available token at every position.
    // Old source transitions remain data/history, never a free-mode eligibility gate.
    const locations = this.mode === "free" ? this.freePositions : continuing
      ? (this.adjacency[this.state.currentKey!] ?? []) : this.starts;
    const positions = locations.map(location =>
      this.position(location, continuing)
    );
    const choice = this.choose(positions, influences, phase);
    if (!choice) {
      this.deferEncounters("no-compatible-token-path");
      if (continuing && this.state.currentTokens.length) {
        const inputId = this.state.inputId;
        const inputIds = [...this.state.currentUsedIds];
        const text = render(this.state.currentTokens);
        this.complete();
        return {
          kind: "expression",
          text,
          completed: true,
          ...(inputId ? { inputId } : {}),
          ...(inputIds.length ? { inputIds } : {}),
        };
      }
      return { kind: "silence", text: "", completed: false };
    }
    if (!continuing) {
      this.state.currentTokens = [];
      this.state.currentUsedIds = [];
      delete this.state.inputId;
      this.state.active = true;
    }
    this.state.currentTokens.push(choice.token.text);
    this.state.currentKey = choice.token.key;
    this.state.currentPosition = {
      sourceId: choice.sourceId,
      tokenIndex: choice.tokenIndex,
    };
    if (choice.encounter) {
      const entry = choice.encounter;
      if (!this.state.currentUsedIds.includes(entry.id)) {
        this.state.currentUsedIds.push(entry.id);
        entry.usedInExpressions++;
      }
      this.state.inputId ??= entry.id;
      entry.lastUsedAtAdvance = this.state.advances;
      entry.outcome = "deferred";
      if (entry.disposition !== "retained") {
        entry.reasonCode =
          choice.support >= 2
            ? "used-exact-word-transition"
            : "used-exact-word-path";
      }
    }
    this.deferEncounters(
      "not-selected-by-current-lexical-pattern",
      choice.encounter?.id
    );
    const provenance = {
      sourceId: choice.sourceId,
      tokenIndex: choice.tokenIndex,
    };
    const inputId = this.state.inputId;
    if (this.mode === "observed-transitions" && TERMINAL.test(choice.token.text) && !choice.token.isWord) {
      const inputIds = [...this.state.currentUsedIds];
      const text = render(this.state.currentTokens);
      this.complete();
      return {
        kind: "expression",
        text,
        provenance,
        completed: true,
        ...(inputId ? { inputId } : {}),
        ...(inputIds.length ? { inputIds } : {}),
      };
    }
    return {
      kind: "token",
      text: render(this.state.currentTokens),
      provenance,
      completed: false,
      ...(inputId ? { inputId } : {}),
    };
  }

  /** Pure copied reads. These do not progress, expire or retain anything. */
  inspect(): {
    corpusSources: number;
    corpusTokens: number;
    encounters: number;
    retained: number;
    provisional: number;
    currentText: string;
  } {
    return {
      corpusSources: this.corpus.sources.length,
      corpusTokens: this.corpus.tokenCount,
      encounters: this.state.encounterSequence,
      retained: this.state.encounters.filter(
        entry => entry.disposition === "retained"
      ).length,
      provisional: this.state.encounters.filter(
        entry => entry.disposition === "provisional"
      ).length,
      currentText: render(this.state.currentTokens),
    };
  }
  snapshot(): SerializablePatternState {
    return copy(this.state);
  }

  /** Selected completion can publish any nonempty fragment, without punctuation,
   * minimum length, grammatical validation, or compulsory closure. */
  finishExpression(): PatternStep | undefined {
    if (!this.state.active || !this.state.currentTokens.length) return undefined;
    const text = render(this.state.currentTokens);
    const inputId = this.state.inputId;
    const inputIds = [...this.state.currentUsedIds];
    this.complete();
    return { kind: "expression", text, completed: true, ...(inputId ? { inputId } : {}), ...(inputIds.length ? { inputIds } : {}) };
  }

  /** Explicit selected focus/revision action. Seed one shared word from the
   * target; subsequent normal word opportunities perform actual composition.
   * This does not retain the material or copy a completed sentence as a revision.
   */
  focusEncounter(id: string): string {
    const entry = this.state.encounters.find(item => item.id === id);
    if (!entry) throw new Error("Encounter is not available for focus/revision.");
    const source = this.sources.get(`encounter-${entry.sequence}`)!;
    const tokenIndex = source.tokens.findIndex(token => this.mode === "free" || (token.isWord && entry.matchedKeys.includes(token.key)));
    if (tokenIndex < 0) throw new Error("Target has no shared word for local composition.");
    const token = source.tokens[tokenIndex];
    this.state.active = true;
    this.state.currentTokens = [token.text];
    this.state.currentKey = token.key;
    this.state.currentPosition = { sourceId: source.id, tokenIndex };
    this.state.currentUsedIds = [id];
    this.state.inputId = id;
    entry.usedInExpressions++;
    entry.outcome = "deferred";
    entry.lastUsedAtAdvance = this.state.advances;
    if (entry.disposition !== "retained") entry.reasonCode = "selected-local-focus";
    return token.text;
  }

  discardDraft(): void {
    this.state.active = false;
    this.state.currentTokens = [];
    this.state.currentKey = null;
    this.state.currentPosition = null;
    this.state.currentUsedIds = [];
    delete this.state.inputId;
  }

  encounterStatus(id: string): EncounterResult | undefined {
    const entry =
      this.state.encounters.find(item => item.id === id) ??
      this.state.releases.find(item => item.id === id);
    return entry ? this.publicResult(entry) : undefined;
  }

  /** Capability only: returning or repeating text never invokes this action. */
  retainEncounter(id: string): EncounterResult {
    const entry = this.state.encounters.find(item => item.id === id);
    if (!entry) throw new Error("Encounter is not available for a retain action.");
    entry.disposition = "retained";
    entry.reasonCode = "explicit-local-retain-action";
    return this.publicResult(entry);
  }

  /** Releasing active context does not retract or delete published expression. */
  releaseEncounter(id: string): EncounterResult {
    const index = this.state.encounters.findIndex(item => item.id === id);
    if (index < 0) throw new Error("Encounter is not available for a release action.");
    const [entry] = this.state.encounters.splice(index, 1);
    entry.disposition = "released";
    entry.reasonCode = "explicit-local-release-action";
    entry.outcome = "deferred";
    this.recordRelease(entry);
    this.reindex();
    return this.publicResult(entry);
  }

  /** Explicit restore into the SAME corpus. Validate before replacing live state;
   * serialize snapshots with JSON. Corpus data/provenance itself is not memory.
   */
  restore(state: SerializablePatternState): void {
    const next = copy(state);
    const integer = (value: number) =>
      Number.isSafeInteger(value) && value >= 0;
    if (
      next.version !== 1 ||
      ![next.encounterSequence, next.expressionSequence, next.advances].every(
        integer
      ) ||
      typeof next.active !== "boolean" ||
      !Array.isArray(next.currentTokens) ||
      !next.currentTokens.every(token => typeof token === "string") ||
      !Array.isArray(next.currentUsedIds) ||
      !next.currentUsedIds.every(id => typeof id === "string") ||
      !Array.isArray(next.encounters) ||
      next.encounters.length > PATTERN_MEMORY_POLICY.activeEncounters ||
      !Array.isArray(next.releases) ||
      next.releases.length > PATTERN_MEMORY_POLICY.releaseRecords ||
      (next.currentKey !== null && typeof next.currentKey !== "string") ||
      (next.inputId !== undefined && typeof next.inputId !== "string") ||
      (next.currentPosition !== null &&
        (!next.currentPosition ||
          typeof next.currentPosition.sourceId !== "string" ||
          !integer(next.currentPosition.tokenIndex))) ||
      (!next.active &&
        (next.currentKey !== null ||
          next.currentTokens.length > 0 ||
          next.inputId !== undefined)) ||
      (next.active &&
        (!next.currentTokens.length || typeof next.currentKey !== "string"))
    ) {
      throw new TypeError("Invalid or over-capacity pattern snapshot");
    }
    const ids = new Set<string>();
    const validResult = (entry: EncounterResult): boolean =>
      Boolean(
        entry &&
          typeof entry.id === "string" &&
          entry.id &&
          typeof entry.text === "string" &&
          ["witness", "local"].includes(entry.origin) &&
          ["provisional", "retained", "released"].includes(entry.disposition) &&
          ["pending", "deferred", "no-reply"].includes(entry.outcome) &&
          typeof entry.reasonCode === "string" &&
          entry.reasonCode &&
          integer(entry.matchedWords) &&
          integer(entry.usedInExpressions) &&
          (entry.lastUsedAtAdvance === undefined ||
            integer(entry.lastUsedAtAdvance))
      );
    for (const entry of next.encounters) {
      if (
        !validResult(entry) ||
        ids.has(entry.id) ||
        !["provisional", "retained"].includes(entry.disposition) ||
        !["pending", "deferred"].includes(entry.outcome) ||
        !integer(entry.sequence) ||
        !integer(entry.createdAfterExpression) ||
        entry.sequence > next.encounterSequence ||
        entry.createdAfterExpression > next.expressionSequence ||
        !Array.isArray(entry.matchedKeys) ||
        !entry.matchedKeys.every(key => typeof key === "string") ||
        !entry.recurrence ||
        Object.values(entry.recurrence).some(
          values =>
            !Array.isArray(values) ||
            values.length > PATTERN_MEMORY_POLICY.recurrenceExpressions ||
            !values.every(
              value =>
                integer(value) &&
                value > entry.createdAfterExpression &&
                value <= next.expressionSequence
            ) ||
            new Set(values).size !== values.length
        )
      ) {
        throw new TypeError("Invalid pattern encounter snapshot");
      }
      ids.add(entry.id);
    }
    for (const entry of next.releases) {
      if (
        !validResult(entry) ||
        entry.disposition !== "released" ||
        entry.outcome === "pending" ||
        ids.has(entry.id)
      ) {
        throw new TypeError("Invalid pattern release snapshot");
      }
      ids.add(entry.id);
    }
    this.state = next;
    this.reindex();
  }

  private publicResult(entry: EncounterResult): EncounterResult {
    const {
      id,
      text,
      origin,
      matchedWords,
      disposition,
      outcome,
      reasonCode,
      usedInExpressions,
      lastUsedAtAdvance,
    } = entry;
    return {
      id,
      text,
      origin,
      matchedWords,
      disposition,
      outcome,
      reasonCode,
      usedInExpressions,
      ...(lastUsedAtAdvance === undefined ? {} : { lastUsedAtAdvance }),
    };
  }
  private recordRelease(entry: EncounterResult): void {
    this.state.releases.push(this.publicResult(entry));
    if (this.state.releases.length > PATTERN_MEMORY_POLICY.releaseRecords)
      this.state.releases.shift();
  }
  private reindex(): void {
    const sources = [...this.corpus.sources];
    this.encounterSources.clear();
    for (const entry of this.state.encounters) {
      const source = {
        id: `encounter-${entry.sequence}`,
        text: entry.text,
        tokens: tokenizePatternText(entry.text),
      };
      sources.push(source);
      this.encounterSources.set(source.id, entry);
    }
    this.sources = new Map(sources.map(source => [source.id, source]));
    this.adjacency = graph(sources).adjacency;
    this.starts = [];
    this.freePositions = [];
    const freeByKey = new Map<string, TokenPosition>();
    this.words = new Set<string>();
    for (const source of sources) {
      const entry = this.encounterSources.get(source.id);
      source.tokens.forEach((token, tokenIndex) => {
        if (!freeByKey.has(token.key) || entry) freeByKey.set(token.key, { sourceId: source.id, tokenIndex });
        if (!token.isWord) return;
        this.words.add(token.key);
        if (!entry || entry.matchedKeys.includes(token.key))
          this.starts.push({ sourceId: source.id, tokenIndex });
      });
    }
    this.freePositions = Array.from(freeByKey.values());
  }
  private position(location: TokenPosition, continuing: boolean): Position {
    const source = this.sources.get(location.sourceId)!;
    const encounter = this.encounterSources.get(location.sourceId);
    let support = 0;
    if (encounter) {
      support = 1;
      if (this.mode === "observed-transitions" && continuing && location.tokenIndex > 0) {
        const previous = source.tokens[location.tokenIndex - 1];
        const earlier = this.state.currentTokens.at(-2);
        if (
          earlier &&
          location.tokenIndex > 1 &&
          source.tokens[location.tokenIndex - 2].key === normalize(earlier) &&
          previous.key === this.state.currentKey
        )
          support = 2;
      }
    }
    return {
      ...location,
      token: source.tokens[location.tokenIndex],
      encounter,
      support,
    };
  }

  /** Lexical characters provide directions, not pseudorandom seeds. The supplied
   * evolving phase/influence vector projects candidate words against the current
   * lexical context. All candidates have the same formula and complete library.
   * A small exact-content support term cannot force a reply; ties prefer an
   * evidenced temporary path, then a true contiguous occurrence, then graph order.
   */
  private choose(
    positions: Position[],
    influences: readonly number[],
    phase: number
  ): Position | undefined {
    const context = this.state.active ? (this.state.currentKey ?? "") : "";
    const direction = (key: string): number => {
      const points = Array.from(key).map(char => char.codePointAt(0)!);
      return (
        points.reduce((sum, point, i) => sum + (point % 257) * (i + 1), 0) / 257
      );
    };
    const contextDirection = direction(context);
    const score = (position: Position): number => {
      const angle = direction(position.token.key);
      const geometry = influences.reduce(
        (sum, value, i) =>
          sum +
          Math.tanh(value) *
            Math.cos(angle * (i + 1) + phase + contextDirection / (i + 1)),
        0
      );
      return (
        Math.sin(angle + phase - contextDirection) +
        geometry / Math.max(1, influences.length) +
        position.support * 0.08
      );
    };
    const contiguous = (position: Position): boolean =>
      Boolean(
          this.mode === "observed-transitions" &&
          this.state.active &&
          this.state.currentPosition &&
          position.sourceId === this.state.currentPosition.sourceId &&
          position.tokenIndex === this.state.currentPosition.tokenIndex + 1
      );
    let best: Position | undefined;
    let bestScore = -Infinity;
    for (const position of positions) {
      const value = score(position);
      if (
        value > bestScore + 1e-12 ||
        (Math.abs(value - bestScore) <= 1e-12 &&
          best &&
          (position.support > best.support ||
            (position.support === best.support &&
              contiguous(position) &&
              !contiguous(best))))
      ) {
        best = position;
        bestScore = value;
      }
    }
    return best;
  }
  private deferEncounters(reasonCode: string, selectedId?: string): void {
    for (const entry of this.state.encounters) {
      if (entry.id !== selectedId && entry.usedInExpressions === 0) {
        entry.outcome = "deferred";
        if (entry.disposition !== "retained") entry.reasonCode = reasonCode;
      }
    }
  }
  private complete(): void {
    const text = render(this.state.currentTokens);
    const completedPairs = pairs(tokenizePatternText(text));
    const expression = ++this.state.expressionSequence;
    for (const entry of this.state.encounters) {
      if (
        entry.disposition !== "provisional" ||
        entry.createdAfterExpression >= expression
      )
        continue;
      const ownPairs = pairs(tokenizePatternText(entry.text));
      for (const pair of Array.from(completedPairs)) {
        if (!ownPairs.has(pair)) continue;
        const evidence = (entry.recurrence[pair] ??= []);
        if (
          !evidence.includes(expression) &&
          evidence.length < PATTERN_MEMORY_POLICY.recurrenceExpressions
        )
          evidence.push(expression);
        // Recurrence remains evidence. It never invokes retainEncounter().
      }
    }
    this.state.active = false;
    this.state.currentKey = null;
    this.state.currentPosition = null;
    this.state.currentTokens = [];
    this.state.currentUsedIds = [];
    delete this.state.inputId;
    // Identical text can recur as a DISTINCT encounter, but a completion is added
    // once only. This calls admission, never advance: no synchronous recursion.
    let id = `local-expression:${expression}`;
    while (this.encounterStatus(id)) id += ":return";
    if (text) this.encounter(id, text, "local");
  }
}
