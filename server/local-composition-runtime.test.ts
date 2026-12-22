import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalCompositionRuntime } from "./local-composition-runtime";

const runtimes: LocalCompositionRuntime[] = [];
afterEach(() => { for (const runtime of runtimes.splice(0)) runtime.stop(); vi.useRealTimers(); });
function create(options: ConstructorParameters<typeof LocalCompositionRuntime>[0] = {}) { const runtime = new LocalCompositionRuntime({ now: () => 123_000, checkpointPath: null, ...options }); runtimes.push(runtime); return runtime; }

describe("local composition runtime", () => {
  it("readers never start or advance an instance", () => {
    const runtime = create();
    const before = runtime.checkpoint();
    for (let i = 0; i < 100; i++) { expect(runtime.status().running).toBe(false); runtime.eventsSince(0); }
    expect(runtime.checkpoint()).toEqual(before);
  });

  it("many observers leave the same trajectory and pattern as an unobserved runtime", () => {
    const observed = create(); const alone = create();
    for (let i = 0; i < 8; i++) {
      observed.advanceSteps(400); alone.advanceSteps(400);
      for (let j = 0; j < 20; j++) { observed.status(); observed.eventsSince(0); }
    }
    expect(observed.checkpoint()).toEqual(alone.checkpoint());
    expect(observed.status().simulationTime).toBeCloseTo(3.2, 10);
    expect(observed.status().integrationSteps).toBeGreaterThanOrEqual(6400);
  });

  it("literal witness text is encountered without perturbing physical motion", async () => {
    const runtime = create(); await runtime.start();
    const before = runtime.checkpoint().physics;
    const result = runtime.receiveInput("witness-hello", "hello world");
    expect(result.text).toBe("hello world");
    expect(result.encounteredAt).toBe(123_000);
    expect(runtime.checkpoint().physics).toEqual(before);
    const events = runtime.eventsSince().events;
    expect(events.some(e => e.kind === "input.received" && e.text === "hello world")).toBe(true);
    expect(events.some(e => e.kind === "input.encountered" && e.inputId === "witness-hello")).toBe(true);
  });

  it("unknown literal words remain available without forcing a reply or claiming understanding", async () => {
    const runtime = create(); await runtime.start();
    const result = runtime.receiveInput("unknown-input", "zzzzqvxyw987654");
    expect(result.outcome).toBe("pending");
    expect(result.reasonCode).toBeTruthy();
    expect(runtime.status().fault).toBeNull();
    expect(runtime.checkpoint().pattern.encounters.find(entry => entry.id === "unknown-input")?.text).toBe("zzzzqvxyw987654");
  });

  it("deduplicates transport retries and rejects reusing an id with different text", async () => {
    const runtime = create(); await runtime.start();
    const first = runtime.receiveInput("repeat-input", "water");
    const sequence = runtime.status().sequence;
    expect(runtime.receiveInput("repeat-input", "water")).toEqual(first);
    expect(runtime.status().sequence).toBe(sequence);
    expect(() => runtime.receiveInput("repeat-input", "fire")).toThrow();
  });

  it("rejects witness ids reserved for local material instead of logging a false encounter (Copilot PR #3)", async () => {
    const runtime = create(); await runtime.start();
    expect(() => runtime.receiveInput("local-expression:1", "hello")).toThrow(/collides with existing local material/);
    expect(runtime.eventsSince().events.some(e => e.kind === "input.received" && e.inputId === "local-expression:1")).toBe(false);
  });

  it("checkpoint replay preserves numerical and lexical continuation", () => {
    const first = create(); first.advanceSteps(5000);
    const checkpoint = first.checkpoint();
    const second = create(); second.restore(checkpoint);
    first.advanceSteps(1000); second.advanceSteps(1000);
    expect(second.checkpoint()).toEqual(first.checkpoint());
  });

  it("exports independent copies rather than live mutable engine references", () => {
    const runtime = create(); runtime.advanceSteps(1000);
    const snapshot = runtime.status(); snapshot.bodies[0].position.x = 999;
    snapshot.inputs.push({ id: "fake", text: "fake", receivedAt: 0, outcome: "reply" });
    expect(runtime.status().bodies[0].position.x).not.toBe(999);
    expect(runtime.status().inputs).toHaveLength(0);
  });

  it("continues without witness tabs and maintains a separate operational heartbeat", async () => {
    vi.useFakeTimers();
    let clock = 1000;
    const runtime = create({ now: () => clock }); await runtime.start();
    clock = 2000; await vi.advanceTimersByTimeAsync(1000);
    expect(runtime.status().integrationSteps).toBeGreaterThan(0);
    clock = 6000; await vi.advanceTimersByTimeAsync(5000);
    expect(runtime.status().observerSeenAt).toBe(6000);
    expect(runtime.status().running).toBe(true);
  });

  it("writes atomic lab-only checkpoints and restores on the same filesystem", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "composition-lab-test-"));
    try {
      const checkpointPath = path.join(dir, "state.json");
      const runtime = create({ checkpointPath }); await runtime.start();
      runtime.receiveInput("persisted-input", "water"); runtime.advanceSteps(2000);
      await runtime.flushPersistence();
      const saved = JSON.parse(await readFile(checkpointPath, "utf8"));
      expect(saved.version).toBe(1);
      const restored = create({ checkpointPath }); await restored.start();
      expect(restored.checkpoint().physics).toEqual(saved.physics);
      expect(restored.status().inputs[0].text).toBe("water");
      expect(restored.status().persistence.durability).toBe("same-filesystem-only");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});
