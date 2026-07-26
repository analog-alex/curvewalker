import { compile } from "mathjs";
import type {
  CurveParams,
  SamplePoint,
  SampledCurve,
  SampledSurface,
  SurfacePoint,
} from "./types";

const DOMAIN_MIN = -10;
const DOMAIN_MAX = 10;
const SAMPLE_COUNT = 1400;
const DERIVATIVE_STEP = 0.001;
const MAX_ABS_Y = 40;
const SURFACE_DOMAIN_MIN = -6;
const SURFACE_DOMAIN_MAX = 6;
const SURFACE_RESOLUTION = 96;
const MAX_ABS_Z = 24;

export const DEFAULT_PARAMS: CurveParams = { A: 1, B: 1, C: 0, D: 0 };

type Evaluator = (x: number) => number;
type SurfaceEvaluator = (x: number, y: number) => number;

export function sampleExpression(
  expression: string,
  params: CurveParams = DEFAULT_PARAMS,
): SampledCurve {
  const evaluator = createEvaluator(expression, params);
  const points: SamplePoint[] = [];
  const step = (DOMAIN_MAX - DOMAIN_MIN) / (SAMPLE_COUNT - 1);
  let previous: SamplePoint | undefined;
  let totalArcLength = 0;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const alpha = index / (SAMPLE_COUNT - 1);
    const x = DOMAIN_MIN + alpha * (DOMAIN_MAX - DOMAIN_MIN);
    const y = sanitizeValue(evaluator(x));
    const derivative = finiteDerivative(evaluator, x);
    const secondDerivative = finiteSecondDerivative(evaluator, x);
    // Signed curvature of a plane curve, so concave-down reads negative.
    const curvature = Number.isFinite(y)
      ? secondDerivative / Math.pow(1 + derivative * derivative, 1.5)
      : 0;

    if (previous && Number.isFinite(previous.y) && Number.isFinite(y)) {
      totalArcLength += Math.hypot(x - previous.x, y - previous.y);
    }

    const point: SamplePoint = {
      x,
      y,
      derivative,
      secondDerivative,
      curvature: Number.isFinite(curvature) ? curvature : 0,
      arcLength: totalArcLength,
      area: 0,
      valid: Number.isFinite(y),
    };

    if (point.valid) {
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }

    previous = point;
    points.push(point);
  }

  if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
    throw new Error("The expression did not produce visible real values.");
  }

  accumulateSignedArea(points, step);

  return {
    expression,
    params: { ...params },
    points,
    totalArcLength,
    domainMin: DOMAIN_MIN,
    domainMax: DOMAIN_MAX,
    minY,
    maxY,
  };
}

/**
 * Trapezoidal integral of the curve, accumulated outward from x = 0 so that
 * the reported area is the signed area between the axis and the curve.
 */
function accumulateSignedArea(points: SamplePoint[], step: number): void {
  let zeroIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < points.length; index += 1) {
    const distance = Math.abs(points[index].x);
    if (distance < bestDistance) {
      bestDistance = distance;
      zeroIndex = index;
    }
  }

  let running = 0;
  for (let index = zeroIndex + 1; index < points.length; index += 1) {
    running += trapezoid(points[index - 1], points[index], step);
    points[index].area = running;
  }

  running = 0;
  for (let index = zeroIndex - 1; index >= 0; index -= 1) {
    running -= trapezoid(points[index], points[index + 1], step);
    points[index].area = running;
  }
}

function trapezoid(a: SamplePoint, b: SamplePoint, step: number): number {
  if (!a.valid || !b.valid) {
    return 0;
  }
  return ((a.y + b.y) / 2) * step;
}

/** Nearest-neighbour interpolated lookup, used by the cursor-driven marker. */
export function getPointAtX(curve: SampledCurve, x: number): SamplePoint {
  const clamped = clamp(x, curve.domainMin, curve.domainMax);
  const span = curve.domainMax - curve.domainMin;
  const position = ((clamped - curve.domainMin) / span) * (curve.points.length - 1);
  const low = Math.floor(position);
  const high = Math.min(curve.points.length - 1, low + 1);
  const previous = curve.points[low];
  const next = curve.points[high];

  if (!previous || !next || previous === next) {
    return previous ?? next;
  }

  return interpolatePoints(previous, next, position - low);
}


export function getPointAtArcLength(curve: SampledCurve, arcLength: number): SamplePoint {
  const target = wrapArcLength(curve, arcLength);
  let low = 0;
  let high = curve.points.length - 1;

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (curve.points[mid].arcLength < target) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }

  const next = curve.points[Math.max(0, low)];
  const previous = curve.points[Math.max(0, low - 1)];
  if (!previous || next.arcLength === previous.arcLength) {
    return next;
  }

  const mix = (target - previous.arcLength) / (next.arcLength - previous.arcLength);
  return { ...interpolatePoints(previous, next, mix), arcLength: target };
}

function interpolatePoints(previous: SamplePoint, next: SamplePoint, mix: number): SamplePoint {
  return {
    x: lerp(previous.x, next.x, mix),
    y: lerp(previous.y, next.y, mix),
    derivative: lerp(previous.derivative, next.derivative, mix),
    secondDerivative: lerp(previous.secondDerivative, next.secondDerivative, mix),
    curvature: lerp(previous.curvature, next.curvature, mix),
    arcLength: lerp(previous.arcLength, next.arcLength, mix),
    area: lerp(previous.area, next.area, mix),
    valid: previous.valid && next.valid,
  };
}

export function sampleSurfaceExpression(
  expression: string,
  params: CurveParams = DEFAULT_PARAMS,
): SampledSurface {
  const evaluator = createSurfaceEvaluator(expression, params);
  const points: SurfacePoint[] = [];
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (let row = 0; row < SURFACE_RESOLUTION; row += 1) {
    const yAlpha = row / (SURFACE_RESOLUTION - 1);
    const y = SURFACE_DOMAIN_MIN + yAlpha * (SURFACE_DOMAIN_MAX - SURFACE_DOMAIN_MIN);

    for (let column = 0; column < SURFACE_RESOLUTION; column += 1) {
      const xAlpha = column / (SURFACE_RESOLUTION - 1);
      const x = SURFACE_DOMAIN_MIN + xAlpha * (SURFACE_DOMAIN_MAX - SURFACE_DOMAIN_MIN);
      const z = sanitizeSurfaceValue(evaluator(x, y));
      const dzdx = finiteSurfaceDerivativeX(evaluator, x, y);
      const dzdy = finiteSurfaceDerivativeY(evaluator, x, y);
      const slope = Math.hypot(dzdx, dzdy);
      const point: SurfacePoint = {
        x,
        y,
        z,
        dzdx,
        dzdy,
        slope: Number.isFinite(slope) ? slope : 0,
        valid: Number.isFinite(z),
      };

      if (point.valid) {
        minZ = Math.min(minZ, point.z);
        maxZ = Math.max(maxZ, point.z);
      }

      points.push(point);
    }
  }

  if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
    throw new Error("The surface did not produce visible real values.");
  }

  return {
    expression,
    params: { ...params },
    points,
    resolution: SURFACE_RESOLUTION,
    domainMin: SURFACE_DOMAIN_MIN,
    domainMax: SURFACE_DOMAIN_MAX,
    minZ,
    maxZ,
  };
}

export function getSurfacePoint(surface: SampledSurface, x: number, y: number): SurfacePoint {
  const clampedX = clamp(x, surface.domainMin, surface.domainMax);
  const clampedY = clamp(y, surface.domainMin, surface.domainMax);
  const normalizedX = (clampedX - surface.domainMin) / (surface.domainMax - surface.domainMin);
  const normalizedY = (clampedY - surface.domainMin) / (surface.domainMax - surface.domainMin);
  const column = Math.round(normalizedX * (surface.resolution - 1));
  const row = Math.round(normalizedY * (surface.resolution - 1));
  return surface.points[row * surface.resolution + column];
}

/**
 * Parameters are applied as an envelope around the typed expression,
 * y = A·f(B·x + C) + D, so the input can stay as clean as "sin(x)" while the
 * A–D chips still reshape the plot. Derivatives are taken from the wrapped
 * evaluator, so they describe the transformed curve rather than the raw one.
 */
function createEvaluator(expression: string, params: CurveParams): Evaluator {
  const compiled = compile(expression.trim() || "sin(x)");
  const scope: Record<string, number> = { x: 0 };
  return (x: number) => {
    scope.x = params.B * x + params.C;
    return params.A * toRealNumber(compiled.evaluate(scope)) + params.D;
  };
}

function createSurfaceEvaluator(expression: string, params: CurveParams): SurfaceEvaluator {
  const compiled = compile(expression.trim() || "sin(x) * cos(y)");
  const scope: Record<string, number> = { x: 0, y: 0 };
  return (x: number, y: number) => {
    scope.x = params.B * x + params.C;
    scope.y = params.B * y + params.C;
    return params.A * toRealNumber(compiled.evaluate(scope)) + params.D;
  };
}

function toRealNumber(result: unknown): number {
  if (typeof result === "number") {
    return result;
  }

  if (typeof result === "boolean") {
    return Number(result);
  }

  const candidate = result as { toNumber?: () => number; re?: number; im?: number } | null;
  if (typeof candidate?.toNumber === "function") {
    return candidate.toNumber();
  }

  if (typeof candidate?.re === "number" && Math.abs(candidate.im ?? 0) < 1e-8) {
    return candidate.re;
  }

  return Number.NaN;
}

function finiteDerivative(evaluator: Evaluator, x: number): number {
  const value = (evaluator(x + DERIVATIVE_STEP) - evaluator(x - DERIVATIVE_STEP)) / (2 * DERIVATIVE_STEP);
  return Number.isFinite(value) ? value : 0;
}

function finiteSecondDerivative(evaluator: Evaluator, x: number): number {
  const yPlus = evaluator(x + DERIVATIVE_STEP);
  const y = evaluator(x);
  const yMinus = evaluator(x - DERIVATIVE_STEP);
  const value = (yPlus - 2 * y + yMinus) / (DERIVATIVE_STEP * DERIVATIVE_STEP);
  return Number.isFinite(value) ? value : 0;
}

function finiteSurfaceDerivativeX(evaluator: SurfaceEvaluator, x: number, y: number): number {
  const value = (evaluator(x + DERIVATIVE_STEP, y) - evaluator(x - DERIVATIVE_STEP, y)) / (2 * DERIVATIVE_STEP);
  return Number.isFinite(value) ? value : 0;
}

function finiteSurfaceDerivativeY(evaluator: SurfaceEvaluator, x: number, y: number): number {
  const value = (evaluator(x, y + DERIVATIVE_STEP) - evaluator(x, y - DERIVATIVE_STEP)) / (2 * DERIVATIVE_STEP);
  return Number.isFinite(value) ? value : 0;
}

function sanitizeValue(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_ABS_Y) {
    return Number.NaN;
  }
  return value;
}

function sanitizeSurfaceValue(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_ABS_Z) {
    return Number.NaN;
  }
  return value;
}

function wrapArcLength(curve: SampledCurve, arcLength: number): number {
  if (curve.totalArcLength <= 0) {
    return 0;
  }
  return ((arcLength % curve.totalArcLength) + curve.totalArcLength) % curve.totalArcLength;
}

function lerp(a: number, b: number, mix: number): number {
  return a + (b - a) * mix;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
