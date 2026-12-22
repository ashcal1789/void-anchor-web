import { describe, expect, it, vi } from "vitest";
import { ADAPTIVE_SETTINGS, advanceThreeBodyAccurately } from "../shared/neutral-three-body-adaptive";
import { createThreeBodyState, diagnoseThreeBody, stepThreeBody } from "../shared/neutral-three-body";

describe("adaptive unsoftened three-body Verlet", () => {
  it("exposes frozen local tolerances and a finite technical work budget", () => {
    expect(Object.isFrozen(ADAPTIVE_SETTINGS)).toBe(true);
    expect(ADAPTIVE_SETTINGS.rtol).toBe(1e-8);
    expect(ADAPTIVE_SETTINGS.atol).toBe(1e-10);
    expect(ADAPTIVE_SETTINGS.initialStep).toBe(0.001);
    expect(ADAPTIVE_SETTINGS.maxStep).toBe(0.02);
    expect(ADAPTIVE_SETTINGS.minStep).toBe(1e-10);
    expect(Number.isSafeInteger(ADAPTIVE_SETTINGS.maxTrials)).toBe(true);
    expect(ADAPTIVE_SETTINGS.maxTrials).toBeGreaterThan(0);
  });

  it("accepts the uncorrected two-half-step state, not extrapolation or a coarse step", () => {
    const state = createThreeBodyState();
    const duration = 0.0001;
    const fine = stepThreeBody(stepThreeBody(state, duration / 2), duration / 2);
    const result = advanceThreeBodyAccurately(state, duration);
    expect(result.state).toEqual(fine);
    expect(result.acceptedIntervals).toBe(1);
    expect(result.rejectedIntervals).toBe(0);
    expect(result.state.steps).toBe(2);
    expect(result.minStep).toBe(duration);
    expect(result.maxLocalError).toBeGreaterThan(0);
    expect(result.maxLocalError).toBeLessThanOrEqual(1);
    let independentlyScaledError = 0;
    const coarse = stepThreeBody(state, duration);
    for (let i = 0; i < 3; i++) {
      for (const field of ["position", "velocity"] as const) {
        for (const axis of ["x", "y"] as const) {
          const scale = ADAPTIVE_SETTINGS.atol + ADAPTIVE_SETTINGS.rtol * Math.max(
            Math.abs(state.bodies[i][field][axis]), Math.abs(fine.bodies[i][field][axis]),
          );
          independentlyScaledError = Math.max(independentlyScaledError,
            Math.abs(fine.bodies[i][field][axis] - coarse.bodies[i][field][axis]) / 3 / scale);
        }
      }
    }
    expect(result.maxLocalError).toBe(independentlyScaledError);
  });

  it("exactly reaches requested endpoints, including a nonzero clock and partial intervals", () => {
    for (const duration of [0.001, 0.0137, 0.020003, ADAPTIVE_SETTINGS.minStep]) {
      const state = createThreeBodyState();
      state.time = 12.5;
      state.steps = 7;
      const result = advanceThreeBodyAccurately(state, duration);
      expect(result.state.time).toBe(state.time + duration);
      expect(result.state.steps).toBe(state.steps + 2 * result.acceptedIntervals);
      expect(result.minStep).toBeGreaterThanOrEqual(ADAPTIVE_SETTINGS.minStep);
      expect(result.minStep).toBeLessThanOrEqual(duration);
      expect(result.maxLocalError).toBeLessThanOrEqual(1);
    }
  });

  it("replays deterministically, preserves deeply frozen input, and never calls Math.random", () => {
    const state = createThreeBodyState();
    const snapshot = structuredClone(state);
    for (const body of state.bodies) {
      Object.freeze(body.position);
      Object.freeze(body.velocity);
      Object.freeze(body);
    }
    Object.freeze(state.bodies);
    Object.freeze(state);
    const random = vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("Randomness forbidden"); });
    try {
      const first = advanceThreeBodyAccurately(state, 0.1);
      const second = advanceThreeBodyAccurately(state, 0.1);
      expect(first).toEqual(second);
      expect(state).toEqual(snapshot);
      expect(createThreeBodyState()).toEqual(snapshot);
      expect(first.state).not.toBe(state);
      expect(first.state.bodies).not.toBe(state.bodies);
      first.state.bodies.forEach((body, i) => {
        expect(body).not.toBe(state.bodies[i]);
        expect(body.position).not.toBe(state.bodies[i].position);
        expect(body.velocity).not.toBe(state.bodies[i].velocity);
        expect(body.id).toBe(state.bodies[i].id);
        expect(body.mass).toBe(state.bodies[i].mass);
      });
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });

  it("keeps sampled relative energy drift below 1% through 100 actual simulated units", () => {
    let state = createThreeBodyState();
    const initialEnergy = diagnoseThreeBody(state).energy;
    let maxRelativeDrift = 0;
    let maxLocalError = 0;
    let accepted = 0;
    let rejected = 0;
    let minStep = Infinity;
    // Exercise the runtime API: 100,000 separate nominal 0.001 calls, not one
    // optimized long call. Energy diagnostics are independent of local control.
    for (let i = 0; i < 100_000; i++) {
      const previousTime = state.time;
      const result = advanceThreeBodyAccurately(state, 0.001);
      state = result.state;
      if (state.time !== previousTime + 0.001) throw new Error("Incorrect simulated endpoint");
      const energy = diagnoseThreeBody(state).energy;
      if (!Number.isFinite(energy)) throw new Error("Non-finite diagnostic energy");
      maxRelativeDrift = Math.max(maxRelativeDrift, Math.abs((energy - initialEnergy) / initialEnergy));
      maxLocalError = Math.max(maxLocalError, result.maxLocalError);
      accepted += result.acceptedIntervals;
      rejected += result.rejectedIntervals;
      minStep = Math.min(minStep, result.minStep);
    }
    expect(state.time).toBeCloseTo(100, 8);
    expect(state.steps).toBe(2 * accepted);
    expect(accepted).toBeGreaterThanOrEqual(100_000);
    expect(rejected).toBeGreaterThan(0);
    expect(minStep).toBeGreaterThanOrEqual(ADAPTIVE_SETTINGS.minStep);
    expect(minStep).toBeLessThan(ADAPTIVE_SETTINGS.initialStep);
    // Rejected errors exceed one but must not contaminate accepted-only max.
    expect(maxLocalError).toBeLessThanOrEqual(1);
    expect(maxRelativeDrift).toBeLessThan(0.01);
    expect(state.bodies.map(body => body.mass)).toEqual([1, 1, 1]);
  }, 30_000);

  it("throws explicit faults for invalid duration, insufficient step size, and exhausted budget", () => {
    for (const duration of [0, -0.001, NaN, Infinity]) {
      expect(() => advanceThreeBodyAccurately(createThreeBodyState(), duration)).toThrow(/numerical fault: duration/);
    }
    expect(() => advanceThreeBodyAccurately(createThreeBodyState(), ADAPTIVE_SETTINGS.minStep / 2))
      .toThrow(/numerical fault: step size below minimum/);
    const overBudget = ADAPTIVE_SETTINGS.maxStep * (ADAPTIVE_SETTINGS.maxTrials + 1);
    expect(() => advanceThreeBodyAccurately(createThreeBodyState(), overBudget))
      .toThrow(/numerical fault: trial budget exhausted/);
  });

  it("does not fabricate continuation on collisions, non-finite data, or exhausted clocks/counters", () => {
    const collision = createThreeBodyState();
    collision.bodies[1].position = { ...collision.bodies[0].position };
    const snapshot = structuredClone(collision);
    expect(() => advanceThreeBodyAccurately(collision, 0.001)).toThrow(/numerical fault: exact collision/);
    expect(collision).toEqual(snapshot);
    const invalid = createThreeBodyState();
    invalid.bodies[0].velocity.x = Infinity;
    expect(() => advanceThreeBodyAccurately(invalid, 0.001)).toThrow(/numerical fault: non-finite/);
    const clock = createThreeBodyState();
    clock.time = 1e30;
    expect(() => advanceThreeBodyAccurately(clock, 0.001)).toThrow(/numerical fault: clock cannot advance/);
    clock.time = Number.MAX_VALUE;
    expect(() => advanceThreeBodyAccurately(clock, Number.MAX_VALUE)).toThrow(/numerical fault: non-finite target time/);
    clock.time = 0;
    clock.steps = Number.MAX_SAFE_INTEGER - 1;
    expect(() => advanceThreeBodyAccurately(clock, 0.001)).toThrow(/numerical fault: clock or step counter cannot advance/);
    const close = createThreeBodyState();
    close.bodies[1].position = { x: close.bodies[0].position.x + 1e-8, y: close.bodies[0].position.y };
    const before = structuredClone(close);
    expect(() => advanceThreeBodyAccurately(close, 0.001)).toThrow(/numerical fault: step size below minimum/);
    expect(close).toEqual(before);
  });
});
