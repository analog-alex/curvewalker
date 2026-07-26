import type { SamplePoint, SampledCurve } from "../engine/types";
import type { PlotPalette } from "../theme";
import { readPlotPalette } from "../theme";

export interface PlotOptions {
  showGrid: boolean;
  showTooltip: boolean;
  showTangent: boolean;
  snapPi: boolean;
}

interface View {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

const FONT_SANS =
  'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_SERIF =
  '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, ui-serif, serif';

const MINUS = "\u2212";
const PI_STEPS = [
  Math.PI / 32,
  Math.PI / 16,
  Math.PI / 8,
  Math.PI / 4,
  Math.PI / 2,
  Math.PI,
  2 * Math.PI,
  4 * Math.PI,
  8 * Math.PI,
];

/** Default half-span on Y at reset; X is derived so one world unit is square. */
const DEFAULT_HALF_Y = 3.05;

/**
 * Flat 2D function plot drawn on a 2D canvas. Chosen over WebGL because the
 * design calls for crisp hairline axes, decimal (or optional π) tick labels
 * and text tooltips, all of which are cheap and pixel-sharp here.
 */
export class Plot2D {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private view: View = { xMin: -8.5, xMax: 8.5, yMin: -DEFAULT_HALF_Y, yMax: DEFAULT_HALF_Y };
  private width = 1;
  private height = 1;
  private curve?: SampledCurve;
  private marker?: SamplePoint;
  private curveVisible = true;
  private palette: PlotPalette = readPlotPalette();
  private options: PlotOptions = {
    showGrid: true,
    showTooltip: true,
    showTangent: false,
    snapPi: false,
  };

  constructor(canvas: HTMLCanvasElement) {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("This browser cannot provide a 2D canvas context.");
    }
    this.canvas = canvas;
    this.ctx = context;
  }

  setPalette(palette: PlotPalette): void {
    this.palette = palette;
  }

  resize(width: number, height: number): void {
    const prevWidth = this.width;
    const prevHeight = this.height;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(width, 1);
    this.height = Math.max(height, 1);
    this.canvas.width = Math.round(this.width * ratio);
    this.canvas.height = Math.round(this.height * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

    // Keep the plot center and world scale; only the window aspect changes.
    if (prevWidth <= 1 || prevHeight <= 1) {
      this.resetView();
      return;
    }

    const centerX = (this.view.xMin + this.view.xMax) / 2;
    const centerY = (this.view.yMin + this.view.yMax) / 2;
    const scale = (this.view.xMax - this.view.xMin) / prevWidth;
    this.setViewFromCenter(centerX, centerY, scale);
  }

  setCurve(curve: SampledCurve): void {
    this.curve = curve;
  }

  setMarker(point: SamplePoint | undefined): void {
    this.marker = point;
  }

  setCurveVisible(visible: boolean): void {
    this.curveVisible = visible;
  }

  setOptions(options: Partial<PlotOptions>): void {
    this.options = { ...this.options, ...options };
  }

  resetView(): void {
    const scale = (DEFAULT_HALF_Y * 2) / Math.max(this.height, 1);
    this.setViewFromCenter(0, 0, scale);
  }

  /** Frame the vertical extent of the curve, keeping a little breathing room. */
  fitToCurve(): void {
    if (!this.curve) {
      return;
    }

    const visible = this.curve.points.filter(
      (point) => point.valid && point.x >= this.view.xMin && point.x <= this.view.xMax,
    );
    if (visible.length === 0) {
      this.resetView();
      return;
    }

    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const point of visible) {
      min = Math.min(min, point.y);
      max = Math.max(max, point.y);
    }

    const span = Math.max(max - min, 0.5);
    const padding = span * 0.18;
    const centerX = (this.view.xMin + this.view.xMax) / 2;
    const centerY = (min + max) / 2;
    const scale = (span + padding * 2) / Math.max(this.height, 1);
    this.setViewFromCenter(centerX, centerY, scale);
  }

  centerOn(x: number, y: number, ease = 1): void {
    const halfX = (this.view.xMax - this.view.xMin) / 2;
    const halfY = (this.view.yMax - this.view.yMin) / 2;
    const centerX = this.view.xMin + halfX;
    const centerY = this.view.yMin + halfY;
    const nextX = centerX + (x - centerX) * ease;
    const nextY = centerY + (y - centerY) * ease;
    this.view = {
      xMin: nextX - halfX,
      xMax: nextX + halfX,
      yMin: nextY - halfY,
      yMax: nextY + halfY,
    };
  }

  panByPixels(dx: number, dy: number): void {
    const worldX = (dx / this.width) * (this.view.xMax - this.view.xMin);
    const worldY = (dy / this.height) * (this.view.yMax - this.view.yMin);
    this.view.xMin -= worldX;
    this.view.xMax -= worldX;
    this.view.yMin += worldY;
    this.view.yMax += worldY;
  }

  zoomAtPixel(px: number, py: number, factor: number): void {
    const anchorX = this.pxToX(px);
    const anchorY = this.pxToY(py);
    const spanX = (this.view.xMax - this.view.xMin) * factor;
    const spanY = (this.view.yMax - this.view.yMin) * factor;

    if (spanX < 1e-3 || spanX > 4000 || spanY < 1e-3 || spanY > 4000) {
      return;
    }

    const ratioX = (anchorX - this.view.xMin) / (this.view.xMax - this.view.xMin);
    const ratioY = (anchorY - this.view.yMin) / (this.view.yMax - this.view.yMin);
    this.view = {
      xMin: anchorX - spanX * ratioX,
      xMax: anchorX + spanX * (1 - ratioX),
      yMin: anchorY - spanY * ratioY,
      yMax: anchorY + spanY * (1 - ratioY),
    };
  }

  pxToX(px: number): number {
    return this.view.xMin + (px / this.width) * (this.view.xMax - this.view.xMin);
  }

  pxToY(py: number): number {
    return this.view.yMax - (py / this.height) * (this.view.yMax - this.view.yMin);
  }

  private xToPx(x: number): number {
    return ((x - this.view.xMin) / (this.view.xMax - this.view.xMin)) * this.width;
  }

  private yToPx(y: number): number {
    return ((this.view.yMax - y) / (this.view.yMax - this.view.yMin)) * this.height;
  }

  /** One world unit maps to the same pixel length on X and Y (square grid). */
  private setViewFromCenter(centerX: number, centerY: number, unitsPerPixel: number): void {
    const scale = Math.max(unitsPerPixel, 1e-9);
    const halfX = (this.width * scale) / 2;
    const halfY = (this.height * scale) / 2;
    this.view = {
      xMin: centerX - halfX,
      xMax: centerX + halfX,
      yMin: centerY - halfY,
      yMax: centerY + halfY,
    };
  }

  render(): void {
    const { ctx, palette } = this;
    ctx.save();
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, this.width, this.height);

    const { xTicks, yTicks } = this.resolveAxisTicks();

    if (this.options.showGrid) {
      this.drawGrid(xTicks, yTicks);
    }

    this.drawAxes(xTicks, yTicks);

    if (this.curve && this.curveVisible) {
      this.drawCurve(this.curve);
    }

    if (this.marker && this.marker.valid && this.curveVisible) {
      if (this.options.showTangent) {
        this.drawTangent(this.marker);
      }
      this.drawMarker(this.marker);
      if (this.options.showTooltip) {
        this.drawTooltip(this.marker);
      }
    }

    ctx.restore();
  }

  /* ---------------------------------------------------------------- ticks */

  /**
   * Same major/minor step on X and Y so the grid is square and labels match.
   * Snap-to-π only rewrites the X step (labels stay π fractions).
   */
  private resolveAxisTicks(): {
    xTicks: { major: number; minor: number };
    yTicks: { major: number; minor: number };
  } {
    const unitsPerPixel = (this.view.xMax - this.view.xMin) / Math.max(this.width, 1);
    const shared = niceNumber(unitsPerPixel * 120);
    const yTicks = { major: shared, minor: shared / 4 };

    if (this.options.snapPi) {
      const major =
        PI_STEPS.find((step) => step / unitsPerPixel >= 78) ?? PI_STEPS[PI_STEPS.length - 1];
      return { xTicks: { major, minor: major / 4 }, yTicks };
    }

    return { xTicks: yTicks, yTicks };
  }

  private drawGrid(
    xTicks: { major: number; minor: number },
    yTicks: { major: number; minor: number },
  ): void {
    const { ctx, palette } = this;
    ctx.save();
    ctx.lineWidth = 1;

    for (const [step, color] of [
      [xTicks.minor, palette.gridMinor],
      [xTicks.major, palette.gridMajor],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (const value of tickValues(this.view.xMin, this.view.xMax, step)) {
        const px = Math.round(this.xToPx(value)) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, this.height);
      }
      ctx.stroke();
    }

    for (const [step, color] of [
      [yTicks.minor, palette.gridMinor],
      [yTicks.major, palette.gridMajor],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (const value of tickValues(this.view.yMin, this.view.yMax, step)) {
        const py = Math.round(this.yToPx(value)) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(this.width, py);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawAxes(
    xTicks: { major: number; minor: number },
    yTicks: { major: number; minor: number },
  ): void {
    const { ctx, palette } = this;
    // Keep the axes on screen when the origin scrolls away, so labels stay readable.
    const axisY = clamp(Math.round(this.yToPx(0)) + 0.5, 20, this.height - 34);
    const axisX = clamp(Math.round(this.xToPx(0)) + 0.5, 46, this.width - 26);

    ctx.save();
    ctx.strokeStyle = palette.axis;
    ctx.fillStyle = palette.axis;
    ctx.lineWidth = 1.1;

    ctx.beginPath();
    ctx.moveTo(0, axisY);
    ctx.lineTo(this.width - 14, axisY);
    ctx.moveTo(axisX, this.height);
    ctx.lineTo(axisX, 14);
    ctx.stroke();

    drawArrowHead(ctx, this.width - 14, axisY, 0);
    drawArrowHead(ctx, axisX, 14, -Math.PI / 2);

    ctx.font = `italic 15px ${FONT_SERIF}`;
    ctx.fillStyle = palette.axisLetter;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("x", this.width - 20, axisY - 6);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("y", axisX + 8, 16);

    // x tick marks and labels
    ctx.strokeStyle = palette.tick;
    ctx.fillStyle = palette.label;
    ctx.lineWidth = 1;
    ctx.font = `13px ${FONT_SERIF}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    for (const value of tickValues(this.view.xMin, this.view.xMax, xTicks.major)) {
      const px = Math.round(this.xToPx(value)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, axisY - 4);
      ctx.lineTo(px, axisY + 4);
      ctx.stroke();

      const isOrigin = Math.abs(value) < xTicks.major / 8;
      const label = this.formatAxisValue(value);
      if (isOrigin) {
        ctx.textAlign = "right";
        ctx.fillText("0", px - 8, axisY + 8);
        ctx.textAlign = "center";
      } else {
        ctx.fillText(label, px, axisY + 8);
      }
    }

    // y tick marks and labels
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const value of tickValues(this.view.yMin, this.view.yMax, yTicks.major)) {
      if (Math.abs(value) < yTicks.major / 8) {
        continue;
      }
      const py = Math.round(this.yToPx(value)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(axisX - 4, py);
      ctx.lineTo(axisX + 4, py);
      ctx.stroke();
      ctx.fillText(formatDecimal(value), axisX - 11, py);
    }

    ctx.restore();
  }

  /* ---------------------------------------------------------------- curve */

  private drawCurve(curve: SampledCurve): void {
    const { ctx, palette } = this;
    // Generous vertical slack keeps steep segments (e.g. tan) heading off-screen
    // instead of terminating at the clip edge.
    const top = -this.height * 2;
    const bottom = this.height * 3;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.width, this.height);
    ctx.clip();

    ctx.strokeStyle = palette.curve;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();

    let drawing = false;
    for (const point of curve.points) {
      if (!point.valid) {
        drawing = false;
        continue;
      }

      const px = this.xToPx(point.x);
      const py = this.yToPx(point.y);
      if (py < top || py > bottom) {
        drawing = false;
        continue;
      }

      if (drawing) {
        ctx.lineTo(px, py);
      } else {
        ctx.moveTo(px, py);
        drawing = true;
      }
    }

    ctx.stroke();
    ctx.restore();
  }

  private drawTangent(point: SamplePoint): void {
    const { ctx, palette } = this;
    const length = (this.view.xMax - this.view.xMin) * 0.09;
    ctx.save();
    ctx.strokeStyle = palette.tangent;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(this.xToPx(point.x - length), this.yToPx(point.y - point.derivative * length));
    ctx.lineTo(this.xToPx(point.x + length), this.yToPx(point.y + point.derivative * length));
    ctx.stroke();
    ctx.restore();
  }

  private drawMarker(point: SamplePoint): void {
    const { ctx, palette } = this;
    const px = this.xToPx(point.x);
    const py = this.yToPx(point.y);
    const axisY = clamp(Math.round(this.yToPx(0)) + 0.5, 20, this.height - 34);

    ctx.save();

    ctx.strokeStyle = palette.guide;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, axisY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = palette.marker;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `13px ${FONT_SERIF}`;
    ctx.fillStyle = palette.marker;
    ctx.textBaseline = "middle";
    const label = `(${this.formatAxisValue(point.x)}, ${point.y.toFixed(3)})`;
    const flip = px + 14 + ctx.measureText(label).width > this.width - 12;
    ctx.textAlign = flip ? "right" : "left";
    ctx.fillText(label, flip ? px - 14 : px + 14, py - 1);

    ctx.restore();
  }

  private drawTooltip(point: SamplePoint): void {
    const { ctx, palette } = this;
    const lines = [`f(x) = ${point.y.toFixed(3)}`, `Slope = ${point.derivative.toFixed(3)}`];
    const heading = `x = ${this.formatAxisValue(point.x)}`;

    const paddingX = 16;
    const paddingY = 14;
    const lineHeight = 21;
    ctx.save();
    ctx.font = `italic 14px ${FONT_SERIF}`;
    let contentWidth = ctx.measureText(heading).width;
    ctx.font = `14px ${FONT_SERIF}`;
    for (const line of lines) {
      contentWidth = Math.max(contentWidth, ctx.measureText(line).width);
    }

    const boxWidth = contentWidth + paddingX * 2;
    const boxHeight = paddingY * 2 + lineHeight * (lines.length + 1) + 10;
    const markerX = this.xToPx(point.x);
    const markerY = this.yToPx(point.y);
    let boxX = markerX + 34;
    let boxY = markerY + 30;

    if (boxX + boxWidth > this.width - 12) {
      boxX = markerX - 34 - boxWidth;
    }
    if (boxY + boxHeight > this.height - 12) {
      boxY = markerY - 30 - boxHeight;
    }
    boxX = clamp(boxX, 12, Math.max(12, this.width - boxWidth - 12));
    boxY = clamp(boxY, 12, Math.max(12, this.height - boxHeight - 12));

    ctx.shadowColor = palette.cardShadow;
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = palette.cardFill;
    roundedRect(ctx, boxX, boxY, boxWidth, boxHeight, 10);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1;
    roundedRect(ctx, boxX + 0.5, boxY + 0.5, boxWidth - 1, boxHeight - 1, 10);
    ctx.stroke();

    let cursorY = boxY + paddingY + lineHeight / 2;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `italic 14px ${FONT_SERIF}`;
    ctx.fillStyle = palette.marker;
    ctx.fillText(heading, boxX + paddingX, cursorY);

    cursorY += lineHeight / 2 + 10;
    ctx.strokeStyle = palette.cardRule;
    ctx.beginPath();
    ctx.moveTo(boxX + paddingX, Math.round(cursorY) + 0.5);
    ctx.lineTo(boxX + boxWidth - paddingX, Math.round(cursorY) + 0.5);
    ctx.stroke();

    cursorY += lineHeight / 2;
    ctx.font = `14px ${FONT_SERIF}`;
    ctx.fillStyle = palette.cardInk;
    for (const line of lines) {
      ctx.fillText(line, boxX + paddingX, cursorY);
      cursorY += lineHeight;
    }

    ctx.restore();
  }

  private formatAxisValue(value: number): string {
    return this.options.snapPi ? formatPiMultiple(value) : formatDecimal(value);
  }
}

/* ------------------------------------------------------------------ helpers */

function tickValues(min: number, max: number, step: number): number[] {
  if (!Number.isFinite(step) || step <= 0) {
    return [];
  }
  const values: number[] = [];
  const start = Math.ceil(min / step);
  const end = Math.floor(max / step);
  // Guard against pathological zoom levels producing millions of lines.
  if (end - start > 4000) {
    return [];
  }
  for (let index = start; index <= end; index += 1) {
    values.push(index * step);
  }
  return values;
}

function niceNumber(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) {
    return 1;
  }
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const normalized = raw / magnitude;
  const multiplier = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

/** Renders values as π fractions when they are close to one, e.g. "3π/2". */
export function formatPiMultiple(value: number): string {
  if (Math.abs(value) < 1e-9) {
    return "0";
  }

  const ratio = value / Math.PI;
  for (const denominator of [1, 2, 3, 4, 6, 8, 12, 16]) {
    const scaled = ratio * denominator;
    if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
      continue;
    }

    const rounded = Math.round(scaled);
    const sign = rounded < 0 ? MINUS : "";
    const divisor = greatestCommonDivisor(Math.abs(rounded), denominator);
    const numerator = Math.abs(rounded) / divisor;
    const reduced = denominator / divisor;
    const head = numerator === 1 ? "\u03c0" : `${numerator}\u03c0`;
    return reduced === 1 ? `${sign}${head}` : `${sign}${head}/${reduced}`;
  }

  return formatDecimal(value);
}

function formatDecimal(value: number): string {
  if (Math.abs(value) < 1e-9) {
    return "0";
  }
  const magnitude = Math.abs(value);
  const digits = magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : magnitude >= 1 ? 2 : 3;
  const fixed = value.toFixed(digits);
  // Only trim inside a fractional part, otherwise "100" would collapse to "1".
  const text = fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed;
  return text.startsWith("-") ? `${MINUS}${text.slice(1)}` : text;
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? Math.max(a, 1) : greatestCommonDivisor(b, a % b);
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.arcTo(x + width, y, x + width, y + r, r);
  ctx.lineTo(x + width, y + height - r);
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
  ctx.lineTo(x + r, y + height);
  ctx.arcTo(x, y + height, x, y + height - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rotation: number,
): void {
  const size = 7;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.45);
  ctx.lineTo(-size, size * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
