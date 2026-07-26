import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";

export interface VisualizationMode {
  initialize(): void;
  update(delta: number): void;
  render(): void;
  dispose(): void;
}

export interface RuntimeContext {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
}

/** Free parameters that can be referenced as A, B, C, D inside an expression. */
export interface CurveParams {
  A: number;
  B: number;
  C: number;
  D: number;
}

export interface SamplePoint {
  x: number;
  y: number;
  derivative: number;
  secondDerivative: number;
  curvature: number;
  arcLength: number;
  /** Signed area under the curve accumulated from x = 0 to this point. */
  area: number;
  valid: boolean;
}

export interface SampledCurve {
  expression: string;
  params: CurveParams;
  points: SamplePoint[];
  totalArcLength: number;
  domainMin: number;
  domainMax: number;
  minY: number;
  maxY: number;
}

export interface SurfacePoint {
  x: number;
  y: number;
  z: number;
  dzdx: number;
  dzdy: number;
  slope: number;
  valid: boolean;
}

export interface SampledSurface {
  expression: string;
  params: CurveParams;
  points: SurfacePoint[];
  resolution: number;
  domainMin: number;
  domainMax: number;
  minZ: number;
  maxZ: number;
}
