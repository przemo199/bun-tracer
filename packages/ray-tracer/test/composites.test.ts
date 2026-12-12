import { describe, expect, test } from "bun:test";
import {
  Camera,
  Canvas,
  Color,
  ConstructiveSolidGeometry,
  Coordinates,
  EPSILON,
  Group,
  Intersection,
  Intersections,
  Light,
  Material,
  Matrix,
  Plane,
  Point,
  Ray,
  Sphere,
  StripePattern,
  UvImage,
  Vector,
  World,
  coarseEquals,
  rotationY,
  scaling,
  translation,
  viewTransform,
} from "../src/index.ts";

describe("Ray & Intersections", () => {
  test("ray position and transformation", () => {
    const r = new Ray(new Point(2, 3, 4), new Vector(1, 0, 0));
    expect(r.position(0).equals(new Point(2, 3, 4))).toBe(true);
    expect(r.position(2.5).equals(new Point(4.5, 3, 4))).toBe(true);

    const moved = r.transform(translation(3, 4, 5));
    expect(moved.origin.equals(new Point(5, 7, 9))).toBe(true);
    expect(moved.direction.equals(new Vector(1, 0, 0))).toBe(true);
  });

  test("Intersections hit selection", () => {
    const s = new Sphere();
    const i1 = new Intersection(5, s);
    const i2 = new Intersection(7, s);
    const i3 = new Intersection(-3, s);
    const i4 = new Intersection(2, s);
    const xs = new Intersections(i1, i2, i3, i4);
    expect(xs.hit()?.equals(i4)).toBe(true);
    expect(xs.hitIndex()).toBe(3);

    const allNeg = new Intersections(new Intersection(-2, s), new Intersection(-1, s));
    expect(allNeg.hit()).toBeNull();

    // Bounds-checked distanceAt and Float64Array growth past initial 32-element capacity
    xs.clear();
    expect(xs.distanceAt(0)).toBeUndefined();
    expect(xs.distanceAt(-1)).toBeUndefined();
    for (let i = 40; i >= 1; i--) {
      xs.pushPair(i * 0.5, s);
    }
    expect(xs.length).toBe(40);
    xs.sort();
    expect(xs.distanceAt(0)).toBe(0.5);
    expect(xs.distanceAt(39)).toBe(20);
    expect(xs.distanceAt(40)).toBeUndefined();
  });
});

describe("ComputedHit & Schlick", () => {
  test("precomputing state outside and inside a shape", () => {
    const s = new Sphere();
    const rayOut = new Ray(new Point(0, 0, -5), new Vector(0, 0, 1));
    const hitOut = new Intersection(4, s);
    const compsOut = hitOut.prepareComputations(rayOut, new Intersections(hitOut));
    expect(compsOut.isInside).toBe(false);
    expect(compsOut.point.equals(new Point(0, 0, -1))).toBe(true);
    expect(compsOut.cameraDirection.equals(new Vector(0, 0, -1))).toBe(true);
    expect(compsOut.normal.equals(new Vector(0, 0, -1))).toBe(true);
    expect(compsOut.overPoint.z).toBeLessThan(-1.0 - EPSILON / 2);

    const rayIn = new Ray(Point.ORIGIN, new Vector(0, 0, 1));
    const hitIn = new Intersection(1, s);
    const compsIn = hitIn.prepareComputations(rayIn, new Intersections(hitIn));
    expect(compsIn.isInside).toBe(true);
    expect(compsIn.normal.equals(new Vector(0, 0, -1))).toBe(true);
  });

  test("finding n1 and n2 at various nested glass intersections", () => {
    const a = new Sphere(Material.GLASS.with({ refractiveIndex: 1.5 }), scaling(2, 2, 2));
    const b = new Sphere(Material.GLASS.with({ refractiveIndex: 2.0 }), translation(0, 0, -0.25));
    const c = new Sphere(Material.GLASS.with({ refractiveIndex: 2.5 }), translation(0, 0, 0.25));
    const ray = new Ray(new Point(0, 0, -4), new Vector(0, 0, 1));
    const xs = new Intersections(
      new Intersection(2, a),
      new Intersection(2.75, b),
      new Intersection(3.25, c),
      new Intersection(4.75, b),
      new Intersection(5.25, c),
      new Intersection(6, a),
    );
    const expected: readonly (readonly [number, number])[] = [
      [1.0, 1.5],
      [1.5, 2.0],
      [2.0, 2.5],
      [2.5, 2.5],
      [2.5, 1.5],
      [1.5, 1.0],
    ];
    for (let i = 0; i < expected.length; i++) {
      const hit = xs.at(i);
      const pair = expected[i];
      expect(hit).toBeDefined();
      expect(pair).toBeDefined();
      if (hit !== undefined && pair !== undefined) {
        const comps = hit.prepareComputations(ray, xs);
        expect(comps.refractiveIndex1).toBe(pair[0]);
        expect(comps.refractiveIndex2).toBe(pair[1]);
      }
    }
  });

  test("Schlick approximation for total internal reflection, perpendicular, and small angle", () => {
    const s = Sphere.glass();

    const rTir = new Ray(new Point(0, 0, Math.SQRT1_2), Vector.UP);
    const xsTir = new Intersections(
      new Intersection(-Math.SQRT1_2, s),
      new Intersection(Math.SQRT1_2, s),
    );
    expect(xsTir.at(1)?.prepareComputations(rTir, xsTir).schlick()).toBe(1.0);

    const rPerp = new Ray(Point.ORIGIN, Vector.UP);
    const xsPerp = new Intersections(new Intersection(-1, s), new Intersection(1, s));
    expect(
      coarseEquals(xsPerp.at(1)?.prepareComputations(rPerp, xsPerp).schlick() ?? -1, 0.04, 1e-4),
    ).toBe(true);

    const rSmall = new Ray(new Point(0, 0.99, -2), Vector.FORWARD);
    const xsSmall = new Intersections(new Intersection(1.8589, s));
    expect(
      coarseEquals(
        xsSmall.at(0)?.prepareComputations(rSmall, xsSmall).schlick() ?? -1,
        0.48873,
        1e-4,
      ),
    ).toBe(true);
  });

  test("refraction tracks identical transparent shapes in separate groups by object identity", () => {
    const outerGlass = new Sphere(Material.GLASS.with({ refractiveIndex: 1.5 }));
    const innerGlass = new Sphere(Material.GLASS.with({ refractiveIndex: 1.5 }));
    const g1 = new Group(Material.DEFAULT, scaling(2, 2, 2));
    g1.add(outerGlass);
    const g2 = new Group(Material.DEFAULT, translation(0, 0, -0.25));
    g2.add(innerGlass);

    const ray = new Ray(new Point(0, 0, -4), Vector.FORWARD);
    const xs = new Intersections(
      new Intersection(2.0, outerGlass),
      new Intersection(2.75, innerGlass),
      new Intersection(4.75, innerGlass),
      new Intersection(6.0, outerGlass),
    );

    const enterInner = xs.at(1)?.prepareComputations(ray, xs);
    const exitInner = xs.at(2)?.prepareComputations(ray, xs);
    const exitOuter = xs.at(3)?.prepareComputations(ray, xs);
    expect(enterInner?.refractiveIndex1).toBe(1.5);
    expect(enterInner?.refractiveIndex2).toBe(1.5);
    expect(exitInner?.refractiveIndex1).toBe(1.5);
    expect(exitInner?.refractiveIndex2).toBe(1.5);
    expect(exitOuter?.refractiveIndex1).toBe(1.5);
    expect(exitOuter?.refractiveIndex2).toBe(1.0);
  });
});

describe("Material lighting", () => {
  const sphere = new Sphere();
  const m = Material.DEFAULT;
  const pos = Point.ORIGIN;

  test("lighting with eye between light and surface", () => {
    const eye = new Vector(0, 0, -1);
    const normal = new Vector(0, 0, -1);
    const light = new Light(new Point(0, 0, -10), Color.WHITE);
    expect(
      m.lighting(sphere, light, pos, eye, normal, false).coarseEquals(new Color(1.9, 1.9, 1.9)),
    ).toBe(true);
  });

  test("lighting in shadow returns ambient only", () => {
    const eye = new Vector(0, 0, -1);
    const normal = new Vector(0, 0, -1);
    const light = new Light(new Point(0, 0, -10), Color.WHITE);
    expect(
      m.lighting(sphere, light, pos, eye, normal, true).coarseEquals(new Color(0.1, 0.1, 0.1)),
    ).toBe(true);
  });

  test("lighting with a pattern applied", () => {
    const mat = new Material({
      ambient: 1,
      diffuse: 0,
      specular: 0,
      colorProvider: new StripePattern(Color.WHITE, Color.BLACK),
    });
    const eye = new Vector(0, 0, -1);
    const normal = new Vector(0, 0, -1);
    const light = new Light(new Point(0, 0, -10), Color.WHITE);
    expect(
      mat.lighting(sphere, light, new Point(0.9, 0, 0), eye, normal, false).equals(Color.WHITE),
    ).toBe(true);
    expect(
      mat.lighting(sphere, light, new Point(1.1, 0, 0), eye, normal, false).equals(Color.BLACK),
    ).toBe(true);
  });

  test("Material validates optical ranges and forwards epsilon in coarseEquals", () => {
    expect(() => new Material({ refractiveIndex: 0 })).toThrow(RangeError);
    expect(() => new Material({ refractiveIndex: -1.5 })).toThrow(RangeError);
    expect(() => new Material({ ambient: -0.1 })).toThrow(RangeError);
    expect(() => new Material({ diffuse: Number.NaN })).toThrow(RangeError);
    expect(() => new Material({ specular: Number.POSITIVE_INFINITY })).toThrow(RangeError);
    expect(() => new Material({ shininess: -1 })).toThrow(RangeError);
    expect(() => new Material({ reflectiveness: -0.5 })).toThrow(RangeError);
    expect(() => new Material({ transparency: -0.2 })).toThrow(RangeError);

    const m1 = new Material({
      colorProvider: new StripePattern(new Color(1, 0, 0), Color.BLACK),
    });
    const m2 = new Material({
      colorProvider: new StripePattern(new Color(1, 0.005, 0), Color.BLACK),
    });
    expect(m1.coarseEquals(m2, 1e-4)).toBe(false);
    expect(m1.coarseEquals(m2, 1e-2)).toBe(true);
  });
});

describe("World", () => {
  test("default world intersection, shading, and shadows", () => {
    const w = World.default();
    const ray = new Ray(new Point(0, 0, -5), new Vector(0, 0, 1));
    const xs = new Intersections();
    w.collectIntersections(ray, xs);
    expect(xs.length).toBe(4);
    expect(xs.at(0)?.distance).toBe(4);
    expect(xs.at(1)?.distance).toBe(4.5);
    expect(xs.at(2)?.distance).toBe(5.5);
    expect(xs.at(3)?.distance).toBe(6);

    const color = w.colorAt(ray);
    expect(color.coarseEquals(new Color(0.38066, 0.47583, 0.2855), 1e-4)).toBe(true);

    const light = w.lights[0];
    expect(light).toBeDefined();
    if (light !== undefined) {
      expect(w.isShadowed(new Point(0, 10, 0), light)).toBe(false);
      expect(w.isShadowed(new Point(10, -10, 10), light)).toBe(true);
      expect(w.isShadowed(new Point(-20, 20, -20), light)).toBe(false);
      expect(w.isShadowed(new Point(-2, 2, -2), light)).toBe(false);
    }

    // Extreme light distance (> 1e154) still casts shadows without dx^2+dy^2+dz^2 overflow
    const farLight = new Light(new Point(1e200, 0, 0), Color.WHITE);
    expect(w.isShadowed(new Point(-5, 0, 0), farLight)).toBe(true);
    expect(w.isShadowed(new Point(5, 0, 0), farLight)).toBe(false);
  });

  test("shape with castsShadow = false does not cast shadows", () => {
    const w = World.default();
    for (const shape of w.shapes) {
      shape.material = shape.material.with({ castsShadow: false });
    }
    const light = w.lights[0];
    expect(light).toBeDefined();
    if (light !== undefined) {
      expect(w.isShadowed(new Point(10, -10, 10), light)).toBe(false);
    }

    // Inherited castsShadow = false on parent Group and CSG suppresses child shadows
    const group = new Group(new Material({ castsShadow: false }));
    group.add(new Sphere());
    const csg = new ConstructiveSolidGeometry(
      "union",
      new Sphere(Material.DEFAULT, translation(-0.2, 0, 0)),
      new Sphere(Material.DEFAULT, translation(0.2, 0, 0)),
      new Material({ castsShadow: false }),
    );
    const lightOrigin = new Light(new Point(-10, 10, -10), Color.WHITE);
    const groupWorld = new World([lightOrigin], [group]);
    const csgWorld = new World([lightOrigin], [csg]);
    expect(groupWorld.isShadowed(new Point(10, -10, 10), lightOrigin)).toBe(false);
    expect(csgWorld.isShadowed(new Point(10, -10, 10), lightOrigin)).toBe(false);
  });

  test("reflection and refraction in a reflective transparent floor scene", () => {
    const w = World.default();
    const floor = new Plane(
      new Material({
        reflectiveness: 0.5,
        transparency: 0.5,
        refractiveIndex: 1.5,
      }),
      translation(0, -1, 0),
    );
    const ball = new Sphere(
      new Material({ color: Color.RED, ambient: 0.5 }),
      translation(0, -3.5, -0.5),
    );
    w.shapes.push(floor, ball);

    const ray = new Ray(new Point(0, 0, -3), new Vector(0, -Math.SQRT1_2, Math.SQRT1_2));
    const hit = new Intersection(Math.SQRT2, floor);
    const xs = new Intersections(hit);
    const comps = hit.prepareComputations(ray, xs);
    const color = w.shadeHit(comps, xs, 5);
    expect(color.coarseEquals(new Color(0.93391, 0.69643, 0.69243), 1e-4)).toBe(true);
  });

  test("mutually reflective surfaces terminate at recursion limit", () => {
    const w = new World(
      [new Light(Point.ORIGIN, Color.WHITE)],
      [
        new Plane(new Material({ reflectiveness: 1 }), translation(0, -1, 0)),
        new Plane(new Material({ reflectiveness: 1 }), translation(0, 1, 0)),
      ],
    );
    const color = w.colorAt(new Ray(Point.ORIGIN, Vector.UP));
    expect(Number.isFinite(color.red)).toBe(true);
  });
});

describe("Camera & Canvas", () => {
  test("rayForPixel center, corner, and transformed camera", () => {
    const c = new Camera(201, 101, Math.PI / 2);
    const rCenter = c.rayForPixel(100, 50);
    expect(rCenter.origin.coarseEquals(Point.ORIGIN)).toBe(true);
    expect(rCenter.direction.coarseEquals(new Vector(0, 0, -1))).toBe(true);

    const rCorner = c.rayForPixel(0, 0);
    expect(rCorner.direction.coarseEquals(new Vector(0.66519, 0.33259, -0.66851), 1e-4)).toBe(true);

    c.transformation = rotationY(Math.PI / 4).mul(translation(0, -2, 5));
    const rTransformed = c.rayForPixel(100, 50);
    expect(rTransformed.origin.coarseEquals(new Point(0, 2, -5))).toBe(true);
    expect(rTransformed.direction.coarseEquals(new Vector(Math.SQRT1_2, 0, -Math.SQRT1_2))).toBe(
      true,
    );
  });

  test("rendering default world with camera", () => {
    const w = World.default();
    const c = new Camera(
      11,
      11,
      Math.PI / 2,
      viewTransform(new Point(0, 0, -5), Point.ORIGIN, Vector.UP),
    );
    const image = c.render(w);
    expect(image.getPixel(5, 5).coarseEquals(new Color(0.38066, 0.47583, 0.2855), 1e-4)).toBe(true);
  });

  test("Canvas PPM output clamps, wraps lines at 70 chars, and PNG round-trips", () => {
    const canvas = new Canvas(5, 3);
    canvas.setPixel(0, 0, new Color(1.5, 0, 0));
    canvas.setPixel(2, 1, new Color(0, 0.5, 0));
    canvas.setPixel(4, 2, new Color(-0.5, 0, 1));

    const ppm = canvas.toPpm();
    expect(ppm.startsWith("P3\n5 3\n255\n")).toBe(true);
    expect(ppm.endsWith("\n")).toBe(true);
    for (const line of ppm.split("\n")) {
      expect(line.length).toBeLessThanOrEqual(70);
    }

    const wide = new Canvas(10, 2);
    wide.fillColor(new Color(1, 0.8, 0.6));
    for (const line of wide.toPpm().split("\n")) {
      expect(line.length).toBeLessThanOrEqual(70);
    }

    const pngBytes = canvas.toPngBytes();
    const decoded = UvImage.fromBytes(pngBytes);
    expect(decoded.width).toBe(5);
    expect(decoded.height).toBe(3);
    // Top-left (0, 0) corresponds to u = 0, v = 1 in UV coordinates
    expect(decoded.colorAt(new Coordinates(0, 1)).coarseEquals(Color.RED, 1e-2)).toBe(true);
  });

  test("Camera and Canvas validate arguments and handle NaN channels safely", () => {
    expect(() => new Camera(0, 10, Math.PI / 2)).toThrow(RangeError);
    expect(() => new Camera(10, -5, Math.PI / 2)).toThrow(RangeError);
    expect(() => new Camera(10.5, 10, Math.PI / 2)).toThrow(RangeError);
    expect(() => new Camera(10, 10, 0)).toThrow(RangeError);
    expect(() => new Camera(10, 10, Math.PI)).toThrow(RangeError);

    const cam = new Camera(4, 4, Math.PI / 2, translation(1, 2, 3));
    const singular = new Matrix(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
    expect(() => {
      cam.transformation = singular;
    }).toThrow();
    expect(cam.transformation.equals(translation(1, 2, 3))).toBe(true);

    const wrongCanvas = new Canvas(2, 4);
    expect(() => cam.renderRow(World.default(), 0, wrongCanvas, new Intersections())).toThrow(
      RangeError,
    );
    expect(() => cam.renderRow(World.default(), 4, new Canvas(4, 4), new Intersections())).toThrow(
      RangeError,
    );

    const canvas = new Canvas(2, 2);
    expect(() => canvas.getPixel(-1, 0)).toThrow(RangeError);
    expect(() => canvas.getPixel(2, 0)).toThrow(RangeError);
    expect(() => canvas.setPixel(0, 2, Color.WHITE)).toThrow(RangeError);
    expect(() => canvas.getPixelAtIndex(-1)).toThrow(RangeError);
    expect(() => canvas.getPixelAtIndex(4)).toThrow(RangeError);
    expect(() => canvas.setPixelAtIndex(4, Color.WHITE)).toThrow(RangeError);

    canvas.setPixel(0, 0, new Color(Number.NaN, Number.NaN, Number.NaN));
    const ppm = canvas.toPpm();
    expect(ppm).not.toContain("NaN");
    expect(ppm).toContain("0 0 0");
  });
});
