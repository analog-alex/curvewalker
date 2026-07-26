# Curvewalker

Curvewalker is an interactive math landscape explorer for walking through curves and surfaces in the browser. It samples user-entered expressions and lets you move along the generated geometry in real time: the 2D Graph tab draws on a 2D canvas for crisp axes and labels, and the 3D Surface tab uses Three.js.

## Features

- Plot 2D functions on a proper math grid with π-denominated tick labels, arrowhead axes, and a live readout tooltip.
- Explore sampled 3D surfaces such as `sin(x) * cos(y)` and saddle fields.
- Reshape any expression with the `A`–`D` parameters, applied as `A·f(B·x + C) + D`.
- Inspect live coordinate, slope, signed curvature, and signed area (gradient and height on surfaces).
- Drive the marker with the pointer or the keyboard; pan and zoom the graph.
- Undo / redo expression and parameter changes.
- Enter custom math expressions powered by `mathjs`.

## Requirements

- [Bun](https://bun.sh/)

## Getting Started

Install dependencies:

```sh
bun install
```

Run the local development server:

```sh
bun run dev
```

Open the app at:

```txt
http://localhost:3000
```

## Scripts

- `bun run dev` starts the Bun development server.
- `bun run typecheck` checks the TypeScript project.
- `bun run build` creates a production build in `dist/`.

## Controls

- Move the pointer over the graph to place the marker; click to pin it.
- Use `A` / `D` or the left / right arrow keys to walk along curves.
- Use `W` / `A` / `S` / `D` or the arrow keys to move across surfaces.
- Drag to pan and scroll to zoom the 2D graph.
- `Pan` drags the view, `Orbit` follows the marker (orbits in 3D), `Free` leaves the view unlocked.
- Press `Enter` in the expression field to apply a custom expression.
- `⌘Z` / `Ctrl+Z` undoes, `⇧⌘Z` / `Ctrl+Shift+Z` redoes.

## Project Structure

```txt
src/
  engine/       expression sampling and walker state
  rendering/    plot2d.ts (2D canvas graph) and scene.ts (Three.js surface)
  styles/       app styles
docs/
  design.md     product and architecture notes
```

## Repository

```txt
git@github.com:analog-alex/curvewalker.git
```

## GitHub Pages

The `main` branch deploys automatically with GitHub Actions. In the repository settings, configure Pages to use GitHub Actions as the build and deployment source.

```txt
https://analog-alex.github.io/curvewalker/
```
