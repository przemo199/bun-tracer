# AGENTS.md

This file provides guidance for AI coding agents working in `bun-tracer`.

## Project Overview

`bun-tracer` is a TypeScript + Bun implementation of Jamis Buck's _The Ray Tracer Challenge_, specifically architected for **Bun's experimental AOT compiler (`bun compile` / `bun build --compile --aot`)** to achieve substantially higher performance than plain JIT TypeScript (`bun run`).

### Runtime Requirement

This repository targets **Bun canary** (`bun upgrade --canary`, tested on `1.5.0-canary.1+11f320e47`) because `bun compile` (AOT), `bun compile --explain`, `bun test --aot`, `bun check`, and `bun fmt` are canary features.

## Monorepo Layout

- `packages/ray-tracer/` (`@bun-tracer/ray-tracer`): Pure TypeScript ray tracer library.
  - `src/primitives/`: Immutable value objects (`Point`, `Vector`, `Color`, `Coordinates`, `Light`, 4×4 `Matrix` with 16 flat `readonly` fields, `Transformations`).
  - `src/composites/`: `Ray`, `Intersection`, `Intersections` (parallel flat `Float64Array` `distances` + `shapes[]` scratch buffer), `ComputedHit`, `Material`, `World`, `Canvas`, `Camera`.
  - `src/shapes/`: `ShapeBase`, closed `Shape` union with `instanceof` dispatch (`Shape.ts`), `BoundingBox`, `Sphere`, `Plane`, `Cube`, `Cylinder`, `Cone`, `Triangle`, `Group`, `ConstructiveSolidGeometry`.
  - `src/color-providers/`: `ColorProviderBase`, closed `ColorProvider` union (`ColorProvider.ts`), 3D patterns (`StripePattern`, `GradientPattern`, `RingPattern`, `CheckerPattern`, `ComplexPattern`), UV mappings (`PlanarMapping`, `SphericalMapping`, `CylindricalMapping`, `CubeFace`), UV textures (`UvCheckers`, `UvAlignCheck`, `UvImage`, `TextureMap`, `CubeMap`).
  - `src/parallel/`: Binary `DataView` scene serializer (`sceneCodec.ts`), `SharedArrayBuffer` + `Atomics` row-stealing worker pool (`renderParallel.ts`), and Web Worker entry (`render-worker.ts`).
- `packages/cli/` (`@bun-tracer/cli`): Synchronous YAML scene parser (`SceneLoader.ts` with `yaml` AST `LineCounter` for `file:line:column` diagnostics), CLI entry (`main.ts`, `cli.ts`), co-located worker entry (`render-worker.ts`), CLI e2e tests, and 9 golden-image tests.
- `benchmarks/` (`@bun-tracer/benchmarks`): Pure-TS AOT-compatible microbenchmark suite (45 benchmarks, Xoshiro256++ fixed-seed 1024-item batches, call-site pollution, `--save-baseline` / `--baseline` statistical verdicts).
- `rendered_images/`: Full-resolution PNG renders of all 9 example scenes displayed in `README.md`.
- `scenes/`: 9 YAML example scenes.
- `scripts/`: Windows core-pinned benchmark runner (`bench.cmd`) and whole-scene JIT-vs-AOT comparator (`compare-renders.ts`).

## Essential Commands

```sh
# Quality gates
bun run fmt:check        # Format check (bunfig.toml)
bun run fmt              # Auto-format workspace
bun run lint             # oxlint (strict rules, 0 warnings / 0 errors)
bun run check            # Type-check all 4 composite TS projects (bun check -b)

# Tests
bun test                 # All unit, parallel parity, CLI e2e, and 9 golden tests (JIT)
bun run test:aot         # Same test suite compiled ahead of time (bun test --aot)
UPDATE_GOLDEN=1 bun test packages/cli/test/golden.test.ts          # POSIX: regenerate golden PNGs
$env:UPDATE_GOLDEN="1"; bun test packages/cli/test/golden.test.ts  # PowerShell: regenerate golden PNGs

# Build & AOT Audit
bun run build:aot        # Build AOT standalone binary -> out/bun-tracer(.exe)
bun run build:explain    # Build AOT binary + dump Bun AOT compiler optimization audit
bun run build:jit        # Build JIT standalone binary -> out/bun-tracer-jit(.exe)

# Rendering (.png or .ppm output)
bun run render -- scenes/cover.yaml out/cover.png
./out/bun-tracer scenes/cover.yaml out/cover.png -r parallel -w 8

# Benchmarking
bun run bench -- --smoke                           # Fast smoke check (JIT)
bun run bench:compile                              # Build out/bun-tracer-bench(.exe)
bun run bench:explain                              # Audit AOT codegen on benchmarks
scripts\bench.cmd --aot --save-baseline before     # Core-pinned AOT run on Windows
scripts\bench.cmd --aot Intersect --baseline before
bun run scripts/compare-renders.ts --scene scenes/cover.yaml --width 640 --height 640 --runs 5 --mode parallel
```

## Bun AOT Engineering Rules

Every rule below was directly measured with `bun compile --explain` and verified on whole-scene renders and microbenchmarks:

1. **Always audit hot-path changes with `bun run build:explain` and `bun run bench:explain`.**
   Watch for `warn:` diagnostics (especially `exposed-object` and `missing-field`) and the `% of property accesses in your code run at full speed` metric.
2. **Never pass deeply nested union object trees to external built-ins (`postMessage`, `console.log`, `JSON.stringify`).**
   Passing a JS DTO tree of shapes/materials/patterns to `Worker.postMessage` poisoned global class layouts and caused a >10× AOT slowdown even when the branch was untaken. Keep `sceneCodec.ts` encoding to flat binary `SharedArrayBuffer`-backed `Uint8Array` + `SharedArrayBuffer` pixel buffers, and coerce every `DataView.get*()` return with `Number(...)` so decoded values carry proven `number` types.
3. **Never mix heterogeneous types in JS arrays, tuple arrays (`[string, ColorProvider]`), or `Map` entry destructuring (`for (const [k, v] of map)`), and always coerce parsed values at library boundaries.**
   Bun AOT merges element types across an array and across generic container types (`Ref<T>`), and iterating `Map` entries yields heterogeneous `[string, T]` tuples. Mixing unrelated object-literal shapes in `SceneLoader.ts` or passing uncoerced YAML-parsed values into `Point`/`Vector`/`Matrix`/`Material`/`Camera` constructors contaminated hot ray-tracer field types and caused a >3.5× whole-scene AOT slowdown. Keep parser arrays monomorphic (separate `defines[]`/`cameras[]`/`lights[]`/`shapes[]` arrays, uniform `StepDef` shape) and coerce boundary primitives with `Number(...)` / `Boolean(...)`.
4. **Avoid generic higher-order wrappers (`batch<T>`, `filledArray<T>`) across unrelated classes and avoid `Array.from()` / `.map()` on hot class instances.**
   Bun AOT does not monomorphize generic helpers per `T`; use monomorphic `for` + `push()` loops so arrays keep exact element types.
5. **Use closed unions + static dispatch on hot paths instead of abstract virtual methods or `Symbol.iterator`.**
   `Shape` dispatches via `instanceof` helpers (`intersectShape`, `normalAtShape`), `ColorProvider`/`Mapping`/`UvPattern` dispatch via discriminated-union `switch (*.kind)` helpers (`colorAtColorProvider`, `mapPoint`, `colorAtUvPattern`), and `Intersections` stores flat parallel `Float64Array` `distances` + `shapes: Shape[]` buffers with `hitIndex()` + `prepareComputationsForHit()` to avoid per-ray `Intersection` allocations.
6. **Keep scene loading and benchmark loading synchronous where practical.**
   Avoiding unnecessary `async`/`await` boundaries on `loadScene`/`parseScene` preserves static return types across module boundaries.
7. **Bundle Worker entry points in the same directory as the CLI entry point.**
   Both `packages/cli/src/main.ts` and `packages/cli/src/render-worker.ts` must be passed to `bun compile` and `bun build --compile` so `new URL("./render-worker.ts", import.meta.url)` resolves cleanly inside `bunfs`.
8. **Do not add a `package.json` script literally named `"compile"`.**
   It shadows the built-in `bun compile` subcommand; keep `build:aot`, `build:explain`, `build:jit`.

## Coding & Repository Conventions

- **Strict TypeScript & Lint:** No `any`, no `!` non-null assertions, explicit `import type`, `override` on overridden base methods (`toString`), `readonly` fields on immutable primitives, exact `equals()` plus explicit `coarseEquals(other, epsilon)`.
- **Deny-All `.gitignore`:** `.gitignore` starts with `*` and `!*/` and explicitly allowlists tracked paths. When introducing a new file extension or top-level directory that should be tracked, add an explicit allowlist rule to `.gitignore` and verify with `git status`.
- **No Native Addons:** Image encoding/decoding (`fast-png`, `jpeg-js`) and YAML parsing (`yaml`) must stay pure JS/TS so standalone AOT binaries remain single-file portable executables.
- **Tracked Renders:** Keep `out/` and `.benchmarks/` untracked; only the 240px golden references in `packages/cli/test/golden/*.png` and the 9 README showcase renders in `rendered_images/*.png` are committed.
- **Git Hygiene:** Do not commit or push unless explicitly requested by the user.
