import { compile } from "mathjs";
import type { SamplePoint, SampledCurve, SampledSurface, SurfacePoint } from "./types";

const DOMAIN_MIN = -10;
const DOMAIN_MAX = 10;
const SAMPLE_COUNT = 900;
const DERIVATIVE_STEP = 0.001;
const MAX_ABS_Y = 40;
const SURFACE_DOMAIN_MIN = -6;
const SURFACE_DOMAIN_MAX = 6;
const SURFACE_RESOLUTION = 96;
const MAX_ABS_Z = 24;

type Evaluator = (x: number) => number;
type SurfaceEvaluator = (x: number, y: number) => number;

export function sampleExpression(expression: string): SampledCurve {
  const evaluator = createEvaluator(expression);
  const points: SamplePoint[] = [];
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
    const curvature = Number.isFinite(y)
      ? Math.abs(secondDerivative) / Math.pow(1 + derivative * derivative, 1.5)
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

  return {
    expression,
    points,
    totalArcLength,
    minY,
    maxY,
  };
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
  return {
    x: lerp(previous.x, next.x, mix),
    y: lerp(previous.y, next.y, mix),
    derivative: lerp(previous.derivative, next.derivative, mix),
    secondDerivative: lerp(previous.secondDerivative, next.secondDerivative, mix),
    curvature: lerp(previous.curvature, next.curvature, mix),
    arcLength: target,
    valid: previous.valid && next.valid,
  };
}

export function sampleSurfaceExpression(expression: string): SampledSurface {
  const evaluator = createSurfaceEvaluator(expression);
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

function createEvaluator(expression: string): Evaluator {
  const compiled = compile(expression.trim() || "sin(x)");
  return (x: number) => {
    const result = compiled.evaluate({ x });
    if (typeof result === "number") {
      return result;
    }

    if (typeof result?.toNumber === "function") {
      return result.toNumber();
    }

    if (typeof result?.re === "number" && Math.abs(result.im ?? 0) < 1e-8) {
      return result.re;
    }

    return Number.NaN;
  };
}

function createSurfaceEvaluator(expression: string): SurfaceEvaluator {
  const compiled = compile(expression.trim() || "sin(x) * cos(y)");
  return (x: number, y: number) => {
    const result = compiled.evaluate({ x, y });
    if (typeof result === "number") {
      return result;
    }

    if (typeof result?.toNumber === "function") {
      return result.toNumber();
    }

    if (typeof result?.re === "number" && Math.abs(result.im ?? 0) < 1e-8) {
      return result.re;
    }

    return Number.NaN;
  };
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
