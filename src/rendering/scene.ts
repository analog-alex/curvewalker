import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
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
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { SampledSurface, SurfacePoint } from "../engine/types";

export type CameraMode = "side" | "cinematic" | "free";

const PAPER = "#fbf8f0";
const ACCENT = 0xa72d26;
const LOW_TONE = new Color("#f0e3c8");
const HIGH_TONE = new Color("#9d2a23");

const trailMaterial = new LineBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.5 });
const surfaceMaterial = new MeshStandardMaterial({
  color: 0xffffff,
  metalness: 0.04,
  roughness: 0.72,
  side: DoubleSide,
  vertexColors: true,
});
const surfaceWireMaterial = new MeshBasicMaterial({
  color: 0x6b5f4c,
  transparent: true,
  opacity: 0.1,
  wireframe: true,
});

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

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(new Color(PAPER));

    this.scene.fog = new Fog(PAPER, 22, 60);
    this.scene.add(new AmbientLight(0xfff6e6, 1.5));

    const key = new DirectionalLight(0xffffff, 1.9);
    key.position.set(4, 9, 6);
    this.scene.add(key);

    const fill = new DirectionalLight(0xffd9c2, 0.7);
    fill.position.set(-6, 3, -5);
    this.scene.add(fill);

    this.surfaceGroup.add(new GridHelper(14, 28, 0xd9cfb6, 0xe9e1cd));
    this.scene.add(this.surfaceGroup);

    this.walker = new Mesh(
      new SphereGeometry(0.2, 32, 16),
      new MeshBasicMaterial({ color: ACCENT }),
    );
    this.scene.add(this.walker);

    this.camera.position.set(0, 8, 12);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.controls.enabled = false;
  }

  setSurface(surface: SampledSurface): void {
    if (this.surfaceMesh) {
      this.surfaceGroup.remove(this.surfaceMesh);
      this.surfaceMesh.geometry.dispose();
    }
    if (this.surfaceWire) {
      this.surfaceGroup.remove(this.surfaceWire);
      this.surfaceWire.geometry.dispose();
    }

    const geometry = createSurfaceGeometry(surface);
    this.surfaceMesh = new Mesh(geometry, surfaceMaterial);
    this.surfaceWire = new Mesh(geometry.clone(), surfaceWireMaterial);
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

    this.trailLine = new Line(new BufferGeometry().setFromPoints(this.trail), trailMaterial);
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

function createSurfaceGeometry(surface: SampledSurface): BufferGeometry {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const range = Math.max(surface.maxZ - surface.minZ, 0.001);
  const color = new Color();

  for (const point of surface.points) {
    const z = point.valid ? point.z : surface.minZ;
    const t = (z - surface.minZ) / range;
    color.copy(LOW_TONE).lerp(HIGH_TONE, t);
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
