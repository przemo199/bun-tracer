import {
  CheckerPattern,
  Color,
  ComplexPattern,
  Cone,
  ConstructiveSolidGeometry,
  Cube,
  CubeMap,
  Cylinder,
  CylindricalMapping,
  GradientPattern,
  Group,
  Intersections,
  Light,
  Material,
  Matrix,
  PlanarMapping,
  Plane,
  Point,
  Ray,
  RingPattern,
  Sphere,
  SphericalMapping,
  StripePattern,
  TextureMap,
  Triangle,
  UvAlignCheck,
  UvCheckers,
  UvImage,
  Vector,
  colorAtColorProvider,
  normalAtShape,
  rotationY,
  scaling,
  translation,
  viewTransform,
  type ColorProvider,
  type Intersection,
  type Shape,
} from "@bun-tracer/ray-tracer";
import { BATCH, Rng, blackhole } from "./common.ts";
import type { BenchmarkCase } from "./harness.ts";

function filledVectors(length: number): Vector[] {
  const result: Vector[] = [];
  for (let i = 0; i < length; i++) {
    result.push(Vector.ZERO);
  }
  return result;
}

function filledPoints(length: number): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < length; i++) {
    result.push(Point.ORIGIN);
  }
  return result;
}

function filledColors(length: number): Color[] {
  const result: Color[] = [];
  for (let i = 0; i < length; i++) {
    result.push(Color.BLACK);
  }
  return result;
}

function filledMatrices(length: number): Matrix[] {
  const result: Matrix[] = [];
  for (let i = 0; i < length; i++) {
    result.push(Matrix.IDENTITY);
  }
  return result;
}

function buildPrimitivesBenchmarks(): BenchmarkCase[] {
  const rngV = new Rng(1n);
  const vectors: Vector[] = [];
  const normals: Vector[] = [];
  const scalars = new Float64Array(BATCH);
  for (let i = 0; i < BATCH; i++) {
    vectors.push(rngV.vector());
  }
  for (let i = 0; i < BATCH; i++) {
    normals.push(rngV.unitVector());
  }
  for (let i = 0; i < BATCH; i++) {
    scalars[i] = rngV.range(-2.0, 2.0);
  }
  const outVectors = filledVectors(BATCH);
  const outDoubles = new Float64Array(BATCH);

  const rngC = new Rng(2n);
  const colorsA: Color[] = [];
  const colorsB: Color[] = [];
  const colorScalars = new Float64Array(BATCH);
  for (let i = 0; i < BATCH; i++) {
    colorsA.push(rngC.color());
  }
  for (let i = 0; i < BATCH; i++) {
    colorsB.push(rngC.color());
  }
  for (let i = 0; i < BATCH; i++) {
    colorScalars[i] = rngC.range(0.0, 1.0);
  }
  const outColors = filledColors(BATCH);

  const rngM = new Rng(3n);
  const matricesA: Matrix[] = [];
  const matricesB: Matrix[] = [];
  const points: Point[] = [];
  const mVectors: Vector[] = [];
  const viewFrom: Point[] = [];
  const viewTo: Point[] = [];
  for (let i = 0; i < BATCH; i++) {
    matricesA.push(rngM.transformation());
  }
  for (let i = 0; i < BATCH; i++) {
    matricesB.push(rngM.transformation());
  }
  for (let i = 0; i < BATCH; i++) {
    points.push(rngM.point());
  }
  for (let i = 0; i < BATCH; i++) {
    mVectors.push(rngM.vector());
  }
  for (let i = 0; i < BATCH; i++) {
    const v = rngM.vector().scale(5.0);
    viewFrom.push(new Point(v.x, v.y, v.z));
  }
  for (let i = 0; i < BATCH; i++) {
    viewTo.push(rngM.pointInBall(Point.ORIGIN, 1.0));
  }
  const outPoints = filledPoints(BATCH);
  const outMatrices = filledMatrices(BATCH);

  return [
    {
      name: "VectorBenchmark.add",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = vectors[i];
          const b = normals[i];
          if (a !== undefined && b !== undefined) {
            outVectors[i] = a.add(b);
          }
        }
        return outVectors[probe]?.x ?? 0.0;
      },
    },
    {
      name: "VectorBenchmark.scale",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = vectors[i];
          if (a !== undefined) {
            outVectors[i] = a.scale(scalars[i] ?? 1.0);
          }
        }
        return outVectors[probe]?.x ?? 0.0;
      },
    },
    {
      name: "VectorBenchmark.dot",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = vectors[i];
          const b = normals[i];
          if (a !== undefined && b !== undefined) {
            outDoubles[i] = a.dot(b);
          }
        }
        return outDoubles[probe] ?? 0.0;
      },
    },
    {
      name: "VectorBenchmark.cross",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = vectors[i];
          const b = normals[i];
          if (a !== undefined && b !== undefined) {
            outVectors[i] = a.cross(b);
          }
        }
        return outVectors[probe]?.x ?? 0.0;
      },
    },
    {
      name: "VectorBenchmark.normalized",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = vectors[i];
          if (a !== undefined) {
            outVectors[i] = a.normalized();
          }
        }
        return outVectors[probe]?.x ?? 0.0;
      },
    },
    {
      name: "VectorBenchmark.reflect",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = vectors[i];
          const n = normals[i];
          if (a !== undefined && n !== undefined) {
            outVectors[i] = a.reflect(n);
          }
        }
        return outVectors[probe]?.x ?? 0.0;
      },
    },
    {
      name: "ColorBenchmark.add",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = colorsA[i];
          const b = colorsB[i];
          if (a !== undefined && b !== undefined) {
            outColors[i] = a.add(b);
          }
        }
        return outColors[probe]?.red ?? 0.0;
      },
    },
    {
      name: "ColorBenchmark.hadamard",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = colorsA[i];
          const b = colorsB[i];
          if (a !== undefined && b !== undefined) {
            outColors[i] = a.hadamard(b);
          }
        }
        return outColors[probe]?.red ?? 0.0;
      },
    },
    {
      name: "ColorBenchmark.scale",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = colorsA[i];
          if (a !== undefined) {
            outColors[i] = a.scale(colorScalars[i] ?? 1.0);
          }
        }
        return outColors[probe]?.red ?? 0.0;
      },
    },
    {
      name: "MatrixBenchmark.mulPoint",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const m = matricesA[i];
          const p = points[i];
          if (m !== undefined && p !== undefined) {
            outPoints[i] = m.mulPoint(p);
          }
        }
        return outPoints[probe]?.x ?? 0.0;
      },
    },
    {
      name: "MatrixBenchmark.mulVector",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const m = matricesA[i];
          const v = mVectors[i];
          if (m !== undefined && v !== undefined) {
            outVectors[i] = m.mulVector(v);
          }
        }
        return outVectors[probe]?.x ?? 0.0;
      },
    },
    {
      name: "MatrixBenchmark.mulMatrix",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const a = matricesA[i];
          const b = matricesB[i];
          if (a !== undefined && b !== undefined) {
            outMatrices[i] = a.mul(b);
          }
        }
        return outMatrices[probe]?.m00 ?? 0.0;
      },
    },
    {
      name: "MatrixBenchmark.transpose",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const m = matricesA[i];
          if (m !== undefined) {
            outMatrices[i] = m.transpose();
          }
        }
        return outMatrices[probe]?.m00 ?? 0.0;
      },
    },
    {
      name: "MatrixBenchmark.inverse",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const m = matricesA[i];
          if (m !== undefined) {
            outMatrices[i] = m.inverse();
          }
        }
        return outMatrices[probe]?.m00 ?? 0.0;
      },
    },
    {
      name: "MatrixBenchmark.viewTransform",
      opsPerInvocation: BATCH,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const from = viewFrom[i];
          const to = viewTo[i];
          if (from !== undefined && to !== undefined) {
            outMatrices[i] = viewTransform(from, to, Vector.UP);
          }
        }
        return outMatrices[probe]?.m00 ?? 0.0;
      },
    },
  ];
}

interface ShapeSpec {
  readonly name: string;
  readonly create: () => Shape;
  readonly inside: (rng: Rng) => Point;
  readonly hasMiss: boolean;
}

const SHAPE_SPECS: readonly ShapeSpec[] = [
  {
    name: "sphere",
    create: () => new Sphere(),
    inside: (r) => r.pointInBall(Point.ORIGIN, 0.5),
    hasMiss: true,
  },
  {
    name: "plane",
    create: () => new Plane(),
    inside: (r) => new Point(r.range(-2.0, 2.0), 0.0, r.range(-2.0, 2.0)),
    hasMiss: false,
  },
  {
    name: "cube",
    create: () => new Cube(),
    inside: (r) => r.pointInBall(Point.ORIGIN, 0.5),
    hasMiss: true,
  },
  {
    name: "cylinder",
    create: () => new Cylinder({ min: -1, max: 1, closed: true }),
    inside: (r) => r.pointInBall(Point.ORIGIN, 0.5),
    hasMiss: true,
  },
  {
    name: "cone",
    create: () => new Cone({ min: -1, max: 0, closed: true }),
    inside: (r) => r.pointInBall(new Point(0.0, -0.6, 0.0), 0.3),
    hasMiss: true,
  },
  {
    name: "triangle",
    create: () => new Triangle(new Point(0, 1, 0), new Point(-1, 0, 0), new Point(1, 0, 0)),
    inside: (r) => new Point(r.range(-0.4, 0.4), r.range(0.05, 0.5), 0.0),
    hasMiss: true,
  },
];

function makeRays(
  rng: Rng,
  target: (r: Rng, outward: Vector) => Point,
  size: number = BATCH,
): Ray[] {
  const rays: Ray[] = [];
  for (let i = 0; i < size; i++) {
    const outward = rng.unitVector();
    const origin = Point.ORIGIN.addVector(outward.scale(5.0));
    const dir = target(rng, outward).subPoint(origin).normalized();
    rays.push(new Ray(origin, dir));
  }
  return rays;
}

function makeMissRays(rng: Rng, size: number = BATCH): Ray[] {
  return makeRays(
    rng,
    (r, outward) => {
      const random = r.unitVector();
      const perp = random.sub(outward.scale(random.dot(outward))).normalized();
      return Point.ORIGIN.addVector(perp.scale(3.0));
    },
    size,
  );
}

let shapeSitesPolluted = false;
function polluteShapeCallSites(): void {
  if (shapeSitesPolluted) {
    return;
  }
  shapeSitesPolluted = true;
  const rng = new Rng(99n);
  const xs = new Intersections();
  const pairs: { readonly shape: Shape; readonly rays: Ray[] }[] = [];
  for (const spec of SHAPE_SPECS) {
    pairs.push({
      shape: spec.create(),
      rays: makeRays(rng, (r) => spec.inside(r), 128),
    });
  }
  for (let round = 0; round < 10; round++) {
    for (const pair of pairs) {
      for (const ray of pair.rays) {
        xs.clear();
        ray.intersect(pair.shape, xs);
        const hit = xs.hit();
        if (hit !== null) {
          blackhole(normalAtShape(pair.shape, ray.position(hit.distance)).x);
        }
      }
    }
  }
}

function buildShapesBenchmarks(): BenchmarkCase[] {
  const cases: BenchmarkCase[] = [];
  const xs = new Intersections();

  for (const spec of SHAPE_SPECS) {
    const modes: readonly boolean[] = spec.hasMiss ? [true, false] : [true];
    for (const expectHit of modes) {
      const rng = new Rng(10n);
      const shape = spec.create();
      const rays = expectHit ? makeRays(rng, (r) => spec.inside(r)) : makeMissRays(rng);

      // Verify rays actually match hit/miss expectation
      for (const ray of rays) {
        xs.clear();
        ray.intersect(shape, xs);
        if ((xs.hit() !== null) !== expectHit) {
          throw new Error(
            `Benchmark ray invariant failed for ${spec.name}/${expectHit ? "hit" : "miss"}`,
          );
        }
      }

      cases.push({
        name: `IntersectBenchmark.${spec.name}/${expectHit ? "hit" : "miss"}`,
        opsPerInvocation: BATCH,
        setup: polluteShapeCallSites,
        run: () => {
          let totalHits = 0;
          for (let i = 0; i < BATCH; i++) {
            const ray = rays[i];
            if (ray !== undefined) {
              xs.clear();
              ray.intersect(shape, xs);
              totalHits += xs.length;
            }
          }
          return totalHits;
        },
      });
    }
  }

  for (const shapeName of ["sphere", "cube"] as const) {
    const rng = new Rng(11n);
    const target: Shape = shapeName === "sphere" ? new Sphere() : new Cube();
    const pts: Point[] = [];
    if (shapeName === "sphere") {
      for (let i = 0; i < BATCH; i++) {
        const v = rng.unitVector();
        pts.push(new Point(v.x, v.y, v.z));
      }
    } else {
      for (let i = 0; i < BATCH; i++) {
        const v = rng.unitVector();
        const m = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
        pts.push(new Point(v.x / m, v.y / m, v.z / m));
      }
    }
    const outNormals = filledVectors(BATCH);

    cases.push({
      name: `NormalAtBenchmark.${shapeName}`,
      opsPerInvocation: BATCH,
      setup: polluteShapeCallSites,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const p = pts[i];
          if (p !== undefined) {
            outNormals[i] = normalAtShape(target, p);
          }
        }
        return outNormals[probe]?.x ?? 0.0;
      },
    });
  }

  // Intersections.hit and hitIndex on 128 lists of 8 intersections
  const listsCount = BATCH / 8;
  const rngI = new Rng(12n);
  const sphere = new Sphere();
  const lists: Intersections[] = [];
  for (let i = 0; i < listsCount; i++) {
    const list = new Intersections();
    for (let j = 0; j < 8; j++) {
      list.pushPair(rngI.range(-5.0, 10.0), sphere);
    }
    lists.push(list);
  }
  const outHits: (Intersection | null)[] = [];
  for (let i = 0; i < listsCount; i++) {
    outHits.push(null);
  }
  const outHitIndices = new Int32Array(listsCount);

  cases.push({
    name: "IntersectionsBenchmark.hit",
    opsPerInvocation: listsCount,
    run: (probe) => {
      for (let i = 0; i < listsCount; i++) {
        const list = lists[i];
        if (list !== undefined) {
          outHits[i] = list.hit();
        }
      }
      return outHits[probe % listsCount]?.distance ?? -1.0;
    },
  });

  cases.push({
    name: "IntersectionsBenchmark.hitIndex",
    opsPerInvocation: listsCount,
    run: (probe) => {
      for (let i = 0; i < listsCount; i++) {
        const list = lists[i];
        if (list !== undefined) {
          outHitIndices[i] = list.hitIndex();
        }
      }
      return outHitIndices[probe % listsCount] ?? -1;
    },
  });

  // Intersection.prepareComputations on sphere hits
  const rngPrep = new Rng(13n);
  const glassSphere = new Sphere(new Material({ transparency: 0.9, refractiveIndex: 1.5 }));
  const prepRays = makeRays(rngPrep, (r) => r.pointInBall(Point.ORIGIN, 0.5), listsCount);
  const prepHits: Intersection[] = [];
  const prepLists: Intersections[] = [];
  for (let i = 0; i < listsCount; i++) {
    const ray = prepRays[i];
    if (ray !== undefined) {
      const list = new Intersections();
      ray.intersect(glassSphere, list);
      const hit = list.hit();
      if (hit !== null) {
        prepHits.push(hit);
        prepLists.push(list);
      }
    }
  }
  const prepCount = prepHits.length;

  cases.push({
    name: "IntersectionsBenchmark.prepareComputations",
    opsPerInvocation: prepCount,
    run: () => {
      let acc = 0.0;
      for (let i = 0; i < prepCount; i++) {
        const hit = prepHits[i];
        const ray = prepRays[i];
        const list = prepLists[i];
        if (hit !== undefined && ray !== undefined && list !== undefined) {
          const comp = hit.prepareComputations(ray, list);
          acc += comp.overPoint.x + comp.refractiveIndex1 + comp.refractiveIndex2;
        }
      }
      return acc;
    },
  });

  // Phong lighting benchmarks (solid color and patterned surface)
  const rngLit = new Rng(14n);
  const litSphere = new Sphere();
  const solidMaterial = new Material({
    color: new Color(0.8, 0.4, 0.2),
    ambient: 0.1,
    diffuse: 0.7,
    specular: 0.9,
    shininess: 200.0,
  });
  const patternedMaterial = new Material({
    colorProvider: new StripePattern(Color.WHITE, Color.BLACK, scaling(0.5, 0.5, 0.5)),
    ambient: 0.1,
    diffuse: 0.7,
    specular: 0.9,
    shininess: 200.0,
  });
  const light = new Light(new Point(-10.0, 10.0, -10.0), Color.WHITE);
  const litPoints: Point[] = [];
  const litEyes: Vector[] = [];
  const litNormals: Vector[] = [];
  for (let i = 0; i < BATCH; i++) {
    const n = rngLit.unitVector();
    litPoints.push(new Point(n.x, n.y, n.z));
    litNormals.push(n);
    litEyes.push(rngLit.unitVector());
  }
  const outLitColors = filledColors(BATCH);

  cases.push({
    name: "LightingBenchmark.phong",
    opsPerInvocation: BATCH,
    run: (probe) => {
      for (let i = 0; i < BATCH; i++) {
        const p = litPoints[i];
        const e = litEyes[i];
        const n = litNormals[i];
        if (p !== undefined && e !== undefined && n !== undefined) {
          outLitColors[i] = solidMaterial.lighting(litSphere, light, p, e, n, false);
        }
      }
      return outLitColors[probe]?.red ?? 0.0;
    },
  });

  cases.push({
    name: "LightingBenchmark.pattern",
    opsPerInvocation: BATCH,
    run: (probe) => {
      for (let i = 0; i < BATCH; i++) {
        const p = litPoints[i];
        const e = litEyes[i];
        const n = litNormals[i];
        if (p !== undefined && e !== undefined && n !== undefined) {
          outLitColors[i] = patternedMaterial.lighting(litSphere, light, p, e, n, false);
        }
      }
      return outLitColors[probe]?.red ?? 0.0;
    },
  });

  // Group (with BVH divide) and CSG intersection benchmarks
  const rngComp = new Rng(15n);
  const group = new Group();
  for (let gx = -1; gx <= 1; gx++) {
    for (let gz = -1; gz <= 1; gz++) {
      group.add(
        new Sphere(
          Material.DEFAULT,
          translation(gx * 0.5, 0.0, gz * 0.5).mul(scaling(0.2, 0.2, 0.2)),
        ),
      );
    }
  }
  group.divide(2);
  const groupRays = makeRays(rngComp, (r) => r.pointInBall(Point.ORIGIN, 0.6));

  cases.push({
    name: "IntersectBenchmark.group-bvh",
    opsPerInvocation: BATCH,
    setup: polluteShapeCallSites,
    run: () => {
      let totalHits = 0;
      for (let i = 0; i < BATCH; i++) {
        const ray = groupRays[i];
        if (ray !== undefined) {
          xs.clear();
          ray.intersect(group, xs);
          totalHits += xs.length;
        }
      }
      return totalHits;
    },
  });

  const csg = new ConstructiveSolidGeometry(
    "difference",
    new Cube(),
    new Sphere(Material.DEFAULT, scaling(1.2, 1.2, 1.2)),
  );
  const csgRays = makeRays(rngComp, (r) => r.pointInBall(Point.ORIGIN, 0.5));

  cases.push({
    name: "IntersectBenchmark.csg-difference",
    opsPerInvocation: BATCH,
    setup: polluteShapeCallSites,
    run: () => {
      let totalHits = 0;
      for (let i = 0; i < BATCH; i++) {
        const ray = csgRays[i];
        if (ray !== undefined) {
          xs.clear();
          ray.intersect(csg, xs);
          totalHits += xs.length;
        }
      }
      return totalHits;
    },
  });

  return cases;
}

function buildColorProviderBenchmarks(): BenchmarkCase[] {
  const rng = new Rng(20n);
  const scale = scaling(0.3, 0.3, 0.3);
  const checkers = new UvCheckers(16, 8, Color.WHITE, Color.BLACK);
  const alignCheck = () =>
    new UvAlignCheck(rng.color(), Color.RED, Color.GREEN, Color.BLUE, Color.WHITE);

  const imgSize = 256;
  const imgBuf = new Uint32Array(imgSize * imgSize);
  for (let i = 0; i < imgBuf.length; i++) {
    imgBuf[i] = Math.floor(rng.range(0.0, 16777216.0));
  }
  const image = new UvImage(imgSize, imgSize, imgBuf);

  interface ProviderEntry {
    readonly name: string;
    readonly provider: ColorProvider;
  }

  const providers: readonly ProviderEntry[] = [
    { name: "stripes", provider: new StripePattern(Color.WHITE, Color.BLACK, scale) },
    { name: "checkers", provider: new CheckerPattern(Color.WHITE, Color.BLACK, scale) },
    { name: "gradient", provider: new GradientPattern(Color.WHITE, Color.BLACK, scale) },
    { name: "rings", provider: new RingPattern(Color.WHITE, Color.BLACK, scale) },
    {
      name: "nested",
      provider: new ComplexPattern(
        new StripePattern(Color.WHITE, Color.BLACK, rotationY(1.0)),
        new RingPattern(Color.RED, Color.BLUE, scale),
        scale,
      ),
    },
    { name: "map-planar", provider: new TextureMap(checkers, PlanarMapping.INSTANCE) },
    { name: "map-spherical", provider: new TextureMap(checkers, SphericalMapping.INSTANCE) },
    { name: "map-cylindrical", provider: new TextureMap(checkers, CylindricalMapping.INSTANCE) },
    { name: "map-image", provider: new TextureMap(image, SphericalMapping.INSTANCE) },
    {
      name: "cube-map",
      provider: new CubeMap({
        left: alignCheck(),
        front: alignCheck(),
        right: alignCheck(),
        back: alignCheck(),
        up: alignCheck(),
        down: alignCheck(),
      }),
    },
  ];

  const shape = new Sphere(
    Material.DEFAULT,
    translation(1.0, 0.5, 0.0).mul(scaling(2.0, 2.0, 2.0)),
  );
  const rngPts = new Rng(21n);
  const points: Point[] = [];
  for (let i = 0; i < BATCH; i++) {
    const v = rngPts.unitVector();
    points.push(shape.transformation.mulPoint(new Point(v.x, v.y, v.z)));
  }
  const outColors = filledColors(BATCH);

  let polluted = false;
  const pollute = (): void => {
    if (polluted) {
      return;
    }
    polluted = true;
    for (let round = 0; round < 5; round++) {
      for (const entry of providers) {
        const provider = entry.provider;
        for (let i = 0; i < BATCH; i++) {
          const p = points[i];
          if (p !== undefined) {
            blackhole(colorAtColorProvider(provider, shape, p).red);
          }
        }
      }
    }
  };

  const cases: BenchmarkCase[] = [];
  for (const entry of providers) {
    const provider = entry.provider;
    cases.push({
      name: `ColorProviderBenchmark.${entry.name}`,
      opsPerInvocation: BATCH,
      setup: pollute,
      run: (probe) => {
        for (let i = 0; i < BATCH; i++) {
          const p = points[i];
          if (p !== undefined) {
            outColors[i] = colorAtColorProvider(provider, shape, p);
          }
        }
        return outColors[probe]?.red ?? 0.0;
      },
    });
  }
  return cases;
}

export function allBenchmarks(): BenchmarkCase[] {
  return [
    ...buildPrimitivesBenchmarks(),
    ...buildShapesBenchmarks(),
    ...buildColorProviderBenchmarks(),
  ];
}
