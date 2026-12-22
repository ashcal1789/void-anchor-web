import { randomUUID } from "node:crypto";
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import dna from "../client/src/lib/dna_final.json";
import {
  createThreeBodyState, diagnoseThreeBody, THREE_BODY_CONFIG,
  type ThreeBodyState,
} from "../shared/neutral-three-body";
import {
  buildSharedCorpus, NeutralWordPattern, PATTERN_MEMORY_POLICY, type SerializablePatternState, type SharedCorpus, type PatternStep,
} from "../shared/neutral-word-pattern";
import { advanceThreeBodyAccurately, ADAPTIVE_SETTINGS } from "../shared/neutral-three-body-adaptive";
import { LocalPatternActionSelector, LOCAL_ACTION_POLICY, actionOperationKey, type LocalActionCandidate } from "../shared/local-pattern-actions";

/** Engineering/coupling settings, not expressive requirements or physical laws. */
export const LAB_SETTINGS = Object.freeze({
  schedulerMs: 50,
  maxStepsPerCallback: 120,
  influenceChangePerWord: 0.012,
  maxBufferedEvents: 2000,
  maxEventsPerRead: 250,
  maxTrackedInputs: 128,
  inputTransportCharacters: 20_000,
  observerMs: 5000,
  maxRelativeEnergyDrift: 0.01,
});

export type LabEvent = {
  sequence: number;
  at: number;
  kind: "runtime" | "input.received" | "input.encountered" | "input.outcome" | "token" | "expression" | "silence" | "memory" | "action.selected" | "action.receipt" | "revision";
  text?: string;
  inputId?: string;
  data?: Record<string, unknown>;
};
export type LocalDraft = { id: string; revision: number; text: string; materialId: string; closed: boolean; state: "provisional" | "revising" | "let-stand" | "discarded" };
export type InputStatus = {
  id: string;
  text: string;
  receivedAt: number;
  encounteredAt?: number;
  outcome: "pending" | "no-reply" | "deferred" | "reply";
  reasonCode?: string;
};
export type LabCheckpoint = {
  version: 1;
  physics: ThreeBodyState;
  pattern: SerializablePatternState;
  eventSequence: number;
  events: LabEvent[];
  inputs: InputStatus[];
  influenceTravel: number;
  lastInfluences: number[];
  actionState?: { draft: LocalDraft | null; revisionSource: LocalDraft | null; completedOperations: string[]; acceptedIntervals: number; rejectedIntervals: number };
};
export type LabRuntimeOptions = {
  now?: () => number;
  checkpointPath?: string | null;
  onDiagnostic?: (message: string) => void;
  corpus?: SharedCorpus;
};

export class LocalCompositionRuntime {
  readonly runtimeId = `composition-${randomUUID()}`;
  private physics = createThreeBodyState();
  private readonly composer: NeutralWordPattern;
  private readonly selector: LocalPatternActionSelector;
  private readonly now: () => number;
  private readonly checkpointPath: string | null;
  private readonly diagnostic: (message: string) => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private observer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private ready = false;
  private fault: string | null = null;
  private sequence = 0;
  private events: LabEvent[] = [];
  private inputs = new Map<string, InputStatus>();
  private lastStepAt: number | null = null;
  private observerSeenAt: number | null = null;
  private nextStepDueAt: number | null = null;
  private lastExpressionAt: number | null = null;
  private lastWallAt = 0;
  private wallRemainder = 0;
  private influenceTravel = 0;
  private lastInfluences = [...diagnoseThreeBody(this.physics).influences];
  private currentText = "";
  private readonly referenceEnergy = diagnoseThreeBody(createThreeBodyState()).energy;
  private maximumRelativeEnergyDrift = 0;
  private persistence: "disabled" | "loading" | "same-filesystem" | "failed" = "disabled";
  private persistenceError: string | null = null;
  private savePromise: Promise<void> = Promise.resolve();
  private saveQueued = false;
  private draft: LocalDraft | null = null;
  private revisionSource: LocalDraft | null = null;
  private completedOperations = new Set<string>();
  private acceptedIntervals = 0;
  private rejectedIntervals = 0;

  constructor(options: LabRuntimeOptions = {}) {
    const corpus = options.corpus ?? buildSharedCorpus(dna);
    this.composer = new NeutralWordPattern(corpus);
    this.selector = new LocalPatternActionSelector(corpus);
    this.now = options.now ?? Date.now;
    this.checkpointPath = options.checkpointPath ?? null;
    this.diagnostic = options.onDiagnostic ?? (() => undefined);
    this.persistence = this.checkpointPath ? "loading" : "disabled";
  }

  /** Only the server lifecycle calls start. Read endpoints never call it. */
  async start(): Promise<void> {
    if (this.running || this.ready) return;
    this.ready = true;
    await this.load();
    if (this.fault) return;
    this.running = true;
    this.lastWallAt = this.now();
    this.observerSeenAt = this.now();
    this.append("runtime", undefined, undefined, { state: "started", restoredSteps: this.physics.steps, modelUsed: "none", solver: "adaptive-verlet-step-doubling-v1", checkpoint: this.checkpointPath });
    this.queueSave();
    this.schedule();
    this.observer = setInterval(() => { this.observerSeenAt = this.now(); }, LAB_SETTINGS.observerMs);
    this.observer.unref?.();
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    if (this.observer) clearInterval(this.observer);
    this.timer = null;
    this.observer = null;
    this.nextStepDueAt = null;
    this.append("runtime", undefined, undefined, { state: "stopped" });
  }

  /** Pure copy: no simulation, selection, memory, clock mutation, or startup. */
  status() {
    const diagnostic = diagnoseThreeBody(this.physics);
    return structuredClone({
      runtimeId: this.runtimeId,
      running: this.running,
      ready: this.ready,
      fault: this.fault,
      observerSeenAt: this.observerSeenAt,
      lastStepAt: this.lastStepAt,
      nextStepDueAt: this.nextStepDueAt,
      lastExpressionAt: this.lastExpressionAt,
      currentText: this.currentText,
      sequence: this.sequence,
      simulationTime: this.physics.time,
      integrationSteps: this.physics.steps,
      dynamics: diagnostic,
      numericalAccuracy: { referenceEnergy: this.referenceEnergy, maximumRelativeEnergyDrift: this.maximumRelativeEnergyDrift, tolerance: LAB_SETTINGS.maxRelativeEnergyDrift, solver: "adaptive-verlet-step-doubling-v1", acceptedIntervals: this.acceptedIntervals, rejectedIntervals: this.rejectedIntervals, localTolerances: ADAPTIVE_SETTINGS },
      bodies: this.physics.bodies,
      library: this.composer.inspect(),
      inputs: Array.from(this.inputs.values()),
      memoryPolicy: PATTERN_MEMORY_POLICY,
      actionPolicy: LOCAL_ACTION_POLICY,
      draft: this.draft,
      samplingPolicy: "Free shared-token pool at every position. No required source adjacency, grammatical form, minimum length, or coherence. Authored character-angle and geometric/context scoring with encounter support 0.08. Optional selected fragment completion. Not semantic understanding.",
      persistence: { state: this.persistence, error: this.persistenceError, durability: "same-filesystem-only" },
      settings: LAB_SETTINGS,
      physicalSettings: THREE_BODY_CONFIG,
      modelUsed: "none" as const,
      scope: "isolated-laboratory" as const,
    });
  }

  eventsSince(after = 0) {
    const oldest = this.events[0]?.sequence ?? this.sequence + 1;
    const page = this.events.filter(event => event.sequence > after).slice(0, LAB_SETTINGS.maxEventsPerRead);
    return structuredClone({
      runtimeId: this.runtimeId,
      events: page,
      oldestAvailableSequence: oldest,
      latestSequence: this.sequence,
      nextSequence: page.at(-1)?.sequence ?? after,
      gap: after < oldest - 1,
      hasMore: (page.at(-1)?.sequence ?? after) < this.sequence,
    });
  }

  receiveInput(id: string, text: string): InputStatus {
    if (!this.running) throw new Error("Laboratory runtime is not running; input was not offered.");
    if (!text.trim() || text.length > LAB_SETTINGS.inputTransportCharacters) throw new Error("Input exceeds the declared transport boundary or is empty.");
    const existing = this.inputs.get(id);
    if (existing) {
      if (existing.text !== text) throw new Error("Input identifier already belongs to different text.");
      return structuredClone(existing);
    }
    // "local-expression:N" identifiers belong to locally published material; a
    // witness id that collides would be logged as encountered without admitting
    // its words (the composer returns the existing local receipt instead).
    if (id.startsWith("local-expression:") || this.composer.encounterStatus(id)) {
      throw new Error("Input identifier collides with existing local material.");
    }
    const received: InputStatus = { id, text, receivedAt: this.now(), outcome: "pending" };
    this.inputs.set(id, received);
    this.append("input.received", text, id);
    const encounter = this.composer.encounter(id, text, "witness");
    received.encounteredAt = this.now();
    received.outcome = encounter.outcome;
    received.reasonCode = encounter.reasonCode;
    this.append("input.encountered", text, id, { matchedWords: encounter.matchedWords, disposition: encounter.disposition });
    if (encounter.outcome !== "pending") this.append("input.outcome", undefined, id, { outcome: encounter.outcome, reasonCode: encounter.reasonCode });
    if (this.inputs.size > LAB_SETTINGS.maxTrackedInputs) {
      const oldest = this.inputs.keys().next().value;
      if (oldest) this.inputs.delete(oldest);
      this.append("runtime", undefined, undefined, { state: "input-status-buffer-evicted", reason: "technical-capacity", capacity: LAB_SETTINGS.maxTrackedInputs });
    }
    this.queueSave();
    return structuredClone(received);
  }

  /** Explicit engine work; deterministic under the same physics and encounters. */
  advanceSteps(count: number): void {
    for (let index = 0; index < count; index++) {
      const numerical = advanceThreeBodyAccurately(this.physics, THREE_BODY_CONFIG.dt);
      this.physics = numerical.state;
      this.acceptedIntervals += numerical.acceptedIntervals;
      this.rejectedIntervals += numerical.rejectedIntervals;
      const diagnostic = diagnoseThreeBody(this.physics);
      this.verifyEnergy(diagnostic.energy);
      const influences = diagnostic.influences;
      this.influenceTravel += influences.reduce((sum, value, i) => sum + Math.abs(value - this.lastInfluences[i]), 0);
      this.lastInfluences = [...influences];
      this.lastStepAt = this.now();
      if (this.influenceTravel >= LAB_SETTINGS.influenceChangePerWord) {
        this.influenceTravel -= LAB_SETTINGS.influenceChangePerWord;
        const angles = this.physics.bodies.map(body => Math.atan2(body.position.y - diagnostic.centerOfMass.y, body.position.x - diagnostic.centerOfMass.x));
        if (!this.offerAction(influences, angles)) this.advanceWords(influences);
      }
    }
  }

  checkpoint(): LabCheckpoint {
    return structuredClone({
      version: 1,
      physics: this.physics,
      pattern: this.composer.snapshot(),
      eventSequence: this.sequence,
      events: this.events,
      inputs: Array.from(this.inputs.values()),
      influenceTravel: this.influenceTravel,
      lastInfluences: this.lastInfluences,
      actionState: { draft: this.draft, revisionSource: this.revisionSource, completedOperations: Array.from(this.completedOperations), acceptedIntervals: this.acceptedIntervals, rejectedIntervals: this.rejectedIntervals },
    });
  }

  /** Explicit recovery, never invoked by a witness read. */
  restore(checkpoint: LabCheckpoint): void {
    if (checkpoint.version !== 1 || !Array.isArray(checkpoint.events) || !Array.isArray(checkpoint.inputs) || checkpoint.physics?.bodies?.length !== 3) throw new Error("Unsupported or incomplete laboratory checkpoint.");
    const copy = structuredClone(checkpoint);
    this.verifyEnergy(diagnoseThreeBody(copy.physics).energy);
    this.composer.restore(copy.pattern);
    this.physics = copy.physics;
    this.sequence = copy.eventSequence;
    this.events = copy.events.slice(-LAB_SETTINGS.maxBufferedEvents);
    this.inputs = new Map(copy.inputs.slice(-LAB_SETTINGS.maxTrackedInputs).map(input => [input.id, input]));
    this.influenceTravel = copy.influenceTravel;
    this.lastInfluences = copy.lastInfluences;
    this.currentText = this.composer.inspect().currentText;
    this.draft = copy.actionState?.draft ?? null;
    this.revisionSource = copy.actionState?.revisionSource ?? null;
    this.completedOperations = new Set(copy.actionState?.completedOperations ?? []);
    this.acceptedIntervals = copy.actionState?.acceptedIntervals ?? 0;
    this.rejectedIntervals = copy.actionState?.rejectedIntervals ?? 0;
  }

  async flushPersistence(): Promise<void> { await this.savePromise; }

  private verifyEnergy(energy: number): void {
    const drift = Math.abs(energy - this.referenceEnergy) / Math.max(Math.abs(this.referenceEnergy), Number.EPSILON);
    this.maximumRelativeEnergyDrift = Math.max(this.maximumRelativeEnergyDrift, drift);
    if (drift > LAB_SETTINGS.maxRelativeEnergyDrift) throw new Error(`Numerical accuracy limit exceeded: relative energy drift ${drift}. Trajectory stopped; no balance correction applied.`);
  }

  private advanceWords(influences: readonly number[]): void {
    const before = this.composer.inspect();
    this.recordPatternOutput(this.composer.advance(influences, this.physics.time), before);
  }

  private recordPatternOutput(output: PatternStep, before: ReturnType<NeutralWordPattern["inspect"]>): void {
    this.currentText = output.text;
    this.append(output.kind, output.text, output.inputId, { completed: output.completed ?? output.kind === "expression", provenance: output.provenance, simulationTime: this.physics.time });
    if (output.kind === "expression") {
      this.lastExpressionAt = this.now();
      const snapshot = this.composer.snapshot();
      const returned = snapshot.encounters.find(entry => entry.createdAfterExpression === snapshot.expressionSequence && entry.origin === "local");
      if (returned) {
        const source = this.revisionSource;
        this.draft = { id: source?.id ?? returned.id, revision: source ? source.revision + 1 : 0, text: output.text, materialId: returned.id, closed: false, state: "provisional" };
        if (source) this.append("revision", output.text, undefined, { draftId: source.id, previousRevision: source.revision, revision: this.draft.revision, materialId: returned.id, disposition: "provisional", modelUsed: "none" });
        this.revisionSource = null;
      }
      // Every witness input whose words appear in the published expression is
      // answered, not only the encounter that happened to start it.
      const repliedIds = new Set(output.inputIds ?? (output.inputId ? [output.inputId] : []));
      for (const repliedId of Array.from(repliedIds)) {
        const input = this.inputs.get(repliedId);
        if (input && input.outcome !== "reply") {
          input.outcome = "reply";
          input.reasonCode = "lexical-continuation-published";
          this.append("input.outcome", undefined, input.id, { outcome: "reply", reasonCode: input.reasonCode });
        }
      }
    }
    for (const input of Array.from(this.inputs.values())) {
      if (input.outcome === "reply" || input.outcome === "no-reply") continue;
      const encounter = this.composer.encounterStatus(input.id);
      if (!encounter) {
        // The composer evicted this encounter at its technical capacity; report
        // that release instead of leaving the input pending with a stale reason.
        if (input.reasonCode !== "technical-capacity-release") {
          input.outcome = "no-reply";
          input.reasonCode = "technical-capacity-release";
          this.append("input.outcome", undefined, input.id, { outcome: "no-reply", reasonCode: input.reasonCode, technical: true });
        }
        continue;
      }
      if (input.outcome !== encounter.outcome || input.reasonCode !== encounter.reasonCode) {
        input.outcome = encounter.outcome;
        input.reasonCode = encounter.reasonCode;
        if (encounter.outcome !== "pending") this.append("input.outcome", undefined, input.id, { outcome: encounter.outcome, reasonCode: encounter.reasonCode });
      }
    }
    if (output.kind === "silence" && output.inputId) {
      const input = this.inputs.get(output.inputId);
      if (input) {
        input.outcome = "no-reply";
        input.reasonCode = "no-available-word-transition";
        this.append("input.outcome", undefined, input.id, { outcome: "no-reply", reasonCode: input.reasonCode });
      }
    }
    const after = this.composer.inspect();
    if (after.retained !== before.retained || after.provisional !== before.provisional) this.append("memory", undefined, undefined, { retained: after.retained, provisional: after.provisional, rule: "provisional-return-and-explicit-actions-only" });
    this.queueSave();
  }

  /** One frame per geometric opportunity, never called by observation or receipts.
   * Returning true consumes only this word opportunity, not physical time.
   */
  private offerAction(influences: readonly number[], angles: readonly number[]): boolean {
    const pattern = this.composer.inspect().currentText || this.draft?.text || this.currentText;
    const candidates: LocalActionCandidate[] = [
      { kind: "continue", text: "" }, { kind: "silence", text: "" }, { kind: "leave-undecided", text: "" },
    ];
    const idle = !this.composer.snapshot().active;
    const snapshot = this.composer.snapshot();
    const openId = `open-draft:${snapshot.expressionSequence + 1}`;
    if (!idle) {
      candidates.push({ kind: "let-stand", targetId: openId, revision: snapshot.advances, text: pattern });
      candidates.push({ kind: "discard-draft", targetId: openId, revision: snapshot.advances, text: pattern });
    }
    for (const material of this.composer.snapshot().encounters) {
      if (idle && !this.revisionSource) candidates.push({ kind: "focus", targetId: material.id, text: material.text });
      if (material.disposition === "provisional") candidates.push({ kind: "retain", targetId: material.id, text: material.text });
      if (this.revisionSource?.materialId !== material.id) candidates.push({ kind: "release", targetId: material.id, text: material.text });
    }
    if (this.draft && !this.draft.closed && !this.revisionSource) {
      for (const kind of ["let-stand", "discard-draft", ...(idle && this.composer.encounterStatus(this.draft.materialId)?.disposition !== "released" ? ["revise"] : [])] as LocalActionCandidate["kind"][]) {
        candidates.push({ kind, targetId: this.draft.id, revision: this.draft.revision, text: this.draft.text });
      }
    }
    const available = candidates.filter(candidate => !candidate.targetId || !this.completedOperations.has(actionOperationKey(candidate)));
    const decision = this.selector.compare(pattern, available, influences, angles);
    this.append("action.selected", undefined, undefined, { outcome: decision.outcome, reasonCode: decision.reasonCode, selected: decision.selected, scores: decision.scores, policyVersion: LOCAL_ACTION_POLICY.version, simulationTime: this.physics.time });
    if (!decision.selected) return false;
    const action = decision.selected;
    const key = actionOperationKey(action);
    try {
      let returnedText: string | undefined;
      let effects: string[] = [];
      if (action.targetId === openId && (action.kind === "let-stand" || action.kind === "discard-draft")) {
        if (idle || action.revision !== snapshot.advances) throw new Error("Stale open fragment");
        if (action.kind === "let-stand") {
          const before = this.composer.inspect();
          const output = this.composer.finishExpression();
          if (!output) throw new Error("No open fragment to publish");
          this.recordPatternOutput(output, before);
          returnedText = output.text;
          if (this.draft) { this.draft.closed = true; this.draft.state = "let-stand"; }
          effects = ["selected nonempty fragment published and provisionally returned; no grammatical closure required", "no retention"];
        } else {
          this.composer.discardDraft();
          this.revisionSource = null;
          this.currentText = "";
          effects = ["open fragment removed from active composition; prior displayed events unchanged", "memory unchanged"];
        }
      } else if (action.kind === "focus") {
        returnedText = this.composer.focusEncounter(action.targetId!);
        this.currentText = returnedText;
        effects = ["selected material seeded the continuing local writer", "no retention"];
      } else if (action.kind === "revise") {
        if (!this.draft || this.draft.id !== action.targetId || this.draft.revision !== action.revision || this.draft.closed) throw new Error("Stale draft revision");
        this.revisionSource = structuredClone(this.draft);
        returnedText = this.composer.focusEncounter(this.draft.materialId);
        this.draft.closed = true;
        this.draft.state = "revising";
        this.currentText = returnedText;
        effects = ["local word revision started; later word opportunities complete it", "no retention"];
      } else if (action.kind === "let-stand" || action.kind === "discard-draft") {
        if (!this.draft || this.draft.id !== action.targetId || this.draft.revision !== action.revision || this.draft.closed) throw new Error("Stale draft revision");
        this.draft.closed = true;
        this.draft.state = action.kind === "let-stand" ? "let-stand" : "discarded";
        if (action.kind === "discard-draft") this.draft = null;
        effects = [action.kind === "let-stand" ? "revision opportunity closed; text unchanged" : "active revision draft removed; published transcript unchanged", "memory unchanged"];
      } else if (action.kind === "retain" || action.kind === "release") {
        const result = action.kind === "retain" ? this.composer.retainEncounter(action.targetId!) : this.composer.releaseEncounter(action.targetId!);
        effects = [`material disposition: ${result.disposition}`, "published transcript unchanged"];
        this.append("memory", undefined, action.targetId, { action: action.kind, disposition: result.disposition, rule: "explicit-selected-local-action", modelUsed: "none" });
      } else if (action.kind === "silence") effects = ["no word emitted at this opportunity; physical motion continues"];
      else if (action.kind === "leave-undecided") effects = ["ordinary local composition continues without a new target action"];
      else effects = ["ordinary local composition continues"];
      if (action.targetId) {
        this.completedOperations.add(key);
        if (this.completedOperations.size > 256) this.completedOperations.delete(this.completedOperations.values().next().value!);
      }
      this.append("action.receipt", returnedText, undefined, { operationKey: key, action, status: "completed", effects, modelUsed: "none" });
      this.queueSave();
      return action.targetId === openId || ["silence", "focus", "revise"].includes(action.kind);
    } catch (error) {
      this.append("action.receipt", undefined, undefined, { operationKey: key, action, status: "failed", error: error instanceof Error ? error.message : "Unknown local action fault", modelUsed: "none" });
      return false;
    }
  }

  private schedule(): void {
    if (!this.running) return;
    this.nextStepDueAt = this.now() + LAB_SETTINGS.schedulerMs;
    this.timer = setTimeout(() => {
      if (!this.running) return;
      const now = this.now();
      this.wallRemainder += Math.max(0, now - this.lastWallAt) / 1000 * THREE_BODY_CONFIG.wallTimeScale;
      this.lastWallAt = now;
      const steps = Math.min(LAB_SETTINGS.maxStepsPerCallback, Math.floor(this.wallRemainder / THREE_BODY_CONFIG.dt));
      try {
        this.advanceSteps(steps);
        this.wallRemainder -= steps * THREE_BODY_CONFIG.dt;
      } catch (error) {
        this.fault = error instanceof Error ? error.message : "Unknown numerical fault";
        this.append("runtime", undefined, undefined, { state: "fault", error: this.fault });
        this.stop();
        return;
      }
      this.schedule();
    }, LAB_SETTINGS.schedulerMs);
    this.timer.unref?.();
  }

  private append(kind: LabEvent["kind"], text?: string, inputId?: string, data?: Record<string, unknown>): void {
    this.events.push({ sequence: ++this.sequence, at: this.now(), kind, ...(text === undefined ? {} : { text }), ...(inputId ? { inputId } : {}), ...(data ? { data } : {}) });
    if (this.events.length > LAB_SETTINGS.maxBufferedEvents) this.events.splice(0, this.events.length - LAB_SETTINGS.maxBufferedEvents);
  }

  private async load(): Promise<void> {
    if (!this.checkpointPath) return;
    try {
      this.restore(JSON.parse(await readFile(this.checkpointPath, "utf8")) as LabCheckpoint);
      this.persistence = "same-filesystem";
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.persistence = "same-filesystem";
      } else {
        this.persistence = "failed";
        this.persistenceError = error instanceof Error ? error.message : "Checkpoint could not be loaded";
        this.fault = this.persistenceError;
        this.diagnostic(this.persistenceError);
      }
    }
  }

  private queueSave(): void {
    if (!this.checkpointPath || this.saveQueued || this.persistence === "failed") return;
    this.saveQueued = true;
    this.savePromise = this.savePromise.then(async () => {
      this.saveQueued = false;
      const snapshot = JSON.stringify(this.checkpoint());
      const target = this.checkpointPath!;
      try {
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(`${target}.tmp`, snapshot + "\n", "utf8");
        await rename(`${target}.tmp`, target);
        this.persistence = "same-filesystem";
      } catch (error) {
        this.persistence = "failed";
        this.persistenceError = error instanceof Error ? error.message : "Checkpoint save failed";
        this.diagnostic(this.persistenceError);
      }
    });
  }
}

export const localCompositionRuntime = new LocalCompositionRuntime({
  // The invalid fixed-step experiment remains untouched at state.json.
  checkpointPath: path.resolve(process.cwd(), ".local-composition-lab/adaptive-state-v1.json"),
  onDiagnostic: message => console.error("[Composition laboratory]", message),
});
