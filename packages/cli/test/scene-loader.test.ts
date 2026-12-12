import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import {
  Canvas,
  Color,
  Cone,
  GradientPattern,
  Point,
  RingPattern,
  TextureMap,
  UvImage,
} from "@bun-tracer/ray-tracer";
import { SceneError, loadScene, parseScene } from "../src/index.ts";

const REPO_ROOT = resolve(import.meta.dir, "../../..");
const SCENES_DIR = resolve(REPO_ROOT, "scenes");

function expectSceneError(yaml: string, pattern: RegExp): void {
  try {
    parseScene(yaml, "test.yaml", SCENES_DIR);
    throw new Error("Expected parseScene to fail");
  } catch (err: unknown) {
    expect(err).toBeInstanceOf(SceneError);
    expect((err as SceneError).message).toMatch(pattern);
  }
}

describe("SceneLoader", () => {
  test("every example scene in scenes/ loads cleanly", () => {
    const files = readdirSync(SCENES_DIR)
      .filter((name) => name.endsWith(".yaml"))
      .toSorted();
    expect(files.length).toBe(9);

    for (const file of files) {
      const scene = loadScene(resolve(SCENES_DIR, file));
      expect(scene.camera.horizontalSize).toBeGreaterThan(0);
      expect(scene.camera.verticalSize).toBeGreaterThan(0);
      expect(scene.world.lights.length).toBeGreaterThan(0);
      expect(scene.world.shapes.length).toBeGreaterThan(0);
    }
  });

  test("reports file:line:column for unknown keys, undefined names, and singular transforms", () => {
    // Unknown key in material
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: sphere
  material:
    colr: [1, 0, 0]
`,
      /^test\.yaml:11:5: Unknown key `colr`/,
    );

    // Undefined material
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: sphere
  material: missing-mat
`,
      /^test\.yaml:10:13: undefined material `missing-mat`/,
    );

    // Non-invertible transform
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: sphere
  transform:
    - [scale, 1, 0, 1]
`,
      /^test\.yaml:11:7: Transform `scale` is not invertible/,
    );

    // Extend on non-material
    expectSceneError(
      `
- define: red
  extend: other
  value: [1, 0, 0]
`,
      /^test\.yaml:3:11: `red`: only materials can use `extend`/,
    );

    // min/max on sphere
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: sphere
  min: 0
`,
      /^test\.yaml:10:8: `min`, `max` and `closed` only apply to cylinders and cones/,
    );

    // Missing camera
    expectSceneError(
      `
- add: sphere
`,
      /^test\.yaml: the scene has no camera/,
    );

    // Duplicate camera
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
`,
      /^test\.yaml:9:3: the scene has more than one camera/,
    );

    // Missing texture file
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: sphere
  material:
    pattern:
      type: map
      mapping: spherical
      uv_pattern:
        type: image
        file: does-not-exist.png
`,
      /^test\.yaml:16:15: cannot load texture .*no such file/,
    );
  });

  test("resolves relative image textures and caches repeated loads", async () => {
    const outRoot = resolve(REPO_ROOT, "out");
    await mkdir(outRoot, { recursive: true });
    const tmpDir = await mkdtemp(resolve(outRoot, "test-scene-loader-"));
    try {
      const texCanvas = new Canvas(2, 2);
      texCanvas.fillColor(Color.GREEN);
      await texCanvas.saveAsPng(resolve(tmpDir, "green.png"));

      const scene = parseScene(
        `
- add: camera
  width: 16
  height: 16
  field-of-view: 1.0
  from: [0, 0, -4]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: light
  at: [-5, 5, -5]
  intensity: [1, 1, 1]
- add: sphere
  material:
    pattern:
      type: map
      mapping: spherical
      uv_pattern:
        type: image
        file: green.png
- add: sphere
  transform:
    - [translate, 2, 0, 0]
  material:
    pattern:
      type: map
      mapping: spherical
      uv_pattern:
        type: image
        file: green.png
`,
        "inline.yaml",
        tmpDir,
      );

      expect(scene.world.shapes.length).toBe(2);
      const tex1 = scene.world.shapes[0]?.material.colorProvider;
      const tex2 = scene.world.shapes[1]?.material.colorProvider;
      expect(tex1).toBeInstanceOf(TextureMap);
      expect(tex2).toBeInstanceOf(TextureMap);
      if (tex1 instanceof TextureMap && tex2 instanceof TextureMap) {
        expect(tex1.uvPattern).toBeInstanceOf(UvImage);
        expect(tex1.uvPattern).toBe(tex2.uvPattern);
      }

      const rendered = scene.camera.render(scene.world);
      const center = rendered.getPixel(8, 8);
      expect(center.green).toBeGreaterThan(center.red);
      expect(center.green).toBeGreaterThan(center.blue);

      // Corrupt image file throws SceneError
      const corruptPath = resolve(tmpDir, "corrupt.png");
      await Bun.write(corruptPath, new Uint8Array([0, 1, 2, 3]));
      try {
        parseScene(
          `
- add: camera
  width: 8
  height: 8
  field-of-view: 1.0
  from: [0, 0, -4]
  to: [0, 0, 0]
  up: [0, 1, 0]
- add: sphere
  material:
    pattern:
      type: map
      mapping: spherical
      uv_pattern:
        type: image
        file: corrupt.png
`,
          "inline.yaml",
          tmpDir,
        );
        throw new Error("Expected parseScene to fail on corrupt texture");
      } catch (err: unknown) {
        expect(err).toBeInstanceOf(SceneError);
        expect((err as SceneError).message).toMatch(/cannot load texture/);
      }

      // loadScene on a directory wraps read error as SceneError
      expect(() => loadScene(tmpDir)).toThrow(SceneError);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  test("parses cone, gradient, rings, shear, named color, map transform, multi-level extend, and null optionals", () => {
    const scene = parseScene(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- define: accent
  value: [0.2, 0.4, 0.8]
- define: base-mat
  value:
    color: accent
    ambient: 0.2
- define: mid-mat
  extend: base-mat
  value:
    diffuse: 0.7
- define: top-mat
  extend: mid-mat
  value:
    specular: 0.5
- add: cone
  min: -1
  max: 0
  closed: true
  transform:
    - [shear, 1, 0, 0, 0, 0, 0]
  material: top-mat
- add: sphere
  shadow: null
  material:
    pattern:
      type: gradient
      colors: [[1, 0, 0], [0, 0, 1]]
- add: sphere
  material:
    pattern:
      type: rings
      colors: [[1, 1, 1], [0, 0, 0]]
- add: plane
  material:
    pattern:
      type: map
      mapping: planar
      transform:
        - [scale, 2, 2, 2]
      uv_pattern:
        type: checkers
        width: 2
        height: 2
        colors: [[1, 1, 1], [0, 0, 0]]
`,
      "features.yaml",
      SCENES_DIR,
    );

    expect(scene.world.shapes.length).toBe(4);
    const cone = scene.world.shapes[0];
    expect(cone).toBeInstanceOf(Cone);
    if (cone instanceof Cone) {
      expect(cone.min).toBe(-1);
      expect(cone.max).toBe(0);
      expect(cone.closed).toBe(true);
      expect(cone.transformation.mulPoint(new Point(2, 3, 4)).equals(new Point(5, 3, 4))).toBe(
        true,
      );
      expect(cone.material.color.coarseEquals(new Color(0.2, 0.4, 0.8))).toBe(true);
      expect(cone.material.ambient).toBe(0.2);
      expect(cone.material.diffuse).toBe(0.7);
      expect(cone.material.specular).toBe(0.5);
    }

    expect(scene.world.shapes[1]?.material.castsShadow).toBe(true);
    expect(scene.world.shapes[1]?.material.colorProvider).toBeInstanceOf(GradientPattern);
    expect(scene.world.shapes[2]?.material.colorProvider).toBeInstanceOf(RingPattern);
    const mapped = scene.world.shapes[3]?.material.colorProvider;
    expect(mapped).toBeInstanceOf(TextureMap);
    if (mapped instanceof TextureMap) {
      expect(mapped.transformation.at(0, 0)).toBe(2);
    }
  });

  test("rejects duplicate defines, dual/self extend, unused invalid materials, invalid ranges, bad bounds, singular composed transforms, and YAML aliases", () => {
    const camHeader = `
- add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]`;

    // Duplicate define
    expectSceneError(
      `${camHeader}
- define: dup
  value: [1, 0, 0]
- define: dup
  value: [0, 1, 0]
`,
      /duplicate definition `dup`/,
    );

    // Self-extend
    expectSceneError(
      `${camHeader}
- define: loop
  extend: loop
  value:
    ambient: 0.2
`,
      /cannot extend itself/,
    );

    // Dual extend (on entry and inside value)
    expectSceneError(
      `${camHeader}
- define: a
  value:
    ambient: 0.2
- define: b
  extend: a
  value:
    extend: a
    diffuse: 0.5
`,
      /specify `extend` either on `define` or inside `value`, not both/,
    );

    // Unused broken material is eagerly validated
    expectSceneError(
      `${camHeader}
- define: broken-unused
  value:
    diffuse: -0.5
`,
      /non-negative number for `diffuse`/,
    );

    // Refractive index <= 0
    expectSceneError(
      `${camHeader}
- add: sphere
  material:
    refractive-index: 0
`,
      /positive number for `refractive-index`/,
    );

    // Cylinder min > max
    expectSceneError(
      `${camHeader}
- add: cylinder
  min: 2
  max: 1
`,
      /`min` \(2\) must be <= `max` \(1\)/,
    );

    // Closed cylinder without finite min and max
    expectSceneError(
      `${camHeader}
- add: cylinder
  closed: true
`,
      /`closed: true` requires finite `min` and\/or `max` bounds/,
    );

    // Composed non-invertible transform (each step is invertible on its own, product underflows)
    expectSceneError(
      `${camHeader}
- add: sphere
  transform:
    - [scale, 1e-60, 1e-60, 1e-60]
    - [scale, 1e-60, 1e-60, 1e-60]
`,
      /composed transform is not invertible/,
    );

    // YAML alias rejection (entry and `add: *alias`)
    expectSceneError(
      `
- &cam
  add: camera
  width: 10
  height: 10
  field-of-view: 1.0
  from: [0, 0, -5]
  to: [0, 0, 0]
  up: [0, 1, 0]
- *cam
`,
      /YAML aliases .* not supported/,
    );
    expectSceneError(
      `
- add: &kind sphere
- add: *kind
`,
      /YAML aliases .* not supported/,
    );

    // YAML syntax error reports actual line:column (not :1:1)
    expectSceneError(
      `
- add: camera
  width: 10
  height: 10
  field-of-view: [unclosed
`,
      /^test\.yaml:6:1:/,
    );

    // Strict top-down declaration order: using a material before its define fails
    expectSceneError(
      `${camHeader}
- add: sphere
  material: late-mat
- define: late-mat
  value:
    color: [1, 0, 0]
`,
      /undefined material `late-mat`/,
    );
  });
});
