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
import type { SamplePoint, SampledCurve, SampledSurface, SurfacePoint } from "../engine/types";

export type CameraMode = "side" | "cinematic" | "free";
export type ExplorerMode = "curve" | "surface";

const curveMaterial = new LineBasicMaterial({ color: 0x4df2ff, transparent: true, opacity: 0.92 });
const trailMaterial = new LineBasicMaterial({ color: 0xff5cf7, transparent: true, opacity: 0.62 });
const tangentMaterial = new LineBasicMaterial({ color: 0xfff46b, transparent: true, opacity: 0.9 });
const surfaceMaterial = new MeshStandardMaterial({
  color: 0xffffff,
  metalness: 0.18,
  roughness: 0.42,
  side: DoubleSide,
  vertexColors: true,
});
const surfaceWireMaterial = new MeshBasicMaterial({
  color: 0x88f7ff,
  transparent: true,
  opacity: 0.12,
  wireframe: true,
});

export class CurvewalkerScene {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.01, 1000);
  readonly renderer: WebGLRenderer;
  readonly controls: OrbitControls;

  private readonly curveGroup = new Group();
  private readonly surfaceGroup = new Group();
  private curveLine?: Line;
  private surfaceMesh?: Mesh;
  private surfaceWire?: Mesh;
  private trailLine?: Line;
  private tangentLine: Line;
  private walker: Mesh;
  private trail: Vector3[] = [];
  private cameraMode: CameraMode = "side";
  private explorerMode: ExplorerMode = "curve";

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(new Color("#060712"));

    this.scene.fog = new Fog("#060712", 20, 52);
    this.scene.add(new AmbientLight(0xb8d7ff, 1.1));

    const light = new DirectionalLight(0xffffff, 2.2);
    light.position.set(3, 8, 6);
    this.scene.add(light);

    const fill = new DirectionalLight(0x79fff2, 0.85);
    fill.position.set(-6, 3, -5);
    this.scene.add(fill);

    const grid = new GridHelper(24, 48, 0x364e77, 0x16243a);
    grid.rotation.x = Math.PI / 2;
    this.curveGroup.add(grid);
    this.curveGroup.add(createAxisLine(new Vector3(-12, 0, 0), new Vector3(12, 0, 0), 0x5175ff));
    this.curveGroup.add(createAxisLine(new Vector3(0, -8, 0), new Vector3(0, 8, 0), 0x43ffb8));

    const surfaceGrid = new GridHelper(14, 28, 0x416079, 0x1d2c38);
    this.surfaceGroup.add(surfaceGrid);

    this.tangentLine = new Line(new BufferGeometry(), tangentMaterial);
    this.scene.add(this.tangentLine);

    this.walker = new Mesh(
      new SphereGeometry(0.16, 32, 16),
      new MeshBasicMaterial({ color: 0xffffff }),
    );
    this.scene.add(this.walker);

    this.scene.add(this.curveGroup);
    this.scene.add(this.surfaceGroup);
    this.camera.position.set(0, 0, 18);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.setMode("curve");
  }

  setMode(mode: ExplorerMode): void {
    this.explorerMode = mode;
    this.curveGroup.visible = mode === "curve";
    this.surfaceGroup.visible = mode === "surface";
    this.tangentLine.visible = mode === "curve";
    this.trail = [];
    if (this.trailLine) {
      this.scene.remove(this.trailLine);
      this.trailLine.geometry.dispose();
      this.trailLine = undefined;
    }
  }

  setCurve(curve: SampledCurve): void {
    if (this.curveLine) {
      this.curveGroup.remove(this.curveLine);
      this.curveLine.geometry.dispose();
    }

    const geometry = new BufferGeometry();
    const positions = curve.points.flatMap((point) => [point.x, point.valid ? point.y : 0, 0]);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    this.curveLine = new Line(geometry, curveMaterial);
    this.curveGroup.add(this.curveLine);
    this.trail = [];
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
    this.trail = [];
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.controls.enabled = mode === "free";
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  updateCurve(point: SamplePoint, delta: number): void {
    const position = new Vector3(point.x, point.y, 0.08);
    this.walker.position.copy(position);
    this.walker.scale.setScalar(1);
    this.updateTangent(point);
    this.updateTrail(position);
    this.updateCurveCamera(point, delta);
    this.controls.update();
  }

  updateSurface(point: SurfacePoint, delta: number): void {
    const position = new Vector3(point.x, point.z + 0.18, point.y);
    this.walker.position.copy(position);
    this.walker.scale.setScalar(1.35);
    this.updateTrail(position);
    this.updateSurfaceCamera(point, delta);
    this.controls.update();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.controls.dispose();
  }

  private updateTangent(point: SamplePoint): void {
    const tangentLength = 1.3;
    const direction = new Vector3(1, point.derivative, 0).normalize().multiplyScalar(tangentLength);
    const start = new Vector3(point.x, point.y, 0.12).sub(direction);
    const end = new Vector3(point.x, point.y, 0.12).add(direction);
    this.tangentLine.geometry.dispose();
    this.tangentLine.geometry = new BufferGeometry().setFromPoints([start, end]);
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

  private updateCurveCamera(point: SamplePoint, delta: number): void {
    if (this.cameraMode === "free") {
      return;
    }

    const target = this.cameraMode === "cinematic"
      ? new Vector3(point.x - 1.8, point.y + 0.55, 4.8)
      : new Vector3(point.x, point.y, 13.5);
    const lookAt = new Vector3(point.x + 1.1, point.y, 0);
    this.easeCamera(target, lookAt, delta);
  }

  private updateSurfaceCamera(point: SurfacePoint, delta: number): void {
    if (this.cameraMode === "free") {
      return;
    }

    const target = this.cameraMode === "cinematic"
      ? new Vector3(point.x - 3.2, point.z + 2.6, point.y + 5.4)
      : new Vector3(point.x + 0.8, point.z + 7.2, point.y + 8.4);
    const lookAt = new Vector3(point.x, point.z, point.y);
    this.easeCamera(target, lookAt, delta);
  }

  private easeCamera(target: Vector3, lookAt: Vector3, delta: number): void {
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

  for (const point of surface.points) {
    const z = point.valid ? point.z : surface.minZ;
    const t = (z - surface.minZ) / range;
    const color = new Color().setHSL(0.53 - t * 0.36, 0.78, 0.42 + t * 0.2);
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

function createAxisLine(start: Vector3, end: Vector3, color: number): Line {
  return new Line(new BufferGeometry().setFromPoints([start, end]), new LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
}
