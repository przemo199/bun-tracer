# bun-tracer

[![CI](https://github.com/przemo199/bun-tracer/actions/workflows/ci.yml/badge.svg)](https://github.com/przemo199/bun-tracer/actions/workflows/ci.yml)

A TypeScript + Bun implementation of Jamis Buck's [_The Ray Tracer Challenge_](http://raytracerchallenge.com/), engineered for **Bun's experimental AOT compiler (`bun compile`)** to outperform plain JIT TypeScript while keeping full type safety, parallel multi-worker rendering, and single-file portable binaries.

![Cover scene](rendered_images/cover.png)

## Features

- **Primitives & Transforms:** Immutable `Point`, `Vector`, `Color`, `Coordinates`, `Light`, flat 16-field 4×4 `Matrix`, `translation`, `scaling`, `rotationX/Y/Z`, `shearing`, `viewTransform`, and `chain`.
- **Shapes & Acceleration:** `Sphere`, `Plane`, `Cube`, `Cylinder` (open/closed, truncated), `Cone` (open/closed, truncated), `Triangle`, hierarchical `Group` with `BoundingBox` (AABB) BVH subdivision (`divide`), and `ConstructiveSolidGeometry` (CSG `union`, `intersection`, `difference`).
- **Shading & Optics:** Phong illumination, multiple point lights, per-material `castsShadow` toggle, hard shadows with early-exit occlusion tests, reflections, refractions with Snell's law + Schlick Fresnel approximation, and bounded recursion (`MAX_REFLECTION_ITERATIONS = 6`).
- **Patterns & Textures:** 3D patterns (`StripePattern`, `GradientPattern`, `RingPattern`, `CheckerPattern`, nested `ComplexPattern`), UV mappings (`PlanarMapping`, `SphericalMapping`, `CylindricalMapping`, `CubeFace`), UV patterns (`UvCheckers`, `UvAlignCheck`, `UvImage` PNG/JPEG), `TextureMap`, and `CubeMap`.
- **Parallel Worker Renderer:** Multi-threaded rendering via Web `Worker` pool, `SharedArrayBuffer` pixel canvas, `Atomics.add` dynamic row stealing, and a zero-copy binary `DataView` scene codec (`encodeScene` / `decodeScene`) that produces byte-identical PNGs to serial mode.
- **YAML Scene Loader & CLI:** Strict YAML parser with exact `file:line:column` error reporting, named `define` inheritance (`extend`), relative texture resolution with caching, PNG & PPM output, and live TTY progress reporting.
- **Pure-TS Portable Builds:** Zero native addons (`yaml`, `fast-png`, `jpeg-js`), compiling cleanly into standalone AOT executables with `bun compile`.

## Prerequisites

Requires **Bun canary** (tested with `1.5.0-canary.1+11f320e47`):

```sh
bun upgrade --canary
bun install
```

## Quick Start

### Run Directly (JIT)

```sh
bun run render -- scenes/cover.yaml out/cover.png
```

### Build & Run AOT Binary (`bun compile`)

```sh
bun run build:aot
./out/bun-tracer scenes/cover.yaml out/cover.png   # out\bun-tracer.exe on Windows cmd.exe
```

### CLI Usage

```text
Usage: bun-tracer [OPTIONS] <SCENE_PATH> <IMAGE_OUTPUT_PATH>

Arguments:
  <SCENE_PATH>         YAML scene file to render
  <IMAGE_OUTPUT_PATH>  Where to write the rendered image (.png or .ppm)

Options:
  -r, --rendering-mode <MODE>  Rendering mode: serial or parallel [default: parallel]
  -w, --workers <N>            Worker count in parallel mode (1-256)
  -q, --quiet                  Print nothing, including progress output
  -h, --help                   Show this help message and exit
  -V, --version                Print version and exit
```

Example scenes in `scenes/`: `cover.yaml`, `cylinders.yaml`, `metal.yaml`, `reflect_refract.yaml`, `refraction.yaml`, `shadow_puppets.yaml`, `table.yaml`, `textures.yaml`, and `three_sphere_scene.yaml`.

> **YAML Scene Schema Scope:** Additional library primitives (`Triangle`, `Group` BVH, `ConstructiveSolidGeometry`, `ComplexPattern`) are available directly via the `@bun-tracer/ray-tracer` TypeScript API and are not yet exposed in the YAML scene schema.

## Scene Files

Scenes use the YAML format from the book: a list of entries that either `add` something to the scene or `define` a reusable material, transform, or color.

```yaml
- add: camera
  width: 800
  height: 600
  field-of-view: 1.05
  from: [0, 1.5, -5]
  to: [0, 1, 0]
  up: [0, 1, 0]

- add: light
  at: [-10, 10, -10]
  intensity: [1, 1, 1]

- define: glass-material
  value:
    color: [0.1, 0.1, 0.1]
    transparency: 0.9
    refractive-index: 1.5
    reflective: 0.9

- add: plane
  material:
    pattern:
      type: checkers
      colors: [[1, 1, 1], [0, 0, 0]]

- add: sphere
  material: glass-material
  transform:
    - [scale, 0.5, 0.5, 0.5]
    - [translate, 0, 1, 0]
```

- **Shapes:** `plane`, `sphere`, `cube`, and `cylinder`/`cone` (with optional `min`, `max`, `closed`). Any shape can set `shadow: false`.
- **Transforms** apply in list order: `scale`, `translate` (x, y, z), `rotate-x`/`-y`/`-z` (radians), `shear` (xy, xz, yx, yz, zx, zy), or the name of a defined transform.
- **Materials:** `color`, `pattern`, `ambient`, `diffuse`, `specular`, `shininess`, `reflective`, `transparency`, `refractive-index`, `casts-shadow`. A defined or inline material can `extend` another defined material.
- **Patterns:** `stripes`, `gradient`, `rings`, `checkers`, each with two `colors` and an optional `transform`.
- **Texture maps:** `type: map` with a `mapping` (`planar`, `spherical`, `cylindrical`), an optional `transform`, and a `uv_pattern`:
  - `checkers` with `width`, `height`, and two `colors`;
  - `align_check` with `colors` `main`, `ul`, `ur`, `bl`, `br`;
  - `image` with a PNG or JPEG `file`, relative to the scene file.

  `mapping: cube` takes one UV pattern per face instead: `left`, `front` (+z), `right`, `back`, `up`, and `down`. As in the book, faces are upright when seen from inside the cube (a skybox), so from outside they appear mirrored.

  ```yaml
  pattern:
    type: map
    mapping: spherical
    uv_pattern:
      type: image
      file: textures/earth.png
  ```

More examples are in [`scenes/`](scenes).

## Performance: `bun compile` (AOT) vs `bun run` (JIT)

Measured on Windows x64 with Bun `1.5.0-canary.1+11f320e47`. All render variants produce **byte-identical PNG outputs**.

### Whole-Scene Renders (`scripts/compare-renders.ts`, alternating runs)

| Scene                                      | Mode       | `bun run` (JIT) Render / Wall | `bun build --compile` (JIT) Render / Wall | `bun compile` (AOT) Render / Wall | AOT Speedup (Render / Wall) |
| ------------------------------------------ | ---------- | ----------------------------: | ----------------------------------------: | --------------------------------: | --------------------------: |
| `cover.yaml` (320×320, 5 runs)             | `serial`   |               0.320s / 0.723s |                           0.313s / 0.376s |               **0.180s / 0.207s** |           **1.78× / 3.49×** |
| `cover.yaml` (640×640, 5 runs)             | `parallel` |               0.467s / 0.997s |                           0.470s / 0.630s |               **0.145s / 0.200s** |           **3.22× / 4.99×** |
| `reflect_refract.yaml` (640×480, 5 runs)   | `parallel` |               0.528s / 1.068s |                           0.521s / 0.694s |               **0.167s / 0.236s** |           **3.16× / 4.53×** |
| `cover.yaml` (3840×3840 full-size, 3 runs) | `parallel` |               8.093s / 9.300s |                           8.300s / 9.384s |               **5.411s / 6.118s** |           **1.50× / 1.52×** |

> Short-to-medium parallel renders get the largest AOT boost (3.16×–3.22× render, up to 4.99× wall-clock) by eliminating per-worker JSC JIT warmup across worker threads; at full 3840×3840 steady state (14.7M pixels), AOT sustains a **1.50×** pure-render speedup over `bun run` (**1.53×** over `bun build --compile`) and **1.52×** wall-clock speedup including PNG encoding.

### Microbenchmarks (`benchmarks/`, 45 cases, 43 improved under AOT, 0 regressed)

Selected means from core-pinned runs (`scripts\bench.cmd`, `--warmup 120 --measure 80 --samples 7`, 92.0% full-speed property accesses under `bun compile --explain`):

| Benchmark                                    | `bun run` (JIT) | `bun compile` (AOT) |   Speedup |
| -------------------------------------------- | --------------: | ------------------: | --------: |
| `VectorBenchmark.reflect`                    |         8.90 ns |         **5.98 ns** | **1.49×** |
| `ColorBenchmark.hadamard`                    |         8.27 ns |         **5.53 ns** | **1.50×** |
| `MatrixBenchmark.mulMatrix`                  |        53.26 ns |        **27.08 ns** | **1.97×** |
| `MatrixBenchmark.transpose`                  |        23.59 ns |        **13.45 ns** | **1.75×** |
| `MatrixBenchmark.inverse`                    |        45.14 ns |        **29.38 ns** | **1.54×** |
| `IntersectBenchmark.sphere/hit`              |        56.74 ns |        **14.47 ns** | **3.92×** |
| `IntersectBenchmark.sphere/miss`             |        52.44 ns |         **8.52 ns** | **6.15×** |
| `IntersectBenchmark.plane/hit`               |        49.36 ns |         **8.27 ns** | **5.97×** |
| `IntersectBenchmark.cube/hit`                |        62.66 ns |        **13.77 ns** | **4.55×** |
| `IntersectBenchmark.cube/miss`               |        53.60 ns |         **8.70 ns** | **6.16×** |
| `IntersectBenchmark.triangle/miss`           |        57.62 ns |        **10.56 ns** | **5.46×** |
| `IntersectBenchmark.group-bvh`               |       336.97 ns |        **80.50 ns** | **4.19×** |
| `NormalAtBenchmark.sphere`                   |        37.19 ns |        **16.60 ns** | **2.24×** |
| `IntersectionsBenchmark.prepareComputations` |        98.25 ns |        **53.71 ns** | **1.83×** |
| `LightingBenchmark.phong`                    |        27.13 ns |        **14.15 ns** | **1.92×** |
| `LightingBenchmark.pattern`                  |        64.15 ns |        **37.03 ns** | **1.73×** |
| `ColorProviderBenchmark.gradient`            |        46.63 ns |        **20.74 ns** | **2.25×** |

### Test Suite Speed

| Command                               | Tests                                     |                 Duration |
| ------------------------------------- | ----------------------------------------- | -----------------------: |
| `bun test` (JIT)                      | 74 pass (675 assertions, 9 golden scenes) |                    2.71s |
| `bun run test:aot` (`bun test --aot`) | 74 pass (675 assertions, 9 golden scenes) | **1.75s (1.55× faster)** |

## Development & Benchmarking

```sh
# Format, lint, type-check, and test
bun run fmt:check
bun run lint
bun run check
bun test
bun run test:aot

# Audit AOT codegen
bun run build:explain
bun run bench:explain

# Run microbenchmarks (JIT or AOT, with optional baseline comparison)
bun run bench -- --list
bun run bench -- --smoke
bun run bench:compile
./out/bun-tracer-bench --save-baseline main        # out\bun-tracer-bench.exe on Windows cmd.exe
./out/bun-tracer-bench Intersect --baseline main

# Windows core-pinned benchmark runner
scripts\bench.cmd --aot
scripts\bench.cmd --jit

# Compare whole-scene renders across bun run, bun build --compile, and bun compile
bun run scripts/compare-renders.ts --scene scenes/cover.yaml --width 640 --height 640 --runs 5 --mode parallel
```

Contributor and AI-agent guidelines — Bun AOT rules, code conventions, testing, and benchmarking — are in [AGENTS.md](AGENTS.md).

## Workspace Architecture

```text
bun-tracer/
├── packages/
│   ├── ray-tracer/   # Core library (@bun-tracer/ray-tracer): primitives, composites, shapes, patterns, parallel worker engine
│   └── cli/          # YAML scene loader, CLI binary (@bun-tracer/cli), e2e tests, and 9 golden PNG references
├── benchmarks/       # Pure-TS AOT-compatible microbenchmark suite (45 cases)
├── rendered_images/  # Full-resolution PNG renders of the example scenes
├── scenes/           # 9 YAML example scenes
└── scripts/          # Windows core-pinned bench.cmd and JIT-vs-AOT render comparison harness
```

## Examples

![Reflect and refract scene](rendered_images/reflect_refract.png)

![Textures scene](rendered_images/textures.png)

![Refraction scene](rendered_images/refraction.png)

![Metal scene](rendered_images/metal.png)

![Cylinders scene](rendered_images/cylinders.png)

![Table scene](rendered_images/table.png)

![Three sphere scene](rendered_images/three_sphere_scene.png)

![Shadow puppets scene](rendered_images/shadow_puppets.png)

## Related Implementations

| Repository                                                                      | Language / Runtime   | Highlights                                                                           |
| ------------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------ |
| [ray-tracer-challenge-rs](https://github.com/przemo199/ray-tracer-challenge-rs) | Rust                 | Const-generic matrices, extensible trait objects, `rayon` parallelism, zero `unsafe` |
| [k-tracer](https://github.com/przemo199/k-tracer)                               | Kotlin / JVM         | Kotlin Toolchain, value classes, BVH `Group` & CSG, JMH benchmarks                   |
| **bun-tracer** _(this repo)_                                                    | TypeScript / Bun AOT | `bun compile` AOT optimization, `SharedArrayBuffer` workers, BVH `Group` & CSG       |
