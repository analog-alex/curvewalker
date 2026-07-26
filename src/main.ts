import { DEFAULT_PARAMS, sampleExpression, sampleSurfaceExpression } from "./engine/math";
import { SurfaceWalkerState, WalkerState } from "./engine/walker";
import type { CurveParams, SampledCurve, SampledSurface } from "./engine/types";
import { Plot2D, type PlotOptions } from "./rendering/plot2d";
import { SurfaceScene, type CameraMode } from "./rendering/scene";

type ExplorerMode = "curve" | "surface";
type ParamKey = keyof CurveParams;

interface Preset {
  label: string;
  expression: string;
}

interface Snapshot {
  mode: ExplorerMode;
  expression: string;
  params: CurveParams;
}

const PARAM_KEYS: ParamKey[] = ["A", "B", "C", "D"];
const HISTORY_LIMIT = 60;

const curvePresets: Preset[] = [
  { label: "sin(x)", expression: "sin(x)" },
  { label: "cos(x)", expression: "cos(x)" },
  { label: "tan(x)", expression: "tan(x)" },
  { label: "x\u00b2", expression: "x^2" },
  { label: "e^x", expression: "exp(x)" },
  { label: "ln(x)", expression: "log(x)" },
  { label: "\u221ax", expression: "sqrt(x)" },
  { label: "|x|", expression: "abs(x)" },
  { label: "1/x", expression: "1/x" },
];

const surfacePresets: Preset[] = [
  { label: "ripple", expression: "sin(x) * cos(y)" },
  { label: "bowl", expression: "0.12*(x^2 + y^2)" },
  { label: "hill", expression: "3*exp(-(x^2 + y^2)/7)" },
  { label: "saddle", expression: "0.16*(x^2 - y^2)" },
  { label: "waves", expression: "sin(sqrt(x^2 + y^2))" },
  { label: "cone", expression: "0.6*sqrt(x^2 + y^2)" },
  { label: "monkey", expression: "0.04*(x^3 - 3*x*y^2)" },
  { label: "grid", expression: "cos(x) + cos(y)" },
  { label: "plane", expression: "0.3*x + 0.2*y" },
];

/* ------------------------------------------------------------------- DOM */

const plotCanvas = queryRequired<HTMLCanvasElement>("#plot");
const sceneCanvas = queryRequired<HTMLCanvasElement>("#scene");
const stage = queryRequired<HTMLElement>(".stage");
const expressionInput = queryRequired<HTMLInputElement>("#expression");
const expressionLabel = queryRequired<HTMLElement>("#expression-label");
const errorElement = queryRequired<HTMLElement>("#error");
const layerName = queryRequired<HTMLElement>("#layer-name");
const layerVisible = queryRequired<HTMLInputElement>("#layer-visible");
const paramInputs = new Map<ParamKey, HTMLInputElement>(
  PARAM_KEYS.map((key) => [key, queryRequired<HTMLInputElement>(`[data-param="${key}"]`)]),
);
const readoutLabels = [0, 1, 2, 3].map((index) =>
  queryRequired<HTMLElement>(`#readout-label-${index}`),
);
const readoutValues = [0, 1, 2, 3].map((index) =>
  queryRequired<HTMLElement>(`#readout-value-${index}`),
);

/* ----------------------------------------------------------------- state */

let explorerMode: ExplorerMode = "curve";
let params: CurveParams = { ...DEFAULT_PARAMS };
let curve: SampledCurve = sampleExpression("sin(x)", params);
let surface: SampledSurface = sampleSurfaceExpression(surfacePresets[0].expression, params);
let curveExpression = curve.expression;
let surfaceExpression = surface.expression;
let cameraMode: CameraMode = "side";
let history: Snapshot[] = [captureSnapshot()];
let historyIndex = 0;
let historyTimer: number | undefined;
/** Guards the history against capturing half-typed, unparseable expressions. */
let expressionValid = true;

const plot = new Plot2D(plotCanvas);
let scene: SurfaceScene | undefined;
const curveWalker = new WalkerState(curve);
const surfaceWalker = new SurfaceWalkerState(surface);
const pressedKeys = new Set<string>();

let pointerDown = false;
let pointerMoved = false;
let lastPointer = { x: 0, y: 0 };
let lastTime = performance.now();

/* ------------------------------------------------------------ bootstrap */

plot.setCurve(curve);
plot.setMarker(curveWalker.moveToX(Math.PI / 6));
resize();
syncModeChrome();
syncPresetButtons();
syncLayerRow();

/* ------------------------------------------------------------- controls */

document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    setExplorerMode((button.dataset.mode ?? "curve") as ExplorerMode);
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
  button.addEventListener("click", () => {
    const presets = activePresets();
    const preset = presets[Number(button.dataset.preset ?? 0)] ?? presets[0];
    expressionInput.value = preset.expression;
    applyExpression();
    pushHistory();
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-camera]").forEach((button) => {
  button.addEventListener("click", () => {
    cameraMode = (button.dataset.camera ?? "side") as CameraMode;
    document.querySelectorAll<HTMLButtonElement>("[data-camera]").forEach((item) => {
      item.classList.toggle("active", item === button);
    });
    scene?.setCameraMode(cameraMode);
  });
});

expressionInput.addEventListener("input", applyExpression);
expressionInput.addEventListener("change", pushHistory);
expressionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    applyExpression();
    pushHistory();
    expressionInput.blur();
  }
});

paramInputs.forEach((input, key) => {
  input.addEventListener("input", () => {
    const value = Number(input.value.replace(",", "."));
    if (!Number.isFinite(value)) {
      return;
    }
    params = { ...params, [key]: value };
    applyExpression();
    schedulePushHistory();
  });
  input.addEventListener("focus", () => input.select());
});

layerVisible.addEventListener("change", () => {
  plot.setCurveVisible(layerVisible.checked);
});

document.querySelectorAll<HTMLInputElement>("[data-setting]").forEach((input) => {
  input.addEventListener("change", () => {
    const setting = input.dataset.setting;
    const patch: Partial<PlotOptions> = {};
    if (setting === "grid") {
      patch.showGrid = input.checked;
      syncGridToggle(input.checked);
    } else if (setting === "tooltip") {
      patch.showTooltip = input.checked;
    } else if (setting === "tangent") {
      patch.showTangent = input.checked;
    } else if (setting === "snap") {
      patch.snapPi = input.checked;
    }
    plot.setOptions(patch);
  });
});

document.addEventListener("click", (event) => {
  const target = event.target as HTMLElement | null;
  const trigger = target?.closest<HTMLButtonElement>("[data-action]");

  if (!trigger) {
    closeAllPopovers();
    return;
  }

  const action = trigger.dataset.action ?? "";
  if (action.startsWith("toggle-") && action.endsWith("menu")) {
    togglePopover(trigger);
    return;
  }
  if (action === "toggle-settings" || action === "toggle-overflow") {
    togglePopover(trigger);
    return;
  }

  closeAllPopovers();
  runAction(action, trigger);
});

document.addEventListener("keydown", (event) => {
  const editing = event.target instanceof HTMLInputElement;

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (event.shiftKey) {
      travelHistory(1);
    } else {
      travelHistory(-1);
    }
    return;
  }

  if (event.key === "Escape") {
    closeAllPopovers();
    return;
  }

  if (editing) {
    return;
  }

  const key = event.key.toLowerCase();
  if (isWalkKey(key)) {
    event.preventDefault();
    if (!event.repeat) {
      nudgeWalker(key);
    }
  }
  pressedKeys.add(key);
});

document.addEventListener("keyup", (event) => {
  pressedKeys.delete(event.key.toLowerCase());
});

window.addEventListener("resize", resize);

/* -------------------------------------------------------- plot pointer */

plotCanvas.addEventListener("pointerdown", (event) => {
  pointerDown = true;
  pointerMoved = false;
  lastPointer = { x: event.clientX, y: event.clientY };
  plotCanvas.setPointerCapture(event.pointerId);
});

plotCanvas.addEventListener("pointermove", (event) => {
  const bounds = plotCanvas.getBoundingClientRect();

  if (pointerDown && cameraMode !== "cinematic") {
    const dx = event.clientX - lastPointer.x;
    const dy = event.clientY - lastPointer.y;
    if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
      pointerMoved = true;
      plotCanvas.classList.add("is-panning");
      plot.panByPixels(dx, dy);
    }
    lastPointer = { x: event.clientX, y: event.clientY };
    return;
  }

  plot.setMarker(curveWalker.moveToX(plot.pxToX(event.clientX - bounds.left)));
});

plotCanvas.addEventListener("pointerup", (event) => {
  // A click without drag places the marker; a drag was a pan.
  if (!pointerMoved) {
    const bounds = plotCanvas.getBoundingClientRect();
    plot.setMarker(curveWalker.moveToX(plot.pxToX(event.clientX - bounds.left)));
  }
  pointerDown = false;
  pointerMoved = false;
  plotCanvas.classList.remove("is-panning");
  if (plotCanvas.hasPointerCapture(event.pointerId)) {
    plotCanvas.releasePointerCapture(event.pointerId);
  }
});

plotCanvas.addEventListener("pointerleave", () => {
  pointerDown = false;
  plotCanvas.classList.remove("is-panning");
});

plotCanvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const bounds = plotCanvas.getBoundingClientRect();
    const factor = Math.exp(event.deltaY * 0.0015);
    plot.zoomAtPixel(event.clientX - bounds.left, event.clientY - bounds.top, factor);
  },
  { passive: false },
);

/* ------------------------------------------------------------- actions */

function runAction(action: string, trigger: HTMLButtonElement): void {
  switch (action) {
    case "undo":
      travelHistory(-1);
      break;
    case "redo":
      travelHistory(1);
      break;
    case "reset-view":
      plot.resetView();
      break;
    case "fit-view":
      plot.fitToCurve();
      break;
    case "toggle-grid": {
      const next = trigger.getAttribute("aria-pressed") !== "true";
      plot.setOptions({ showGrid: next });
      syncGridToggle(next);
      break;
    }
    case "copy-expression":
      void navigator.clipboard?.writeText(expressionInput.value);
      break;
    case "copy-readout":
      void navigator.clipboard?.writeText(
        readoutLabels
          .map((label, index) => `${label.textContent}: ${readoutValues[index].textContent}`)
          .join("\n"),
      );
      break;
    case "center-marker":
      plot.centerOn(curveWalker.point.x, curveWalker.point.y);
      break;
    case "reset-params":
      params = { ...DEFAULT_PARAMS };
      syncParamInputs();
      applyExpression();
      pushHistory();
      break;
    case "reset-all":
      params = { ...DEFAULT_PARAMS };
      syncParamInputs();
      expressionInput.value = explorerMode === "curve" ? "sin(x)" : surfacePresets[0].expression;
      applyExpression();
      plot.resetView();
      pushHistory();
      break;
    default:
      break;
  }
}

/**
 * The WebGL stage is created the first time the 3D tab is opened, so opening
 * the app in 2D never pays for a GL context or a Three.js scene graph.
 */
function ensureScene(): SurfaceScene | undefined {
  if (scene) {
    return scene;
  }

  try {
    scene = new SurfaceScene(sceneCanvas);
    scene.setSurface(surface);
    scene.setCameraMode(cameraMode);
    const bounds = stage.getBoundingClientRect();
    scene.resize(bounds.width, bounds.height);
    return scene;
  } catch (error) {
    errorElement.textContent =
      error instanceof Error ? error.message : "3D rendering is unavailable in this browser.";
    return undefined;
  }
}

function setExplorerMode(mode: ExplorerMode): void {
  if (mode === explorerMode) {
    return;
  }

  explorerMode = mode;
  expressionInput.value = mode === "curve" ? curveExpression : surfaceExpression;
  errorElement.textContent = "";
  expressionInput.classList.remove("invalid");
  syncModeChrome();
  syncPresetButtons();
  syncLayerRow();
  resize();
  pushHistory();
}

function applyExpression(): void {
  const value = expressionInput.value;
  try {
    if (explorerMode === "curve") {
      curve = sampleExpression(value, params);
      curveExpression = value;
      curveWalker.setCurve(curve);
      plot.setCurve(curve);
      plot.setMarker(curveWalker.point);
    } else {
      surface = sampleSurfaceExpression(value, params);
      surfaceExpression = value;
      surfaceWalker.setSurface(surface);
      ensureScene()?.setSurface(surface);
    }

    errorElement.textContent = "";
    expressionInput.classList.remove("invalid");
    expressionValid = true;
    syncLayerRow();
  } catch (error) {
    errorElement.textContent =
      error instanceof Error ? error.message : "Expression could not be evaluated.";
    expressionInput.classList.add("invalid");
    expressionValid = false;
  }
}

/* ------------------------------------------------------------- history */

function captureSnapshot(): Snapshot {
  return {
    mode: explorerMode,
    expression: expressionInput.value,
    params: { ...params },
  };
}

function schedulePushHistory(): void {
  window.clearTimeout(historyTimer);
  historyTimer = window.setTimeout(pushHistory, 420);
}

function pushHistory(): void {
  window.clearTimeout(historyTimer);
  if (!expressionValid) {
    return;
  }

  const snapshot = captureSnapshot();
  const current = history[historyIndex];
  if (
    current &&
    current.mode === snapshot.mode &&
    current.expression === snapshot.expression &&
    PARAM_KEYS.every((key) => current.params[key] === snapshot.params[key])
  ) {
    return;
  }

  history = [...history.slice(0, historyIndex + 1), snapshot].slice(-HISTORY_LIMIT);
  historyIndex = history.length - 1;
  syncHistoryButtons();
}

function travelHistory(offset: number): void {
  const next = historyIndex + offset;
  const snapshot = history[next];
  if (!snapshot) {
    return;
  }

  historyIndex = next;
  explorerMode = snapshot.mode;
  params = { ...snapshot.params };
  expressionInput.value = snapshot.expression;
  syncParamInputs();
  syncModeChrome();
  syncPresetButtons();
  applyExpression();
  syncHistoryButtons();
  resize();
}

/* ----------------------------------------------------------------- loop */

function animate(time: number): void {
  const delta = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;

  if (explorerMode === "curve") {
    const direction = axisValue("arrowright", "d") - axisValue("arrowleft", "a");
    if (direction !== 0) {
      curveWalker.setDirection(direction);
      plot.setMarker(curveWalker.update(delta));
    }
    if (cameraMode === "cinematic") {
      plot.centerOn(curveWalker.point.x, curveWalker.point.y, 1 - Math.pow(0.002, delta));
    }
    updateCurveReadout();
    plot.render();
  } else {
    const moveX = axisValue("arrowright", "d") - axisValue("arrowleft", "a");
    const moveY = axisValue("arrowup", "w") - axisValue("arrowdown", "s");
    const stage3d = ensureScene();
    if (stage3d) {
      stage3d.update(surfaceWalker.update(delta, moveX, moveY), delta);
      stage3d.render();
    }
    updateSurfaceReadout();
  }

  requestAnimationFrame(animate);
}

function axisValue(...keys: string[]): number {
  return keys.some((key) => pressedKeys.has(key)) ? 1 : 0;
}

function nudgeWalker(key: string): void {
  const amount = 0.18;
  if (explorerMode === "curve") {
    curveWalker.nudge(key === "arrowleft" || key === "a" ? -amount : amount);
    plot.setMarker(curveWalker.point);
    return;
  }

  const dx = key === "arrowright" || key === "d" ? amount : key === "arrowleft" || key === "a" ? -amount : 0;
  const dy = key === "arrowup" || key === "w" ? amount : key === "arrowdown" || key === "s" ? -amount : 0;
  surfaceWalker.nudge(dx, dy);
}

function isWalkKey(key: string): boolean {
  return ["arrowright", "arrowleft", "arrowup", "arrowdown", "a", "d", "w", "s"].includes(key);
}

/* ------------------------------------------------------------- readouts */

function updateCurveReadout(): void {
  const point = curveWalker.point;
  setReadout(0, "Coordinate", `(${point.x.toFixed(3)}, ${point.y.toFixed(3)})`);
  setReadout(1, "Slope", point.derivative.toFixed(3));
  setReadout(2, "Curvature", point.curvature.toFixed(3));
  setReadout(3, "Area", point.area.toFixed(4));
}

function updateSurfaceReadout(): void {
  const point = surfaceWalker.point;
  setReadout(0, "Coordinate", `(${point.x.toFixed(2)}, ${point.y.toFixed(2)}, ${point.z.toFixed(2)})`);
  setReadout(1, "Slope", point.slope.toFixed(3));
  setReadout(2, "Gradient", `${point.dzdx.toFixed(2)}, ${point.dzdy.toFixed(2)}`);
  setReadout(3, "Height", point.z.toFixed(3));
}

function setReadout(index: number, label: string, value: string): void {
  readoutLabels[index].textContent = label;
  readoutValues[index].textContent = value;
}

/* ---------------------------------------------------------------- chrome */

function syncModeChrome(): void {
  const isCurve = explorerMode === "curve";
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.mode === explorerMode));
  });
  expressionLabel.textContent = isCurve ? "f(x) =" : "f(x, y) =";
  plotCanvas.hidden = !isCurve;
  sceneCanvas.hidden = isCurve;
}

function syncPresetButtons(): void {
  const presets = activePresets();
  const current = expressionInput.value.trim();
  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
    const preset = presets[Number(button.dataset.preset ?? 0)] ?? presets[0];
    button.textContent = preset.label;
    button.classList.toggle("active", preset.expression === current);
  });
}

function syncLayerRow(): void {
  const prefix = explorerMode === "curve" ? "f(x)" : "f(x, y)";
  layerName.textContent = `${prefix} = ${expressionInput.value}`;
  syncPresetButtons();
}

function syncParamInputs(): void {
  paramInputs.forEach((input, key) => {
    input.value = String(params[key]);
  });
}

function syncGridToggle(enabled: boolean): void {
  document
    .querySelector<HTMLButtonElement>('[data-action="toggle-grid"]')
    ?.setAttribute("aria-pressed", String(enabled));
  const checkbox = document.querySelector<HTMLInputElement>('[data-setting="grid"]');
  if (checkbox) {
    checkbox.checked = enabled;
  }
}

function syncHistoryButtons(): void {
  const undo = document.querySelector<HTMLButtonElement>('[data-action="undo"]');
  const redo = document.querySelector<HTMLButtonElement>('[data-action="redo"]');
  if (undo) {
    undo.disabled = historyIndex <= 0;
  }
  if (redo) {
    redo.disabled = historyIndex >= history.length - 1;
  }
}

function togglePopover(trigger: HTMLButtonElement): void {
  const popover = trigger.parentElement?.querySelector<HTMLElement>(".popover");
  if (!popover) {
    return;
  }
  const willOpen = popover.hidden;
  closeAllPopovers();
  popover.hidden = !willOpen;
  trigger.setAttribute("aria-expanded", String(willOpen));
}

function closeAllPopovers(): void {
  document.querySelectorAll<HTMLElement>(".popover").forEach((popover) => {
    popover.hidden = true;
  });
  document.querySelectorAll<HTMLElement>('[aria-expanded="true"]').forEach((trigger) => {
    trigger.setAttribute("aria-expanded", "false");
  });
}

function activePresets(): Preset[] {
  return explorerMode === "curve" ? curvePresets : surfacePresets;
}

function resize(): void {
  const bounds = stage.getBoundingClientRect();
  plot.resize(bounds.width, bounds.height);
  scene?.resize(bounds.width, bounds.height);
}

function queryRequired<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Curvewalker could not find ${selector}.`);
  }
  return element;
}

syncHistoryButtons();
requestAnimationFrame(animate);
