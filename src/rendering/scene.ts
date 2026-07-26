import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  GridHelper,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  CanvasTexture,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { SampledSurface, SurfacePoint } from "../engine/types";
import type { PlotPalette } from "../theme";
import { readPlotPalette } from "../theme";

export type CameraMode = "side" | "cinematic" | "free";

const AXIS_HALF = 7;
const AXIS_RADIUS = 0.016;
const AXIS_HEAD = 0.22;
const AXIS_HEAD_RADIUS = 0.055;
const MAJOR_STEP = 1;
const MINOR_STEP = 0.5;
const MAJOR_TICK = 0.18;
const MINOR_TICK = 0.1;
const TICK_RADIUS = 0.012;

/** Three.js stage used exclusively by the 3D Surface tab. */
export class SurfaceScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(54, 1, 0.01, 1000);
  readonly renderer: WebGLRenderer;
  readonly controls: OrbitControls;

  private readonly surfaceGroup = new Group();
  private surfaceMesh?: Mesh;
  private surfaceWire?: Mesh;
  private trailLine?: Line;
  private walker: Mesh;
  private trail: Vector3[] = [];
  private cameraMode: CameraMode = "side";
  private palette: PlotPalette = readPlotPalette();
  private surface?: SampledSurface;
  private axisFrame: Group;
  private grid: GridHelper;
  private readonly ambient: AmbientLight;
  private readonly keyLight: DirectionalLight;
  private readonly fillLight: DirectionalLight;
  private readonly trailMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.5 });
  private readonly surfaceMaterial = new MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.04,
    roughness: 0.72,
    side: DoubleSide,
    vertexColors: true,
  });
  private readonly surfaceWireMaterial = new MeshBasicMaterial({
    transparent: true,
    opacity: 0.1,
    wireframe: true,
  });
  private readonly walkerMaterial = new MeshBasicMaterial();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.ambient = new AmbientLight(0xfff6e6, 1.5);
    this.keyLight = new DirectionalLight(0xffffff, 1.9);
    this.keyLight.position.set(4, 9, 6);
    this.fillLight = new DirectionalLight(0xffd9c2, 0.7);
    this.fillLight.position.set(-6, 3, -5);
    this.scene.add(this.ambient, this.keyLight, this.fillLight);

    this.grid = new GridHelper(14, 28, 0xeae2ce, 0xf4eee1);
    this.axisFrame = createAxisFrame(this.palette);
    this.surfaceGroup.add(this.grid, this.axisFrame);
    this.scene.add(this.surfaceGroup);

    this.walker = new Mesh(new SphereGeometry(0.2, 32, 16), this.walkerMaterial);
    this.scene.add(this.walker);

    this.camera.position.set(0, 8, 12);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.controls.enabled = false;

    this.applyTheme(this.palette);
  }

  applyTheme(palette: PlotPalette): void {
    this.palette = palette;
    const paper = new Color(palette.background);
    this.renderer.setClearColor(paper);
    this.scene.fog = new Fog(paper, 22, 60);

    const dark = isDarkBackground(palette.background);
    this.ambient.color.set(dark ? 0xd8cfc0 : 0xfff6e6);
    this.ambient.intensity = dark ? 0.85 : 1.5;
    this.keyLight.intensity = dark ? 1.35 : 1.9;
    this.fillLight.color.set(dark ? 0x8a9bb0 : 0xffd9c2);
    this.fillLight.intensity = dark ? 0.55 : 0.7;

    this.trailMaterial.color.set(palette.marker);
    this.walkerMaterial.color.set(palette.marker);
    this.surfaceWireMaterial.color.set(palette.surfaceWire);

    this.surfaceGroup.remove(this.grid);
    this.grid.geometry.dispose();
    const gridMaterial = this.grid.material;
    if (Array.isArray(gridMaterial)) {
      for (const entry of gridMaterial) {
        entry.dispose();
      }
    } else {
      gridMaterial.dispose();
    }
    this.grid = new GridHelper(
      14,
      28,
      new Color(palette.gridMajor),
      new Color(palette.gridMinor),
    );
    this.surfaceGroup.add(this.grid);

    this.surfaceGroup.remove(this.axisFrame);
    disposeGroup(this.axisFrame);
    this.axisFrame = createAxisFrame(palette);
    this.surfaceGroup.add(this.axisFrame);

    // Recolor height map without wiping the walker trail.
    if (this.surface && this.surfaceMesh) {
      const geometry = createSurfaceGeometry(this.surface, palette);
      this.surfaceMesh.geometry.dispose();
      this.surfaceMesh.geometry = geometry;
      if (this.surfaceWire) {
        this.surfaceWire.geometry.dispose();
        this.surfaceWire.geometry = geometry.clone();
      }
    }
  }

  setSurface(surface: SampledSurface): void {
    this.surface = surface;
    if (this.surfaceMesh) {
      this.surfaceGroup.remove(this.surfaceMesh);
      this.surfaceMesh.geometry.dispose();
    }
    if (this.surfaceWire) {
      this.surfaceGroup.remove(this.surfaceWire);
      this.surfaceWire.geometry.dispose();
    }

    const geometry = createSurfaceGeometry(surface, this.palette);
    this.surfaceMesh = new Mesh(geometry, this.surfaceMaterial);
    this.surfaceWire = new Mesh(geometry.clone(), this.surfaceWireMaterial);
    this.surfaceGroup.add(this.surfaceMesh, this.surfaceWire);
    this.clearTrail();
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.controls.enabled = mode === "free";
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  update(point: SurfacePoint, delta: number): void {
    this.walker.position.set(point.x, point.z + 0.22, point.y);
    this.updateTrail(this.walker.position);
    this.updateCamera(point, delta);
    this.controls.update();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  clearTrail(): void {
    this.trail = [];
    if (this.trailLine) {
      this.scene.remove(this.trailLine);
      this.trailLine.geometry.dispose();
      this.trailLine = undefined;
    }
  }

  dispose(): void {
    this.renderer.dispose();
    this.controls.dispose();
  }

  private updateTrail(position: Vector3): void {
    this.trail.push(position.clone());
    if (this.trail.length > 150) {
      this.trail.shift();
    }

    if (this.trailLine) {
      this.scene.remove(this.trailLine);
      this.trailLine.geometry.dispose();
    }

    this.trailLine = new Line(new BufferGeometry().setFromPoints(this.trail), this.trailMaterial);
    this.scene.add(this.trailLine);
  }

  private updateCamera(point: SurfacePoint, delta: number): void {
    if (this.cameraMode === "free") {
      return;
    }

    const target =
      this.cameraMode === "cinematic"
        ? new Vector3(point.x - 3.2, point.z + 2.6, point.y + 5.4)
        : new Vector3(point.x + 0.8, point.z + 7.2, point.y + 8.4);
    const lookAt = new Vector3(point.x, point.z, point.y);
    const ease = 1 - Math.pow(0.001, delta);
    this.camera.position.lerp(target, ease);
    this.controls.target.lerp(lookAt, ease);
  }
}

function isDarkBackground(hex: string): boolean {
  const color = new Color(hex);
  return color.r * 0.299 + color.g * 0.587 + color.b * 0.114 < 0.45;
}

function createSurfaceGeometry(surface: SampledSurface, palette: PlotPalette): BufferGeometry {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const range = Math.max(surface.maxZ - surface.minZ, 0.001);
  const color = new Color();
  const lowTone = new Color(palette.surfaceLow);
  const highTone = new Color(palette.surfaceHigh);

  for (const point of surface.points) {
    const z = point.valid ? point.z : surface.minZ;
    const t = (z - surface.minZ) / range;
    color.copy(lowTone).lerp(highTone, t);
    positions.push(point.x, z, point.y);
    colors.push(color.r, color.g, color.b);
  }

  for (let row = 0; row < surface.resolution - 1; row += 1) {
    for (let column = 0; column < surface.resolution - 1; column += 1) {
      const a = row * surface.resolution + column;
      const b = a + 1;
      const c = a + surface.resolution;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Math axes in Three.js space (same ink as the 2D plot):
 * x → +X, y → +Z, z (height) → +Y.
 */
function createAxisFrame(palette: PlotPalette): Group {
  const frame = new Group();
  // Tick cross direction: flat on the grid plane for x/y, out of plane for z.
  frame.add(createAxis(new Vector3(1, 0, 0), new Vector3(0, 0, 1), "x", palette));
  frame.add(createAxis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), "y", palette));
  frame.add(createAxis(new Vector3(0, 1, 0), new Vector3(1, 0, 0), "z", palette));

  const origin = new Mesh(
    new SphereGeometry(0.05, 12, 10),
    new MeshBasicMaterial({ color: new Color(palette.axis) }),
  );
  frame.add(origin);

  const zero = createTextSprite("0", palette.cardInk, false, palette.labelHalo);
  zero.position.set(-0.28, 0.12, -0.28);
  zero.scale.set(0.32, 0.32, 0.32);
  frame.add(zero);

  return frame;
}

function createAxis(
  direction: Vector3,
  tickCross: Vector3,
  label: string,
  palette: PlotPalette,
): Group {
  const axis = new Group();
  const dir = direction.clone().normalize();
  const cross = tickCross.clone().normalize();
  const shaftLength = AXIS_HALF * 2 - AXIS_HEAD;
  const material = new MeshBasicMaterial({ color: new Color(palette.axis) });
  const tickMaterial = new MeshBasicMaterial({ color: new Color(palette.tick) });

  const shaft = new Mesh(new CylinderGeometry(AXIS_RADIUS, AXIS_RADIUS, shaftLength, 8), material);
  // Center the shaft so positive end leaves room for the arrowhead.
  shaft.position.copy(dir.clone().multiplyScalar(-AXIS_HEAD * 0.5));
  shaft.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
  axis.add(shaft);

  const head = new Mesh(new ConeGeometry(AXIS_HEAD_RADIUS, AXIS_HEAD, 10), material);
  head.position.copy(dir.clone().multiplyScalar(AXIS_HALF - AXIS_HEAD * 0.5));
  head.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
  axis.add(head);

  const tip = createTextSprite(label, palette.axisLetter, true, palette.labelHalo);
  tip.position.copy(dir.clone().multiplyScalar(AXIS_HALF + 0.28));
  tip.scale.set(0.4, 0.4, 0.4);
  axis.add(tip);

  const steps = Math.round((AXIS_HALF * 2) / MINOR_STEP);
  for (let i = 0; i <= steps; i += 1) {
    const value = -AXIS_HALF + i * MINOR_STEP;
    if (Math.abs(value) < 1e-6 || Math.abs(value) > AXIS_HALF - AXIS_HEAD * 0.6) {
      continue;
    }

    const isMajor = Math.abs(value / MAJOR_STEP - Math.round(value / MAJOR_STEP)) < 1e-6;
    const half = (isMajor ? MAJOR_TICK : MINOR_TICK) * 0.5;
    const tick = new Mesh(
      new CylinderGeometry(TICK_RADIUS, TICK_RADIUS, half * 2, 6),
      tickMaterial,
    );
    tick.position.copy(dir.clone().multiplyScalar(value));
    tick.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), cross);
    axis.add(tick);

    if (isMajor) {
      const mark = createTextSprite(formatTick(value), palette.cardInk, false, palette.labelHalo);
      mark.position
        .copy(dir.clone().multiplyScalar(value))
        .add(cross.clone().multiplyScalar(MAJOR_TICK * 0.9 + 0.12));
      if (dir.y > 0.5) {
        mark.position.x += 0.12;
      } else {
        mark.position.y += 0.1;
      }
      mark.scale.set(0.3, 0.3, 0.3);
      axis.add(mark);
    }
  }

  return axis;
}

function formatTick(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded).replace("-", "\u2212");
}

function createTextSprite(text: string, fill: string, italic: boolean, halo: string): Sprite {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    const style = italic ? "italic" : "normal";
    const weight = italic ? "normal" : "600";
    const px = italic ? 78 : 64;
    ctx.font = `${style} ${weight} ${px}px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Soft paper halo so labels stay legible over the surface without muddy edges.
    ctx.shadowColor = halo;
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = fill;
    ctx.fillText(text, size / 2, size / 2 + 2);
    ctx.shadowBlur = 0;
    ctx.fillText(text, size / 2, size / 2 + 2);
  }

  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;

  return new Sprite(
    new SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
}

function disposeGroup(group: Group): void {
  group.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      disposeMaterial(object.material);
    } else if (object instanceof Sprite) {
      // Sprite geometry is shared by Three.js; only free the texture/material.
      disposeMaterial(object.material);
    }
  });
}

function disposeMaterial(
  material:
    | { map?: { dispose: () => void } | null; dispose: () => void }
    | Array<{ map?: { dispose: () => void } | null; dispose: () => void }>,
): void {
  if (Array.isArray(material)) {
    for (const entry of material) {
      entry.map?.dispose();
      entry.dispose();
    }
    return;
  }
  material.map?.dispose();
  material.dispose();
}
