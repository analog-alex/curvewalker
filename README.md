# Curvewalker

Curvewalker is an interactive math landscape explorer for walking through curves and surfaces in the browser. It samples user-entered expressions, renders them with Three.js, and lets you move along the generated geometry in real time.

## Features

- Walk along 2D functions such as `sin(x)`, `x^2`, and Fourier-style waves.
- Explore sampled 3D surfaces such as `sin(x) * cos(y)` and saddle fields.
- Switch between side, cinematic, and free camera views.
- Inspect live values for position, derivative, curvature, gradient, and slope.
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

- Use `A` / `D` or the left / right arrow keys to walk along curves.
- Use `W` / `A` / `S` / `D` or the arrow keys to move across surfaces.
- Press `Enter` in the expression field to apply a custom expression.

## Project Structure

```txt
src/
  engine/       expression sampling and walker state
  rendering/    Three.js scene management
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
