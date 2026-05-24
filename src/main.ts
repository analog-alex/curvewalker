import { sampleExpression, sampleSurfaceExpression } from "./engine/math";
import { SurfaceWalkerState, WalkerState } from "./engine/walker";
import type { SampledCurve, SampledSurface } from "./engine/types";
import { CurvewalkerScene, type CameraMode, type ExplorerMode } from "./rendering/scene";

const curvePresets = [
  { label: "sin", expression: "sin(x)" },
  { label: "x^2", expression: "x^2" },
  { label: "gauss", expression: "exp(-x^2)" },
  { label: "fourier", expression: "sin(x) + 0.35*sin(3*x)" },
];
const surfacePresets = [
  { label: "ripple", expression: "sin(x) * cos(y)" },
  { label: "bowl", expression: "0.12*(x^2 + y^2)" },
  { label: "hill", expression: "3*exp(-(x^2 + y^2)/7)" },
  { label: "saddle", expression: "0.16*(x^2 - y^2)" },
];

const canvas = queryRequired<HTMLCanvasElement>("#scene");
const expressionInput = queryRequired<HTMLInputElement>("#expression");
const expressionLabel = queryRequired<HTMLElement>("#expression-label");
const errorElement = queryRequired<HTMLElement>("#error");
const hud = {
  labels: {
    x: queryRequired<HTMLElement>("#hud-label-x"),
    y: queryRequired<HTMLElement>("#hud-label-y"),
    derivative: queryRequired<HTMLElement>("#hud-label-derivative"),
    curvature: queryRequired<HTMLElement>("#hud-label-curvature"),
    arc: queryRequired<HTMLElement>("#hud-label-arc"),
  },
  values: {
    x: queryRequired<HTMLElement>("#hud-x"),
    y: queryRequired<HTMLElement>("#hud-y"),
    derivative: queryRequired<HTMLElement>("#hud-derivative"),
    curvature: queryRequired<HTMLElement>("#hud-curvature"),
    arc: queryRequired<HTMLElement>("#hud-arc"),
  },
};

let explorerMode: ExplorerMode = "curve";
let curve: SampledCurve = sampleExpression(expressionInput.value);
let surface: SampledSurface = sampleSurfaceExpression("sin(x) * cos(y)");
const scene = new CurvewalkerScene(canvas);
const curveWalker = new WalkerState(curve);
const surfaceWalker = new SurfaceWalkerState(surface);
const pressedKeys = new Set<string>();
let lastTime = performance.now();

scene.setCurve(curve);
scene.setSurface(surface);
scene.setMode(explorerMode);
scene.setCameraMode("side");
syncModeControls();
syncPresetButtons();

document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
  button.addEventListener("click", () => {
    const presets = explorerMode === "curve" ? curvePresets : surfacePresets;
    const preset = presets[Number(button.dataset.preset ?? 0)] ?? presets[0];
    expressionInput.value = preset.expression;
    applyExpression();
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    setExplorerMode((button.dataset.mode ?? "curve") as ExplorerMode);
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-camera]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-camera]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    scene.setCameraMode((button.dataset.camera ?? "side") as CameraMode);
  });
});

expressionInput.addEventListener("change", applyExpression);
expressionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    applyExpression();
    expressionInput.blur();
  }
});

window.addEventListener("keydown", (event) => {
  if (document.activeElement === expressionInput) {
    return;
  }
  const key = event.key.toLowerCase();
  if (isWalkKey(key)) {
    event.preventDefault();
    if (!event.repeat) {
      nudgeActiveWalker(key);
    }
  }
  pressedKeys.add(key);
});

window.addEventListener("keyup", (event) => {
  pressedKeys.delete(event.key.toLowerCase());
});

window.addEventListener("resize", () => {
  scene.resize(window.innerWidth, window.innerHeight);
});

function setExplorerMode(mode: ExplorerMode): void {
  if (mode === explorerMode) {
    return;
  }

  explorerMode = mode;
  expressionInput.value = mode === "curve" ? curve.expression : surface.expression;
  errorElement.textContent = "";
  expressionInput.classList.remove("invalid");
  scene.setMode(mode);
  syncModeControls();
  syncPresetButtons();
}

function applyExpression(): void {
  try {
    if (explorerMode === "curve") {
      curve = sampleExpression(expressionInput.value);
      curveWalker.setCurve(curve);
      scene.setCurve(curve);
    } else {
      surface = sampleSurfaceExpression(expressionInput.value);
      surfaceWalker.setSurface(surface);
      scene.setSurface(surface);
    }

    errorElement.textContent = "";
    expressionInput.classList.remove("invalid");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Expression could not be evaluated.";
    errorElement.textContent = message;
    expressionInput.classList.add("invalid");
  }
}

function animate(time: number): void {
  const delta = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;

  if (explorerMode === "curve") {
    curveWalker.setDirection(getCurveDirection());
    const point = curveWalker.update(delta);
    scene.updateCurve(point, delta);
    updateCurveHud();
  } else {
    const movement = getSurfaceMovement();
    const point = surfaceWalker.update(delta, movement.x, movement.y);
    scene.updateSurface(point, delta);
    updateSurfaceHud();
  }

  scene.render();
  requestAnimationFrame(animate);
}

function getCurveDirection(): number {
  const right = pressedKeys.has("arrowright") || pressedKeys.has("d");
  const left = pressedKeys.has("arrowleft") || pressedKeys.has("a");
  return Number(right) - Number(left);
}

function getSurfaceMovement(): { x: number; y: number } {
  const right = pressedKeys.has("arrowright") || pressedKeys.has("d");
  const left = pressedKeys.has("arrowleft") || pressedKeys.has("a");
  const forward = pressedKeys.has("arrowup") || pressedKeys.has("w");
  const backward = pressedKeys.has("arrowdown") || pressedKeys.has("s");
  return {
    x: Number(right) - Number(left),
    y: Number(forward) - Number(backward),
  };
}

function nudgeActiveWalker(key: string): void {
  if (explorerMode === "curve") {
    curveWalker.nudge(key === "arrowleft" || key === "a" ? -0.18 : 0.18);
    return;
  }

  const amount = 0.18;
  const dx = key === "arrowright" || key === "d" ? amount : key === "arrowleft" || key === "a" ? -amount : 0;
  const dy = key === "arrowup" || key === "w" ? amount : key === "arrowdown" || key === "s" ? -amount : 0;
  surfaceWalker.nudge(dx, dy);
}

function isWalkKey(key: string): boolean {
  return ["arrowright", "arrowleft", "arrowup", "arrowdown", "a", "d", "w", "s"].includes(key);
}

function updateCurveHud(): void {
  const point = curveWalker.point;
  hud.labels.x.textContent = "x";
  hud.labels.y.textContent = "y";
  hud.labels.derivative.textContent = "dy/dx";
  hud.labels.curvature.textContent = "curvature";
  hud.labels.arc.textContent = "arc";
  hud.values.x.textContent = point.x.toFixed(3);
  hud.values.y.textContent = point.y.toFixed(3);
  hud.values.derivative.textContent = point.derivative.toFixed(3);
  hud.values.curvature.textContent = point.curvature.toFixed(3);
  hud.values.arc.textContent = point.arcLength.toFixed(3);
}

function updateSurfaceHud(): void {
  const point = surfaceWalker.point;
  hud.labels.x.textContent = "x";
  hud.labels.y.textContent = "y";
  hud.labels.derivative.textContent = "z";
  hud.labels.curvature.textContent = "gradient";
  hud.labels.arc.textContent = "slope";
  hud.values.x.textContent = point.x.toFixed(3);
  hud.values.y.textContent = point.y.toFixed(3);
  hud.values.derivative.textContent = point.z.toFixed(3);
  hud.values.curvature.textContent = `${point.dzdx.toFixed(2)}, ${point.dzdy.toFixed(2)}`;
  hud.values.arc.textContent = point.slope.toFixed(3);
}

function syncModeControls(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.mode === explorerMode);
  });
  expressionLabel.textContent = explorerMode === "curve" ? "y =" : "z =";
}

function syncPresetButtons(): void {
  const presets = explorerMode === "curve" ? curvePresets : surfacePresets;
  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
    const preset = presets[Number(button.dataset.preset ?? 0)] ?? presets[0];
    button.textContent = preset.label;
  });
}

function queryRequired<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Curvewalker could not find ${selector}.`);
  }
  return element;
}

requestAnimationFrame(animate);
