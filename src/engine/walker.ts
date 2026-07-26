import type { SamplePoint, SampledCurve, SampledSurface, SurfacePoint } from "./types";
import { getPointAtArcLength, getPointAtX, getSurfacePoint } from "./math";

export class WalkerState {
  private curve: SampledCurve;
  private speed = 2.4;
  private direction = 0;

  arcLength = 0;
  point: SamplePoint;

  constructor(curve: SampledCurve) {
    this.curve = curve;
    this.arcLength = curve.totalArcLength * 0.5;
    this.point = getPointAtArcLength(curve, this.arcLength);
  }

  setCurve(curve: SampledCurve): void {
    const x = this.point.x;
    this.curve = curve;
    this.moveToX(x);
  }

  /** Cursor-driven placement: jump to the sample nearest the given x. */
  moveToX(x: number): SamplePoint {
    this.point = getPointAtX(this.curve, x);
    this.arcLength = this.point.arcLength;
    return this.point;
  }

  setDirection(direction: number): void {
    this.direction = Math.max(-1, Math.min(1, direction));
  }

  nudge(amount: number): void {
    this.arcLength += amount;
    this.point = getPointAtArcLength(this.curve, this.arcLength);
  }

  update(delta: number): SamplePoint {
    this.arcLength += this.direction * this.speed * delta;
    this.point = getPointAtArcLength(this.curve, this.arcLength);
    return this.point;
  }
}

export class SurfaceWalkerState {
  private surface: SampledSurface;
  private speed = 2.2;

  x = 0;
  y = 0;
  point: SurfacePoint;

  constructor(surface: SampledSurface) {
    this.surface = surface;
    this.point = getSurfacePoint(surface, this.x, this.y);
  }

  setSurface(surface: SampledSurface): void {
    this.surface = surface;
    this.x = clamp(this.x, surface.domainMin, surface.domainMax);
    this.y = clamp(this.y, surface.domainMin, surface.domainMax);
    this.point = getSurfacePoint(surface, this.x, this.y);
  }

  nudge(dx: number, dy: number): void {
    this.x = clamp(this.x + dx, this.surface.domainMin, this.surface.domainMax);
    this.y = clamp(this.y + dy, this.surface.domainMin, this.surface.domainMax);
    this.point = getSurfacePoint(this.surface, this.x, this.y);
  }

  update(delta: number, moveX: number, moveY: number): SurfacePoint {
    if (moveX !== 0 || moveY !== 0) {
      const length = Math.hypot(moveX, moveY) || 1;
      this.x = clamp(this.x + (moveX / length) * this.speed * delta, this.surface.domainMin, this.surface.domainMax);
      this.y = clamp(this.y + (moveY / length) * this.speed * delta, this.surface.domainMin, this.surface.domainMax);
    }

    this.point = getSurfacePoint(this.surface, this.x, this.y);
    return this.point;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
