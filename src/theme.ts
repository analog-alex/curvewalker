export type Theme = "light" | "dark";

export interface PlotPalette {
  background: string;
  gridMinor: string;
  gridMajor: string;
  axis: string;
  tick: string;
  label: string;
  axisLetter: string;
  curve: string;
  marker: string;
  guide: string;
  tangent: string;
  cardFill: string;
  cardBorder: string;
  cardShadow: string;
  cardInk: string;
  cardRule: string;
  surfaceLow: string;
  surfaceHigh: string;
  surfaceWire: string;
  labelHalo: string;
}

export const THEME_KEY = "curvewalker-theme";

const PLOT_VARS: Record<keyof PlotPalette, string> = {
  background: "--plot-bg",
  gridMinor: "--plot-grid-minor",
  gridMajor: "--plot-grid-major",
  axis: "--plot-axis",
  tick: "--plot-tick",
  label: "--plot-label",
  axisLetter: "--plot-axis-letter",
  curve: "--plot-curve",
  marker: "--plot-marker",
  guide: "--plot-guide",
  tangent: "--plot-tangent",
  cardFill: "--plot-card-fill",
  cardBorder: "--plot-card-border",
  cardShadow: "--plot-card-shadow",
  cardInk: "--plot-card-ink",
  cardRule: "--plot-card-rule",
  surfaceLow: "--plot-surface-low",
  surfaceHigh: "--plot-surface-high",
  surfaceWire: "--plot-surface-wire",
  labelHalo: "--plot-label-halo",
};

export function systemPrefersDark(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function getStoredPreference(): Theme | null {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null;
  }
}

export function resolveTheme(stored = getStoredPreference()): Theme {
  if (stored) {
    return stored;
  }
  return systemPrefersDark() ? "dark" : "light";
}

export function applyDocumentTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

export function persistTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage may be unavailable in private mode; theme still applies in-session.
  }
}

export function toggleTheme(): Theme {
  const next: Theme = resolveTheme() === "dark" ? "light" : "dark";
  applyDocumentTheme(next);
  persistTheme(next);
  return next;
}

export function readPlotPalette(): PlotPalette {
  const styles = getComputedStyle(document.documentElement);
  const palette = {} as PlotPalette;
  for (const [key, variable] of Object.entries(PLOT_VARS) as [keyof PlotPalette, string][]) {
    const value = styles.getPropertyValue(variable).trim();
    if (!value) {
      throw new Error(`Missing theme token ${variable}.`);
    }
    palette[key] = value;
  }
  return palette;
}

export function syncThemeMenuLabel(): void {
  const button = document.querySelector<HTMLButtonElement>('[data-action="toggle-theme"]');
  if (!button) {
    return;
  }
  const dark = resolveTheme() === "dark";
  button.textContent = dark ? "Light mode" : "Dark mode";
  button.setAttribute("aria-checked", String(dark));
}
