import { describe, expect, it, vi } from "vitest";
import {
  THREE_BODY_CONFIG,
  createThreeBodyState,
  diagnoseThreeBody,
  stepThreeBody,
  type ThreeBodyState,
} from "../shared/neutral-three-body";

function evolve(state: ThreeBodyState, steps: number, dt: number = THREE_BODY_CONFIG.dt): ThreeBodyState {
  for (let i = 0; i < steps; i++) state = stepThreeBody(state, dt);
  return state;
}

function lineState(): ThreeBodyState {
  const state = createThreeBodyState();
  state.bodies.forEach((body, i) => {
    body.position = { x: i - 1, y: 0 };
    body.velocity = { x: 0, y: i === 1 ? -2 : 1 };
  });
  return state;
}

describe("neutral Newtonian three-body simulation", () => {
  it("starts centered, unit-mass and equilateral with equal influence and explicit unequal velocities", () => {
    const state = createThreeBodyState();
    const diagnostic = diagnoseThreeBody(state);
    expect(state.time).toBe(0);
    expect(state.steps).toBe(0);
    expect(state.bodies.map(body => body.id)).toEqual(["channel-0", "channel-1", "channel-2"]);
    expect(state.bodies.map(body => body.mass)).toEqual([1, 1, 1]);
    expect(state.bodies.map(body => body.velocity)).toEqual([
      { x: 0.35, y: -0.85 }, { x: 0.65, y: 0.95 }, { x: -1, y: -0.1 },
    ]);
    for (const distance of diagnostic.pairDistances) expect(distance).toBeCloseTo(1, 14);
    for (const influence of diagnostic.influences) expect(influence).toBeCloseTo(1 / 3, 14);
    expect(diagnostic.centerOfMass.x).toBeCloseTo(0, 14);
    expect(diagnostic.centerOfMass.y).toBeCloseTo(0, 14);
    expect(diagnostic.momentum.x).toBeCloseTo(0, 14);
    expect(diagnostic.momentum.y).toBeCloseTo(0, 14);
    expect(THREE_BODY_CONFIG.dt).toBe(0.001);
    expect(THREE_BODY_CONFIG.wallTimeScale).toBe(1);
  });

  it("allocates fresh initial states and purely steps deeply frozen input", () => {
    const state = createThreeBodyState();
    const snapshot = structuredClone(state);
    for (const body of state.bodies) {
      Object.freeze(body.position);
      Object.freeze(body.velocity);
      Object.freeze(body);
    }
    Object.freeze(state.bodies);
    Object.freeze(state);
    const next = stepThreeBody(state, THREE_BODY_CONFIG.dt);
    expect(state).toEqual(snapshot);
    expect(createThreeBodyState()).toEqual(snapshot);
    expect(next).not.toBe(state);
    next.bodies.forEach((body, i) => {
      expect(body).not.toBe(state.bodies[i]);
      expect(body.position).not.toBe(state.bodies[i].position);
      expect(body.velocity).not.toBe(state.bodies[i].velocity);
    });
  });

  it("matches an independently computed unsoftened velocity-Verlet step", () => {
    const state = lineState();
    state.bodies.forEach(body => { body.velocity = { x: 0, y: 0 }; });
    const dt = 0.01;
    const next = stepThreeBody(state, dt);
    // End bodies feel 1/1² + 1/2²; the center feels equal opposing forces.
    const endX = 1 - 0.5 * 1.25 * dt * dt;
    const nextAcceleration = 1.25 / (endX * endX);
    expect(next.bodies[0].position.x).toBeCloseTo(-endX, 14);
    expect(next.bodies[1].position.x).toBe(0);
    expect(next.bodies[2].position.x).toBeCloseTo(endX, 14);
    expect(next.bodies[0].velocity.x).toBeCloseTo(0.5 * (1.25 + nextAcceleration) * dt, 14);
    expect(next.bodies[2].velocity.x).toBeCloseTo(-next.bodies[0].velocity.x, 14);
    expect(next.bodies[1].velocity).toEqual({ x: 0, y: 0 });
    expect(next.bodies.map(body => body.position.y)).toEqual([0, 0, 0]);
  });

  it("diverges deterministically without randomness, mass transfers or equality resets", () => {
    const random = vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("Randomness forbidden"); });
    try {
      const middle = evolve(createThreeBodyState(), 500);
      const later = evolve(middle, 500);
      expect(later).toEqual(evolve(createThreeBodyState(), 1000));
      const earlyInfluence = diagnoseThreeBody(middle).influences;
      const lateInfluence = diagnoseThreeBody(later).influences;
      expect(Math.max(...earlyInfluence) - Math.min(...earlyInfluence)).toBeGreaterThan(0.01);
      expect(lateInfluence).not.toEqual(earlyInfluence);
      expect(Math.max(...lateInfluence) - Math.min(...lateInfluence)).toBeGreaterThan(0.01);
      expect(later.bodies.map(body => body.mass)).toEqual([1, 1, 1]);
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });

  it("advances simulation time and steps exactly once per requested fixed step", () => {
    const state = evolve(createThreeBodyState(), 1000, 0.0004);
    expect(state.steps).toBe(1000);
    expect(state.time).toBeCloseTo(0.4, 12);
    expect(stepThreeBody(state, 0.0004).steps).toBe(1001);
    expect(stepThreeBody(state, 0.0004).time).toBeCloseTo(0.4004, 12);
  });

  it("reports independently known diagnostics and permits influence above one half", () => {
    const diagnostic = diagnoseThreeBody(lineState());
    expect(diagnostic.pairDistances).toEqual([1, 2, 1]);
    expect(diagnostic.energy).toBeCloseTo(0.5, 14);
    expect(diagnostic.angularMomentum).toBe(0);
    expect(diagnostic.centerOfMass).toEqual({ x: 0, y: 0 });
    expect(diagnostic.momentum).toEqual({ x: 0, y: 0 });
    expect(diagnostic.influences[0]).toBeCloseTo(2 / 9, 14);
    expect(diagnostic.influences[1]).toBeCloseTo(5 / 9, 14);
    expect(diagnostic.influences[2]).toBeCloseTo(2 / 9, 14);
    expect(diagnostic.influences[1]).toBeGreaterThan(0.5);
    expect(diagnostic.influences.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 14);
  });

  it("uses a continuous geometry-only influence invariant under translation, rotation and scale", () => {
    const state = evolve(createThreeBodyState(), 400);
    const original = diagnoseThreeBody(state).influences;
    const transformed = structuredClone(state);
    for (const body of transformed.bodies) {
      const { x, y } = body.position;
      body.position = { x: 10 - 3 * y, y: -8 + 3 * x };
      body.velocity = { x: 100, y: -100 };
    }
    diagnoseThreeBody(transformed).influences.forEach((value, i) => expect(value).toBeCloseTo(original[i], 13));
    const nearby = structuredClone(state);
    nearby.bodies[0].position.x += 1e-8;
    diagnoseThreeBody(nearby).influences.forEach((value, i) => expect(Math.abs(value - original[i])).toBeLessThan(1e-7));
    expect(state.bodies.map(body => body.mass)).toEqual([1, 1, 1]);
  });

  it("approximately conserves energy, angular momentum and momentum over a long small-step trajectory", () => {
    let state = createThreeBodyState();
    const initial = diagnoseThreeBody(state);
    let maxRelativeEnergyError = 0;
    let maxMomentumError = 0;
    let maxAngularMomentumError = 0;
    let minimumDistance = Infinity;
    let maximumInfluence = 0;
    // 200,000 fixed steps = 20 nondimensional time units. Check the entire
    // sampled trajectory, not just a fortuitously accurate final energy.
    for (let i = 0; i < 200_000; i++) {
      state = stepThreeBody(state, 0.0001);
      const diagnostic = diagnoseThreeBody(state);
      maxRelativeEnergyError = Math.max(maxRelativeEnergyError, Math.abs((diagnostic.energy - initial.energy) / initial.energy));
      maxMomentumError = Math.max(maxMomentumError, Math.hypot(
        diagnostic.momentum.x - initial.momentum.x, diagnostic.momentum.y - initial.momentum.y,
      ));
      maxAngularMomentumError = Math.max(maxAngularMomentumError, Math.abs(diagnostic.angularMomentum - initial.angularMomentum));
      minimumDistance = Math.min(minimumDistance, ...diagnostic.pairDistances);
      maximumInfluence = Math.max(maximumInfluence, ...diagnostic.influences);
      expect(Number.isFinite(diagnostic.energy)).toBe(true);
    }
    expect(minimumDistance).toBeGreaterThan(0);
    expect(maximumInfluence).toBeGreaterThan(0.5);
    expect(maxRelativeEnergyError).toBeLessThan(0.0002);
    expect(maxMomentumError).toBeLessThan(1e-10);
    expect(maxAngularMomentumError).toBeLessThan(1e-10);
    expect(state.time).toBeCloseTo(20, 9);
    expect(state.steps).toBe(200_000);
  }, 20_000);

  it("keeps all diagnostics finite for an evolved state without mutating it", () => {
    const state = evolve(createThreeBodyState(), 3000);
    const snapshot = structuredClone(state);
    const d = diagnoseThreeBody(state);
    const values = [...d.pairDistances, ...d.influences, d.energy, d.angularMomentum,
      d.centerOfMass.x, d.centerOfMass.y, d.momentum.x, d.momentum.y];
    expect(values.every(Number.isFinite)).toBe(true);
    expect(state).toEqual(snapshot);
  });

  it("faults on an exact sampled collision instead of softening or inventing a trajectory", () => {
    const state = createThreeBodyState();
    state.bodies[1].position = { ...state.bodies[0].position };
    const snapshot = structuredClone(state);
    expect(() => diagnoseThreeBody(state)).toThrow(/exact collision/);
    expect(() => stepThreeBody(state, THREE_BODY_CONFIG.dt)).toThrow(/exact collision/);
    expect(state).toEqual(snapshot);
    const endpointCollision = lineState();
    endpointCollision.bodies.forEach((body, i) => {
      body.velocity = { x: i === 0 ? 0.375 : i === 2 ? -0.375 : 0, y: 0 };
    });
    // dt=1 puts all three updated positions exactly at the origin.
    expect(() => stepThreeBody(endpointCollision, 1)).toThrow(/exact collision/);
    // Underflow is also a fault, not a distance floor.
    state.bodies[0].position = { x: 0, y: 0 };
    state.bodies[1].position = { x: 1e-200, y: 0 };
    expect(() => diagnoseThreeBody(state)).toThrow(/distance underflow/);
  });

  it("rejects invalid timesteps, non-finite states and exhausted numerical clocks", () => {
    for (const dt of [0, -0.001, NaN, Infinity]) {
      expect(() => stepThreeBody(createThreeBodyState(), dt)).toThrow(RangeError);
    }
    const invalid = createThreeBodyState();
    invalid.bodies[0].position.x = NaN;
    expect(() => diagnoseThreeBody(invalid)).toThrow(/non-finite/);
    expect(() => stepThreeBody(invalid, 0.001)).toThrow(/non-finite/);
    const clock = createThreeBodyState();
    clock.time = 1e30;
    expect(() => stepThreeBody(clock, 0.001)).toThrow(/cannot advance/);
    clock.time = 0;
    clock.steps = Number.MAX_SAFE_INTEGER;
    expect(() => stepThreeBody(clock, 0.001)).toThrow(/cannot advance/);
    const mass = createThreeBodyState();
    mass.bodies[0].mass = 0;
    expect(() => diagnoseThreeBody(mass)).toThrow(/Mass must be positive/);
  });
});
