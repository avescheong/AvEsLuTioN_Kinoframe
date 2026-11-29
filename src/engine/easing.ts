import type { CubicBezierPoints, MotionEase } from '../types';

export interface EasingCurvePreset {
  id: string;
  ease: MotionEase;
  label: string;
  hint: string;
  points: CubicBezierPoints;
}

export const EASING_CURVE_PRESETS: EasingCurvePreset[] = [
  {
    id: 'linear',
    ease: 'linear',
    label: 'Linear',
    hint: 'Constant speed',
    points: [0, 0, 1, 1],
  },
  {
    id: 'ease-in',
    ease: 'ease-in',
    label: 'Ease-In',
    hint: 'Accelerates in',
    points: [0.42, 0, 1, 1],
  },
  {
    id: 'ease-out',
    ease: 'ease-out',
    label: 'Ease-Out',
    hint: 'Smooth landing',
    points: [0, 0, 0.58, 1],
  },
  {
    id: 'ease-in-out',
    ease: 'ease-in-out',
    label: 'Ease-InOut',
    hint: 'Cinema S-curve',
    points: [0.42, 0, 0.58, 1],
  },
  {
    id: 'cinema-snap',
    ease: 'custom',
    label: 'Snap Out',
    hint: 'Explosive burst',
    points: [0.16, 1, 0.3, 1],
  },
  {
    id: 'overshoot',
    ease: 'custom',
    label: 'Overshoot',
    hint: 'Elastic kick',
    points: [0.34, 1.3, 0.64, 1],
  },
];

export const DEFAULT_BEZIER: CubicBezierPoints = [0.42, 0, 0.58, 1];

export function presetToBezier(ease: MotionEase = 'ease-in-out'): CubicBezierPoints {
  switch (ease) {
    case 'linear':
      return [0, 0, 1, 1];
    case 'ease-in':
      return [0.42, 0, 1, 1];
    case 'ease-out':
      return [0, 0, 0.58, 1];
    case 'ease-in-out':
    default:
      return [0.42, 0, 0.58, 1];
  }
}

export function resolveMotionBezier(
  ease: MotionEase = 'ease-in-out',
  custom?: CubicBezierPoints
): CubicBezierPoints {
  if (custom && custom.length === 4 && custom.every((v) => Number.isFinite(v))) {
    return custom;
  }
  return presetToBezier(ease);
}

export function clampBezierPoints(points: CubicBezierPoints): CubicBezierPoints {
  return [
    Math.max(0, Math.min(1, Number(points[0].toFixed(2)))),
    Math.max(-0.35, Math.min(1.35, Number(points[1].toFixed(2)))),
    Math.max(0, Math.min(1, Number(points[2].toFixed(2)))),
    Math.max(-0.35, Math.min(1.35, Number(points[3].toFixed(2)))),
  ];
}

export function bezierPointsEqual(a: CubicBezierPoints, b: CubicBezierPoints, eps = 0.015): boolean {
  return (
    Math.abs(a[0] - b[0]) <= eps &&
    Math.abs(a[1] - b[1]) <= eps &&
    Math.abs(a[2] - b[2]) <= eps &&
    Math.abs(a[3] - b[3]) <= eps
  );
}

function sampleCurve(a: number, b: number, u: number): number {
  const c = 3 * a;
  const bCoeff = 3 * (b - a) - c;
  const aCoeff = 1 - c - bCoeff;
  return ((aCoeff * u + bCoeff) * u + c) * u;
}

function sampleCurveDerivative(a: number, b: number, u: number): number {
  const c = 3 * a;
  const bCoeff = 3 * (b - a) - c;
  const aCoeff = 1 - c - bCoeff;
  return (3 * aCoeff * u + 2 * bCoeff) * u + c;
}

function solveCurveUForX(x: number, x1: number, x2: number): number {
  // Fast Newton-Raphson iterations
  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleCurve(x1, x2, u) - x;
    if (Math.abs(err) < 1e-6) return u;
    const d = sampleCurveDerivative(x1, x2, u);
    if (Math.abs(d) < 1e-6) break;
    u -= err / d;
  }

  // Bisection fallback for extreme steep slopes
  let lo = 0;
  let hi = 1;
  u = x;
  for (let i = 0; i < 12; i++) {
    const val = sampleCurve(x1, x2, u);
    if (Math.abs(val - x) < 1e-5) return u;
    if (x > val) lo = u;
    else hi = u;
    u = (lo + hi) * 0.5;
  }
  return u;
}

/**
 * Evaluates a cubic-bezier easing curve at normalized time t in [0, 1].
 * Supports overshoot/anticipation when y1 or y2 extend beyond [0, 1].
 */
export function evaluateCubicBezier(rawT: number, bezier: CubicBezierPoints): number {
  const t = Math.max(0, Math.min(1, rawT));
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = bezier;
  if (x1 === y1 && x2 === y2) return t; // linear fast path
  const u = solveCurveUForX(t, x1, x2);
  return sampleCurve(y1, y2, u);
}

/**
 * Computes normalized instantaneous speed dy/dx at normalized time t in [0, 1]
 * for rendering an After Effects-style velocity profile inside the curve editor.
 */
export function evaluateBezierSpeed(rawT: number, bezier: CubicBezierPoints): number {
  const t = Math.max(0.002, Math.min(0.998, rawT));
  const [x1, y1, x2, y2] = bezier;
  if (x1 === y1 && x2 === y2) return 1;
  const u = solveCurveUForX(t, x1, x2);
  const dx = sampleCurveDerivative(x1, x2, u);
  const dy = sampleCurveDerivative(y1, y2, u);
  if (Math.abs(dx) < 1e-4) return 4;
  return Math.max(0, Math.min(4.5, Math.abs(dy / dx)));
}

/**
 * Maps linear clip time through the effects Bézier curve so particle velocities,
 * beam pulses, rune spins, and slashes accelerate and decelerate smoothly.
 */
export function computeWarpedEffectTime(
  timeSec: number,
  durationSec: number,
  bezier: CubicBezierPoints
): number {
  const dur = Math.max(1, durationSec);
  const progress = Math.max(0, Math.min(1, timeSec / dur));
  const eased = evaluateCubicBezier(progress, bezier);
  // Blend 75% curved progression with 25% baseline motion so effects stay alive during flat ease plateaus
  const warpedProgress = Math.max(0, eased * 0.75 + progress * 0.25);
  return warpedProgress * dur;
}
