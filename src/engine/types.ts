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

export interface SamplePoint {
  x: number;
  y: number;
  derivative: number;
  secondDerivative: number;
  curvature: number;
  arcLength: number;
  valid: boolean;
}

export interface SampledCurve {
  expression: string;
  points: SamplePoint[];
  totalArcLength: number;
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
  points: SurfacePoint[];
  resolution: number;
  domainMin: number;
  domainMax: number;
  minZ: number;
  maxZ: number;
}
