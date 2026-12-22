export type Vec2 = { x: number; y: number };
export type BodyState = {
  id: "channel-0" | "channel-1" | "channel-2";
  mass: number;
  position: Vec2;
  velocity: Vec2;
};
export type ThreeBodyState = {
  time: number;
  steps: number;
  bodies: [BodyState, BodyState, BodyState];
};

/** Nondimensional units: G = 1, initial masses = 1, initial side length = 1.
 * dt is the recommended numerical step, not a claim of encounter accuracy.
 * The wall-time conversion is a unit convention, not a behavioral tempo.
 * Callers accumulate wall time and take fixed steps; no state rebalancing occurs.
 */
export const THREE_BODY_CONFIG = Object.freeze({
  gravitationalConstant: 1,
  dt: 0.001,
  wallTimeScale: 1,
});

/** Centered equilateral geometry; all initial pair distances are one.
 * Explicit unequal velocities break symmetry, with zero total initial momentum
 * up to floating-point roundoff. No noise, role identity, or symmetry restoration.
 * This initial configuration has no collision; future encounters are not excluded.
 */
export function createThreeBodyState(): ThreeBodyState {
  const h = Math.sqrt(3) / 6;
  return {
    time: 0,
    steps: 0,
    bodies: [
      { id: "channel-0", mass: 1, position: { x: -0.5, y: -h }, velocity: { x: 0.35, y: -0.85 } },
      { id: "channel-1", mass: 1, position: { x: 0.5, y: -h }, velocity: { x: 0.65, y: 0.95 } },
      { id: "channel-2", mass: 1, position: { x: 0, y: 2 * h }, velocity: { x: -1, y: -0.1 } },
    ],
  };
}

function requireFinite(...values: number[]): void {
  if (values.some(value => !Number.isFinite(value))) {
    throw new RangeError("Three-body numerical fault: non-finite value");
  }
}

function validate(state: ThreeBodyState): void {
  requireFinite(state.time);
  if (!Number.isSafeInteger(state.steps) || state.steps < 0 || state.bodies.length !== 3) {
    throw new RangeError("Invalid three-body state");
  }
  for (const body of state.bodies) {
    requireFinite(body.mass, body.position.x, body.position.y, body.velocity.x, body.velocity.y);
    if (body.mass <= 0) throw new RangeError("Mass must be positive");
  }
}

type Pair = { i: number; j: number; dx: number; dy: number; r: number; r2: number };
/** Pair order is (0,1), (0,2), (1,2). No softening or distance floor. */
function pairs(bodies: ThreeBodyState["bodies"]): Pair[] {
  const result: Pair[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = i + 1; j < 3; j++) {
      const dx = bodies[j].position.x - bodies[i].position.x;
      const dy = bodies[j].position.y - bodies[i].position.y;
      const r = Math.hypot(dx, dy);
      if (r === 0) {
        throw new RangeError(`Three-body numerical fault: exact collision (${i},${j})`);
      }
      const r2 = r * r;
      requireFinite(dx, dy, r, r2);
      if (r2 === 0) throw new RangeError("Three-body numerical fault: distance underflow");
      result.push({ i, j, dx, dy, r, r2 });
    }
  }
  return result;
}

function accelerations(bodies: ThreeBodyState["bodies"]): [Vec2, Vec2, Vec2] {
  const a: [Vec2, Vec2, Vec2] = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
  for (const { i, j, dx, dy, r, r2 } of pairs(bodies)) {
    const gx = THREE_BODY_CONFIG.gravitationalConstant * (dx / r) / r2;
    const gy = THREE_BODY_CONFIG.gravitationalConstant * (dy / r) / r2;
    a[i].x += bodies[j].mass * gx;
    a[i].y += bodies[j].mass * gy;
    a[j].x -= bodies[i].mass * gx;
    a[j].y -= bodies[i].mass * gy;
  }
  for (const value of a) requireFinite(value.x, value.y);
  return a;
}

/** Pure velocity-Verlet: x' = x + v dt + a dt²/2; v' = v + (a + a') dt/2.
 * Use one constant dt across a trajectory. Close approaches may require a new
 * run at smaller fixed dt: this function neither conceals error nor clamps forces.
 * An exact sampled collision is a numerical fault, not a fabricated continuation.
 * Finite-step integration cannot guarantee detecting a collision between samples.
 */
export function stepThreeBody(state: ThreeBodyState, dt: number): ThreeBodyState {
  validate(state);
  if (!Number.isFinite(dt) || dt <= 0) throw new RangeError("dt must be finite and positive");
  const time = state.time + dt;
  requireFinite(time);
  if (time === state.time || !Number.isSafeInteger(state.steps + 1)) {
    throw new RangeError("Three-body numerical fault: clock or step counter cannot advance");
  }
  const a = accelerations(state.bodies);
  const bodies = state.bodies.map((body, i) => ({
    id: body.id,
    mass: body.mass,
    position: {
      x: body.position.x + body.velocity.x * dt + 0.5 * a[i].x * dt * dt,
      y: body.position.y + body.velocity.y * dt + 0.5 * a[i].y * dt * dt,
    },
    velocity: { ...body.velocity },
  })) as ThreeBodyState["bodies"];
  for (const body of bodies) requireFinite(body.position.x, body.position.y);
  const nextA = accelerations(bodies);
  for (let i = 0; i < 3; i++) {
    bodies[i].velocity.x += 0.5 * (a[i].x + nextA[i].x) * dt;
    bodies[i].velocity.y += 0.5 * (a[i].y + nextA[i].y) * dt;
  }
  const next = { time, steps: state.steps + 1, bodies };
  validate(next);
  return next;
}

/** Influence is geometric proximity, NOT force, mass, or a conserved share:
 * q_i = 1 / sum_{j != i} |x_j - x_i|²; influence_i = q_i / sum_k q_k.
 * Continuous on non-colliding configurations, initially 1/3, and may exceed 1/2.
 * Normalization is solely for sampling; it never feeds back into the integrator.
 * Energy = sum m|v|²/2 - sum_{i<j} G m_i m_j/r_ij; L is its signed 2D z component.
 */
export function diagnoseThreeBody(state: ThreeBodyState): {
  pairDistances: number[];
  influences: [number, number, number];
  energy: number;
  angularMomentum: number;
  centerOfMass: Vec2;
  momentum: Vec2;
} {
  validate(state);
  const geometry = pairs(state.bodies);
  const extents = [0, 0, 0];
  let energy = 0;
  let angularMomentum = 0;
  let totalMass = 0;
  const centerOfMass = { x: 0, y: 0 };
  const momentum = { x: 0, y: 0 };
  for (const { i, j, r, r2 } of geometry) {
    extents[i] += r2;
    extents[j] += r2;
    energy -= THREE_BODY_CONFIG.gravitationalConstant * state.bodies[i].mass * state.bodies[j].mass / r;
  }
  requireFinite(...extents);
  // Scale reciprocals before summing to avoid unnecessary inverse overflow.
  const scale = Math.min(...extents);
  const scores = extents.map(value => scale / value);
  const sum = scores.reduce((total, value) => total + value, 0);
  const influences = scores.map(value => value / sum) as [number, number, number];
  for (const { mass, position: p, velocity: v } of state.bodies) {
    totalMass += mass;
    energy += 0.5 * mass * (v.x * v.x + v.y * v.y);
    angularMomentum += mass * (p.x * v.y - p.y * v.x);
    centerOfMass.x += mass * p.x;
    centerOfMass.y += mass * p.y;
    momentum.x += mass * v.x;
    momentum.y += mass * v.y;
  }
  requireFinite(totalMass, centerOfMass.x, centerOfMass.y);
  centerOfMass.x /= totalMass;
  centerOfMass.y /= totalMass;
  requireFinite(energy, angularMomentum, centerOfMass.x, centerOfMass.y, momentum.x, momentum.y, ...influences);
  return { pairDistances: geometry.map(pair => pair.r), influences, energy, angularMomentum, centerOfMass, momentum };
}
