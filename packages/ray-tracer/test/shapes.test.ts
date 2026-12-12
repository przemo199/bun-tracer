import { describe, expect, test } from "bun:test";
import {
  BoundingBox,
  Cone,
  ConstructiveSolidGeometry,
  Cube,
  Cylinder,
  Group,
  Intersection,
  Intersections,
  Plane,
  Point,
  Ray,
  Sphere,
  Triangle,
  Vector,
  coarseEquals,
  rotationX,
  rotationY,
  rotationZ,
  scaling,
  translation,
  type CsgOperand,
} from "../src/index.ts";

describe("Sphere & Plane", () => {
  test("ray intersects sphere at two points, tangent, inside, and behind", () => {
    const s = new Sphere();
    const xs = new Intersections();

    new Ray(new Point(0, 0, -5), new Vector(0, 0, 1)).intersect(s, xs);
    expect(xs.toArray().map((i) => i.distance)).toEqual([4, 6]);

    xs.clear();
    new Ray(new Point(0, 1, -5), new Vector(0, 0, 1)).intersect(s, xs);
    expect(xs.toArray().map((i) => i.distance)).toEqual([5, 5]);

    xs.clear();
    new Ray(Point.ORIGIN, new Vector(0, 0, 1)).intersect(s, xs);
    expect(xs.toArray().map((i) => i.distance)).toEqual([-1, 1]);

    xs.clear();
    new Ray(Point.ORIGIN, Vector.ZERO).intersect(s, xs);
    expect(xs.length).toBe(0);
  });

  test("plane parallel miss and hits from above and below", () => {
    const p = new Plane();
    const xs = new Intersections();

    new Ray(new Point(0, 10, 0), new Vector(0, 0, 1)).intersect(p, xs);
    expect(xs.length).toBe(0);

    new Ray(new Point(0, 1, 0), new Vector(0, -1, 0)).intersect(p, xs);
    expect(xs.length).toBe(1);
    expect(xs.at(0)?.distance).toBe(1);

    expect(p.normalAt(new Point(10, 0, -10)).equals(Vector.UP)).toBe(true);
  });
});

describe("Cube", () => {
  test("ray intersects cube on all 6 faces and from inside", () => {
    const c = new Cube();
    const cases: readonly (readonly [Point, Vector, number, number])[] = [
      [new Point(5, 0.5, 0), new Vector(-1, 0, 0), 4, 6],
      [new Point(-5, 0.5, 0), new Vector(1, 0, 0), 4, 6],
      [new Point(0.5, 5, 0), new Vector(0, -1, 0), 4, 6],
      [new Point(0.5, -5, 0), new Vector(0, 1, 0), 4, 6],
      [new Point(0.5, 0, 5), new Vector(0, 0, -1), 4, 6],
      [new Point(0.5, 0, -5), new Vector(0, 0, 1), 4, 6],
      [new Point(0, 0.5, 0), new Vector(0, 0, 1), -1, 1],
    ];
    for (const [origin, dir, t1, t2] of cases) {
      const xs = new Intersections();
      new Ray(origin, dir).intersect(c, xs);
      expect(xs.length).toBe(2);
      expect(xs.at(0)?.distance).toBe(t1);
      expect(xs.at(1)?.distance).toBe(t2);
    }
  });

  test("ray misses cube and cube normals", () => {
    const c = new Cube();
    const xs = new Intersections();
    new Ray(new Point(-2, 0, 0), new Vector(0.2673, 0.5345, 0.8018)).intersect(c, xs);
    expect(xs.length).toBe(0);

    expect(c.localNormalAt(new Point(1, 0.5, -0.8)).equals(Vector.RIGHT)).toBe(true);
    expect(c.localNormalAt(new Point(-1, -0.2, 0.9)).equals(Vector.LEFT)).toBe(true);
    expect(c.localNormalAt(new Point(-0.4, 1, -0.1)).equals(Vector.UP)).toBe(true);
    expect(c.localNormalAt(new Point(0.3, -1, -0.7)).equals(Vector.DOWN)).toBe(true);
    expect(c.localNormalAt(new Point(-0.6, 0.3, 1)).equals(Vector.FORWARD)).toBe(true);
    expect(c.localNormalAt(new Point(0.4, 0.4, -1)).equals(Vector.BACKWARD)).toBe(true);
  });

  test("cube treats grazing parallel rays symmetrically and ignores zero-direction rays", () => {
    const c = new Cube();
    const xsPlus = new Intersections();
    new Ray(new Point(1, -5, 0), Vector.UP).intersect(c, xsPlus);
    const xsMinus = new Intersections();
    new Ray(new Point(-1, -5, 0), Vector.UP).intersect(c, xsMinus);
    expect(xsPlus.toArray().map((i) => i.distance)).toEqual([4, 6]);
    expect(xsMinus.toArray().map((i) => i.distance)).toEqual([4, 6]);

    const xsZero = new Intersections();
    new Ray(Point.ORIGIN, Vector.ZERO).intersect(c, xsZero);
    expect(xsZero.length).toBe(0);
  });
});

describe("Cylinder & Cone", () => {
  test("cylinder hits, truncation, end caps, and normals", () => {
    const cyl = new Cylinder({ min: 1, max: 2, closed: true });
    const xs = new Intersections();
    new Ray(new Point(0, 3, 0), new Vector(0, -1, 0)).intersect(cyl, xs);
    expect(xs.length).toBe(2);

    expect(cyl.localNormalAt(new Point(0, 1, 0)).equals(Vector.DOWN)).toBe(true);
    expect(cyl.localNormalAt(new Point(0, 2, 0)).equals(Vector.UP)).toBe(true);
    expect(cyl.localNormalAt(new Point(1, 1.5, 0)).equals(Vector.RIGHT)).toBe(true);
  });

  test("cone hits, parallel-to-half single hit, caps, and normals", () => {
    const cone = new Cone();
    const xs = new Intersections();
    new Ray(new Point(0, 0, -1), new Vector(0, 1, 1).normalized()).intersect(cone, xs);
    expect(xs.length).toBe(1);
    expect(coarseEquals(xs.at(0)?.distance ?? 0, Math.SQRT1_2, 1e-4)).toBe(true);

    const capped = new Cone({ min: -0.5, max: 0.5, closed: true });
    xs.clear();
    new Ray(new Point(0, 0, -0.25), new Vector(0, 1, 0)).intersect(capped, xs);
    expect(xs.length).toBe(4);

    expect(cone.localNormalAt(new Point(1, 1, 1)).coarseEquals(new Vector(1, -Math.SQRT2, 1))).toBe(
      true,
    );
  });

  test("cylinder and cone edge cases: scaling, open normals, cone apex cap, unbounded closed, validation", () => {
    // Heavily scaled cylinder still hits its walls (scale-invariant quadratic guard)
    const wideCyl = new Cylinder({ transformation: scaling(5000, 1, 5000) });
    const xs = new Intersections();
    new Ray(new Point(0, 0, -10000), Vector.FORWARD).intersect(wideCyl, xs);
    expect(xs.length).toBe(2);
    expect(coarseEquals(xs.at(0)?.distance ?? 0, 5000, 1e-4)).toBe(true);
    expect(coarseEquals(xs.at(1)?.distance ?? 0, 15000, 1e-4)).toBe(true);

    // Open truncated cylinder and cone report radial wall normals even near min/max
    const openCyl = new Cylinder({ min: 0, max: 1, closed: false });
    expect(openCyl.localNormalAt(new Point(1, 1, 0)).equals(Vector.RIGHT)).toBe(true);
    expect(openCyl.localNormalAt(new Point(1, 0, 0)).equals(Vector.RIGHT)).toBe(true);

    const openCone = new Cone({ min: 0, max: 2, closed: false });
    expect(openCone.localNormalAt(new Point(2, 2, 0)).coarseEquals(new Vector(2, -2, 0))).toBe(
      true,
    );

    // Capped single-nappe cone apex returns cap normal rather than ZERO
    const cappedCone = new Cone({ min: 0, max: 1, closed: true });
    expect(cappedCone.localNormalAt(Point.ORIGIN).equals(Vector.DOWN)).toBe(true);
    const invertedCone = new Cone({ min: -1, max: 0, closed: true });
    expect(invertedCone.localNormalAt(Point.ORIGIN).equals(Vector.UP)).toBe(true);

    // Unbounded closed cylinder/cone emits no phantom cap intersections
    const unboundedClosedCyl = new Cylinder({ closed: true });
    xs.clear();
    new Ray(new Point(0, 0, 0), Vector.UP).intersect(unboundedClosedCyl, xs);
    expect(xs.length).toBe(0);

    // Unbounded closed cone emits only real wall/apex hits and no phantom ±Infinity/NaN cap hits
    const unboundedClosedCone = new Cone({ closed: true });
    xs.clear();
    new Ray(new Point(1, 0, 0), Vector.UP).intersect(unboundedClosedCone, xs);
    expect(xs.toArray().map((i) => i.distance)).toEqual([-1, 1]);

    // Invalid min > max throws RangeError
    expect(() => new Cylinder({ min: 2, max: 1 })).toThrow(RangeError);
    expect(() => new Cone({ min: 2, max: 1 })).toThrow(RangeError);
    const cyl = new Cylinder({ min: 0, max: 2 });
    expect(() => {
      cyl.min = 3;
    }).toThrow(RangeError);
    expect(() => {
      cyl.max = -1;
    }).toThrow(RangeError);
  });
});

describe("Triangle", () => {
  test("triangle normals, hits, and misses", () => {
    const tri = new Triangle(new Point(0, 1, 0), new Point(-1, 0, 0), new Point(1, 0, 0));
    expect(tri.normal.equals(new Vector(0, 0, -1))).toBe(true);

    const xs = new Intersections();
    new Ray(new Point(0, 0.5, -2), new Vector(0, 0, 1)).intersect(tri, xs);
    expect(xs.length).toBe(1);
    expect(xs.at(0)?.distance).toBe(2);

    xs.clear();
    new Ray(new Point(1, 1, -2), new Vector(0, 0, 1)).intersect(tri, xs);
    expect(xs.length).toBe(0);

    // Tiny triangle hits cleanly (scale-invariant Möller–Trumbore threshold)
    const tiny = new Triangle(new Point(0, 1e-5, 0), new Point(-1e-5, 0, 0), new Point(1e-5, 0, 0));
    xs.clear();
    new Ray(new Point(0, 0.5e-5, -1), Vector.FORWARD).intersect(tiny, xs);
    expect(xs.length).toBe(1);
    expect(coarseEquals(xs.at(0)?.distance ?? 0, 1, 1e-6)).toBe(true);

    // Degenerate collinear triangle misses without NaN
    const degen = new Triangle(Point.ORIGIN, new Point(1, 0, 0), new Point(2, 0, 0));
    xs.clear();
    new Ray(new Point(0.5, 0, -1), Vector.FORWARD).intersect(degen, xs);
    expect(xs.length).toBe(0);
  });
});

describe("BoundingBox, Group & CSG", () => {
  test("BoundingBox splitting, intersection, empty handling, and transformed infinite shapes", () => {
    const box = new BoundingBox(new Point(-1, -4, -5), new Point(9, 6, 5));
    const [left, right] = box.splitBounds();
    expect(left.min.equals(new Point(-1, -4, -5))).toBe(true);
    expect(left.max.equals(new Point(4, 6, 5))).toBe(true);
    expect(right.min.equals(new Point(4, -4, -5))).toBe(true);
    expect(right.max.equals(new Point(9, 6, 5))).toBe(true);

    // Empty boxes stay empty under addBox/transform and never intersect rays
    const empty = new BoundingBox();
    expect(empty.isEmpty()).toBe(true);
    expect(empty.intersects(new Ray(Point.ORIGIN, Vector.FORWARD))).toBe(false);
    expect(empty.transform(translation(5, 5, 5)).isEmpty()).toBe(true);

    const populated = new BoundingBox(new Point(0, 0, 0), new Point(1, 1, 1));
    populated.addBox(new BoundingBox());
    expect(populated.min.equals(Point.ORIGIN)).toBe(true);
    expect(populated.max.equals(new Point(1, 1, 1))).toBe(true);

    // Grazing rays and rays behind origin still intersect bounding box
    expect(populated.intersects(new Ray(new Point(1, -5, 0.5), Vector.UP))).toBe(true);
    expect(populated.intersects(new Ray(new Point(0.5, 0.5, 5), Vector.FORWARD))).toBe(true);
    expect(populated.intersects(new Ray(new Point(5, 5, 5), Vector.FORWARD))).toBe(false);

    // addShape uses parent-space bounds (respecting shape transform)
    const movedSphere = new Sphere(undefined, translation(10, 0, 0));
    const fromShapes = BoundingBox.fromShapes([movedSphere]);
    expect(fromShapes.min.equals(new Point(9, -1, -1))).toBe(true);
    expect(fromShapes.max.equals(new Point(11, 1, 1))).toBe(true);

    // Public boundingBox() returns a fresh clone so caller mutation cannot poison caches
    const sphereBounds = movedSphere.boundingBox();
    sphereBounds.addPoint(new Point(999, 999, 999));
    expect(movedSphere.boundingBox().max.equals(new Point(1, 1, 1))).toBe(true);

    // Rotated infinite Plane inside nested Group has finite/infinite bounds without NaN and is hittable
    const inner = new Group(undefined, rotationX(Math.PI / 4));
    inner.add(new Plane());
    const outer = new Group(undefined, rotationZ(Math.PI / 4));
    outer.add(inner);
    const outerBounds = outer.boundingBox();
    expect(Number.isNaN(outerBounds.min.x)).toBe(false);
    expect(Number.isNaN(outerBounds.max.y)).toBe(false);
    const xs = new Intersections();
    new Ray(new Point(0, 5, 0), Vector.DOWN).intersect(outer, xs);
    expect(xs.length).toBe(1);
    expect(coarseEquals(xs.at(0)?.distance ?? 0, 5, 1e-6)).toBe(true);
  });

  test("Group nested worldToObject, normalToWorld, normalAt, divide termination, reparenting, and bounds invalidation", () => {
    const g1 = new Group(undefined, rotationY(Math.PI / 2));
    const g2 = new Group(undefined, scaling(1, 2, 3));
    const s = new Sphere(undefined, translation(5, 0, 0));
    g2.add(s);
    g1.add(g2);

    const normal = s.normalAt(new Point(1.7321, 1.1547, -5.5774));
    expect(normal.coarseEquals(new Vector(0.2857, 0.4286, -0.8571), 1e-4)).toBe(true);

    const parent = new Group();
    const s1 = new Sphere(undefined, translation(-2, 0, 0));
    const s2 = new Sphere(undefined, translation(2, 0, 0));
    const s3 = new Sphere();
    parent.addAll([s1, s2, s3]);
    parent.divide(2);
    expect(parent.children.length).toBe(3); // s3 + left subgroup + right subgroup

    // divide() terminates cleanly on infinite planes, empty child groups, coincident spheres, and threshold < 1
    const tricky = new Group();
    tricky.addAll([new Plane(), new Group(), new Sphere(), new Sphere(), new Sphere()]);
    tricky.divide(1);
    tricky.divide(0);
    tricky.divide(-1);
    const xs = new Intersections();
    new Ray(new Point(0, 5, 0), Vector.DOWN).intersect(tricky, xs);
    expect(xs.length).toBeGreaterThanOrEqual(3);

    // Cached bounds invalidate when child transform or cylinder min/max mutates through outerGroup -> CSG -> innerGroup
    const cyl = new Cylinder({ min: 0, max: 1 });
    const innerGroup = new Group();
    innerGroup.add(cyl);
    const csg = new ConstructiveSolidGeometry("union", innerGroup, new Sphere());
    const outerGroup = new Group();
    outerGroup.add(csg);
    expect(outerGroup.boundingBox().max.y).toBe(1);
    cyl.max = 5;
    expect(outerGroup.boundingBox().max.y).toBe(5);
    cyl.transformation = translation(10, 0, 0);
    expect(outerGroup.boundingBox().max.x).toBe(11);

    // Cycle detection & clean reparenting
    const a = new Group();
    const b = new Group();
    const leaf = new Sphere();
    a.add(leaf);
    b.add(leaf);
    expect(a.children.length).toBe(0);
    expect(b.children.length).toBe(1);
    expect(leaf.parent).toBe(b);
    a.add(b);
    expect(() => b.add(a)).toThrow();
    expect(() => a.add(a)).toThrow();
  });

  test("CSG intersection rules, filtering, identity containment, and operand validation", () => {
    const rules: readonly (readonly [CsgOperand, boolean, boolean, boolean, boolean])[] = [
      ["union", true, true, true, false],
      ["union", true, true, false, true],
      ["union", true, false, true, false],
      ["union", true, false, false, true],
      ["union", false, true, true, false],
      ["union", false, true, false, false],
      ["union", false, false, true, true],
      ["union", false, false, false, true],
      ["intersection", true, true, true, true],
      ["intersection", true, true, false, false],
      ["intersection", true, false, true, true],
      ["intersection", true, false, false, false],
      ["intersection", false, true, true, true],
      ["intersection", false, true, false, true],
      ["intersection", false, false, true, false],
      ["intersection", false, false, false, false],
      ["difference", true, true, true, false],
      ["difference", true, true, false, true],
      ["difference", true, false, true, false],
      ["difference", true, false, false, true],
      ["difference", false, true, true, true],
      ["difference", false, true, false, true],
      ["difference", false, false, true, false],
      ["difference", false, false, false, false],
    ];
    for (const [op, lhit, inl, inr, expected] of rules) {
      expect(ConstructiveSolidGeometry.intersectionAllowed(op, lhit, inl, inr)).toBe(expected);
    }

    const s1 = new Sphere();
    const s2 = new Cube();
    const xs = new Intersections(
      new Intersection(1, s1),
      new Intersection(2, s2),
      new Intersection(3, s1),
      new Intersection(4, s2),
    );
    const union = new ConstructiveSolidGeometry("union", s1, s2);
    const filteredUnion = union.filterIntersections(xs);
    expect(filteredUnion.toArray().map((i) => i.distance)).toEqual([1, 4]);

    const diff = new ConstructiveSolidGeometry(
      "difference",
      new Sphere(),
      new Sphere(undefined, translation(0, 0, 0.5)),
    );
    const hitXs = new Intersections();
    new Ray(new Point(0, 0, -5), new Vector(0, 0, 1)).intersect(diff, hitXs);
    expect(hitXs.toArray().map((i) => i.distance)).toEqual([4, 4.5]);

    const interCsg = new ConstructiveSolidGeometry(
      "intersection",
      new Sphere(),
      new Sphere(undefined, translation(0, 0, 0.5)),
    );
    const interXs = new Intersections();
    new Ray(new Point(0, 0, -5), new Vector(0, 0, 1)).intersect(interCsg, interXs);
    expect(interXs.toArray().map((i) => i.distance)).toEqual([4.5, 6]);

    const unionCsg = new ConstructiveSolidGeometry(
      "union",
      new Sphere(),
      new Sphere(undefined, translation(0, 0, 0.5)),
    );
    const unionXs = new Intersections();
    new Ray(new Point(0, 0, -5), new Vector(0, 0, 1)).intersect(unionCsg, unionXs);
    expect(unionXs.toArray().map((i) => i.distance)).toEqual([4, 6.5]);

    // CSG distinguishes identical local spheres inside differently transformed groups by identity
    const leftGroup = new Group();
    leftGroup.add(new Sphere());
    const rightGroup = new Group(undefined, translation(0, 0, 0.5));
    rightGroup.add(new Sphere());
    const groupedDiff = new ConstructiveSolidGeometry("difference", leftGroup, rightGroup);
    const groupedXs = new Intersections();
    new Ray(new Point(0, 0, -5), Vector.FORWARD).intersect(groupedDiff, groupedXs);
    expect(groupedXs.toArray().map((i) => i.distance)).toEqual([4, 4.5]);

    // Reject self-reuse or overlapping subtrees
    const solo = new Sphere();
    expect(() => new ConstructiveSolidGeometry("union", solo, solo)).toThrow();
    const container = new Group();
    const child = new Sphere();
    container.add(child);
    expect(() => new ConstructiveSolidGeometry("union", container, child)).toThrow();

    // Failed CSG construction must not detach left operand from its existing Group
    const ownerGroup = new Group();
    const leftSphere = new Sphere();
    ownerGroup.add(leftSphere);
    const alreadyInCsg = new Sphere();
    const existingCsg = new ConstructiveSolidGeometry("union", alreadyInCsg, new Cube());
    expect(existingCsg.left).toBe(alreadyInCsg);
    expect(() => new ConstructiveSolidGeometry("union", leftSphere, alreadyInCsg)).toThrow();
    expect(leftSphere.parent).toBe(ownerGroup);
    expect(ownerGroup.children.length).toBe(1);

    // Group.addAll invalidates cached bounds even if a subsequent child throws
    const batchGroup = new Group();
    batchGroup.add(new Sphere());
    expect(batchGroup.boundingBox().max.x).toBe(1);
    const farSphere = new Sphere(undefined, translation(10, 0, 0));
    expect(() => batchGroup.addAll([farSphere, alreadyInCsg])).toThrow();
    expect(batchGroup.boundingBox().max.x).toBe(11);
  });

  test("heavily scaled shapes and BVH groups preserve ray intersections and reject zero-direction rays", () => {
    const big = scaling(2e7, 2e7, 2e7);
    const xs = new Intersections();

    const bigCube = new Cube(undefined, big);
    new Ray(new Point(0, 0, -4e7), Vector.FORWARD).intersect(bigCube, xs);
    expect(xs.length).toBe(2);

    xs.clear();
    const bigPlane = new Plane(undefined, big);
    new Ray(new Point(0, 10, 0), Vector.DOWN).intersect(bigPlane, xs);
    expect(xs.length).toBe(1);

    xs.clear();
    const bigCyl = new Cylinder({ min: -1, max: 1, closed: true, transformation: big });
    new Ray(new Point(0, 4e7, 0), Vector.DOWN).intersect(bigCyl, xs);
    expect(xs.length).toBe(2);

    xs.clear();
    const bigCone = new Cone({ min: -1, max: 0, closed: true, transformation: big });
    new Ray(new Point(0, -4e7, 0), Vector.UP).intersect(bigCone, xs);
    expect(xs.length).toBeGreaterThanOrEqual(2);

    xs.clear();
    const bigGroup = new Group(undefined, big);
    bigGroup.add(new Sphere());
    new Ray(new Point(0, 0, -4e7), Vector.FORWARD).intersect(bigGroup, xs);
    expect(xs.length).toBe(2);

    // Zero-direction ray does not intersect a populated BoundingBox
    const box = new BoundingBox(new Point(-1, -1, -1), new Point(1, 1, 1));
    expect(box.intersects(new Ray(Point.ORIGIN, Vector.ZERO))).toBe(false);
  });
});
