import { stepThreeBody, type ThreeBodyState } from "./neutral-three-body";

/** Local position/velocity tolerances, not a guarantee of global energy accuracy.
 * maxTrials is a technical work bound per call, never a simulated-time speedup.
 * minStep/maxStep bound a trial interval; each accepted interval has two halves.
 */
export const ADAPTIVE_SETTINGS = Object.freeze({
  rtol: 1e-8,
  atol: 1e-10,
  initialStep: 0.001,
  maxStep: 0.02,
  minStep: 1e-10,
  safetyFactor: 0.9,
  minFactor: 0.1,
  maxFactor: 2,
  maxTrials: 2_000_000,
});

export type AccurateThreeBodyAdvance = {
  state: ThreeBodyState;
  acceptedIntervals: number;
  rejectedIntervals: number;
  /** Maximum scaled error among accepted intervals only (at most one). */
  maxLocalError: number;
  /** Smallest accepted interval, not its individual half-step. */
  minStep: number;
};

function fault(reason: string): never {
  throw new RangeError(`Three-body numerical fault: ${reason}`);
}

function localError(old: ThreeBodyState, coarse: ThreeBodyState, fine: ThreeBodyState): number {
  let error = 0;
  for (let i = 0; i < 3; i++) {
    for (const field of ["position", "velocity"] as const) {
      for (const axis of ["x", "y"] as const) {
        const previous = old.bodies[i][field][axis];
        const a = coarse.bodies[i][field][axis];
        const b = fine.bodies[i][field][axis];
        const scale = ADAPTIVE_SETTINGS.atol + ADAPTIVE_SETTINGS.rtol * Math.max(Math.abs(previous), Math.abs(b));
        const component = (Math.abs(b - a) / 3) / scale;
        if (!Number.isFinite(component)) fault("non-finite local error");
        error = Math.max(error, component);
      }
    }
  }
  return error;
}

/** Advance exactly the requested positive simulated duration without mutating input.
 * Compare one velocity-Verlet h step with two h/2 steps; accept the uncorrected
 * fine state only if the maximum scaled local error is <= 1. Rejected trials
 * never change state, time, or its step counter. Forces and initial data are
 * exclusively those of stepThreeBody: no softening, noise, or energy correction.
 * Variable-step Verlet is NOT globally symplectic. Monitor energy independently
 * with diagnoseThreeBody; local error control cannot certify global conservation
 * or rule out an unsampled collision. Faults throw rather than invent continuation.
 * Callers may request each nominal 0.001 interval and accumulate returned time;
 * state.steps counts the two actual half-steps per accepted interval, not trials.
 */
export function advanceThreeBodyAccurately(
  state: ThreeBodyState,
  duration: number,
): AccurateThreeBodyAdvance {
  const settings = ADAPTIVE_SETTINGS;
  if (!Number.isFinite(duration) || duration <= 0) fault("duration must be finite and positive");
  const targetTime = state.time + duration;
  if (!Number.isFinite(targetTime)) fault("non-finite target time");
  if (targetTime <= state.time) fault("clock cannot advance");
  if (Math.ceil(duration / settings.maxStep) > settings.maxTrials) fault("trial budget exhausted");
  let current = state;
  let elapsed = 0;
  let h = Math.min(settings.initialStep, duration);
  let acceptedIntervals = 0;
  let rejectedIntervals = 0;
  let maxLocalError = 0;
  let minStep = Infinity;
  let trials = 0;

  while (elapsed < duration) {
    if (trials >= settings.maxTrials) fault("trial budget exhausted");
    trials++;
    const remaining = duration - elapsed;
    h = Math.min(h, settings.maxStep, remaining);
    // Avoid leaving a sub-minimum rounding sliver at the requested endpoint.
    if (remaining > h && remaining - h < settings.minStep) h = remaining / 2;
    if (!Number.isFinite(h)) fault("non-finite step size");
    if (h < settings.minStep) fault("step size below minimum");
    if (elapsed + h === elapsed) fault("elapsed clock cannot advance");

    const coarse = stepThreeBody(current, h);
    const fine = stepThreeBody(stepThreeBody(current, h / 2), h / 2);
    const error = localError(current, coarse, fine);
    const factor = error === 0 ? settings.maxFactor : Math.max(
      settings.minFactor,
      Math.min(settings.maxFactor, settings.safetyFactor * error ** (-1 / 3)),
    );
    if (error <= 1) {
      elapsed = h === remaining ? duration : elapsed + h;
      current = fine;
      acceptedIntervals++;
      maxLocalError = Math.max(maxLocalError, error);
      minStep = Math.min(minStep, h);
    } else {
      rejectedIntervals++;
    }
    h *= factor;
  }

  // Normalize only floating-point addition roundoff at the requested endpoint;
  // the positions/velocities have integrated the entire duration in actual steps.
  return {
    state: { ...current, time: targetTime },
    acceptedIntervals,
    rejectedIntervals,
    maxLocalError,
    minStep,
  };
}
