# Curvewalker / Hilbert Garden — Design Document

## Vision

A real-time interactive mathematical environment where users can walk through mathematics.

Instead of static plots, mathematical objects become explorable spaces:
- curves become paths
- surfaces become terrain
- complex functions become color fields
- Hilbert spaces become geometric structures

The experience should feel closer to:
- a scientific instrument
- a dreamlike educational sandbox
- a “math landscape explorer”

than a traditional graphing calculator.

---

# High-Level Goals

## Primary Goals

- Beautiful real-time visualization
- Interactive exploration
- Educational intuition
- Smooth camera movement and traversal
- Extensible rendering architecture

## Non-Goals (Initially)

- CAS-level symbolic mathematics
- Formal theorem proving
- Scientific-grade simulation accuracy
- Massive datasets
- VR support (initially)

---

# Technology Stack

## Core

- TypeScript
- Vite
- three.js

## Math Engine

- math.js
  - expression parsing
  - evaluation
  - complex numbers

## UI

- React (optional but recommended)
- Zustand (state management)
- Tailwind (optional)
- lil-gui (debugging/dev controls)

## Future

- WebAssembly
- GPU compute
- GLSL custom shaders
- WebGPU renderer

---

# Rendering Architecture

txt Application  ├── Scene Manager  ├── Camera Controller  ├── Input System  ├── Math Engine  ├── Sampling Engine  ├── Visualization Modules  │     ├── 2D Curves  │     ├── 3D Surfaces  │     ├── Complex Functions  │     └── Hilbert Space  └── UI Layer 

---

# Core Modes

# 1. 2D Function Walking

## Description

Visualize functions:

txt y = f(x) 

The user controls a cursor that moves along the curve.

---

## Features

### Curve Rendering

Examples:
- sin(x)
- x^2
- exp(-x^2)
- tan(x)
- Fourier combinations

---

### Cursor Walker

Cursor moves along the function:
- keyboard
- mouse
- controller support later

---

### Live Information

Display:
- x
- y
- derivative
- curvature
- arc length

---

### Visual Aids

- tangent line
- normal vector
- coordinate grid
- animated trail

---

## Camera Modes

### Side Follow

Classic graph view.

### Cinematic Follow

Low-angle traversal along the curve.

### Free Camera

Orbit controls.

---

# 2. 3D Surface Exploration

## Description

Visualize:

txt z = f(x, y) 

The surface becomes traversable terrain.

---

## Features

### Surface Sampling

Generate mesh from sampled points.

### Terrain Navigation

Move across the surface:
- walk
- fly
- orbit

### Gradient Visualization

Display:
- gradient vector
- tangent plane
- contour lines

---

## Example Functions

txt sin(x) * cos(y) x^2 + y^2 exp(-(x^2 + y^2)) 

---

# 3. Complex Function Visualization

## Description

Visualize:

txt f(z) 

using domain coloring.

---

## Core Idea

Map:
- phase → hue
- magnitude → brightness/value

This creates a rich visual representation of complex mappings.

---

## Features

### Domain Coloring

Visualize:
- zeros
- poles
- singularities
- branch cuts

---

### Transformation View

Show how points transform under:

txt f(z) 

Examples:
- z^2
- 1/z
- exp(z)
- sin(z)

---

### Interactive Cursor

Hover over:
- input value
- output value
- magnitude
- phase

---

# 4. Hilbert Space Mode

## Description

Abstract visualization layer inspired by quantum mechanics and linear algebra.

This mode is intentionally artistic and conceptual.

---

# Goals

Help users develop intuition for:
- basis vectors
- orthogonality
- projections
- superposition
- wavefunctions

---

## Possible Visualizations

### State Vectors

Represent vectors as:
- arrows
- glowing trajectories
- oscillating structures

---

### Basis Decomposition

Visualize:

txt |ψ⟩ = a|0⟩ + b|1⟩ 

---

### Projection Animation

Show:
- measurement collapse
- vector projection
- probability amplitudes

---

### Wavefunction Mode

Display:
- standing waves
- probability densities
- Fourier decomposition

---

# Mathematical Engine

## Expression Parsing

Use:

ts math.evaluate(expression, scope) 

---

## Sampling Pipeline

txt Expression   → Evaluator   → Sampler   → Geometry Builder   → GPU Mesh 

---

## Adaptive Sampling (Future)

Increase resolution:
- near singularities
- high curvature areas
- steep gradients

---

# Interaction System

## Input

### Keyboard

- WASD
- arrows
- zoom
- camera toggle

### Mouse

- orbit
- inspect
- drag

---

## Cursor Philosophy

The cursor/avatar is important.

It transforms mathematics into:
- traversal
- movement
- geography

instead of passive observation.

---

# Visual Style

## Desired Feel

Mix of:
- scientific software
- retro educational software
- ambient dreamlike exploration
- PS2-era menu aesthetics
- synthwave mathematics

---

## Rendering Style

### Background

- dark
- subtle gradients
- volumetric fog later

### Lines

- glowing
- anti-aliased
- soft bloom

### Motion

- smooth easing
- slight inertia
- camera drift

---

# Audio

## Minimal Ambient Audio

- soft synth pads
- procedural tones
- reactive sound tied to functions

Examples:
- pitch tied to slope
- harmonics tied to frequency content

---

# Performance Strategy

## Initial

CPU sampling.

## Future

GPU-based:
- shader evaluation
- compute-based surfaces
- WebGPU acceleration

---

# Extensibility

Every visualization mode should implement:

ts interface VisualizationMode {   initialize(): void   update(delta: number): void   render(): void   dispose(): void } 

---

# Suggested Roadmap

# Phase 1 — MVP

## Goal

“Walk the sine wave.”

### Features

- 2D plotting
- expression input
- cursor traversal
- tangent visualization
- camera controls

---

# Phase 2 — 3D

- surface rendering
- terrain traversal
- contour lines
- lighting

---

# Phase 3 — Complex Analysis

- domain coloring
- poles/zeros
- transformations

---

# Phase 4 — Hilbert Garden

- vector spaces
- wavefunctions
- quantum-inspired visualization

---

# Potential Stretch Goals

## Shader Playground

Write GLSL functions live.

---

## Fourier Mode

Decompose signals visually.

---

## Differential Geometry

Visualize:
- geodesics
- curvature
- manifolds

---

## Multiplayer Exploration

Shared math environments.

---

# Inspirations

## Mathematical

- 3Blue1Brown
- Domain coloring demos
- Mathematica
- Desmos
- Geogebra

---

## Aesthetic

- Rez
- Antichamber
- NaissanceE
- PS2-era UI design
- scientific simulation software

---

# Final Philosophy

The project should make mathematics feel:
- spatial
- alive
- explorable
- emotionally resonant

The user should feel like they are:
- walking through ideas
- navigating structures
- exploring abstract worlds

rather than merely looking at graphs.
