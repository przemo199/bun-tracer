import { clamp } from "../math.ts";
import { Color, Light, scaling, type Point } from "../primitives/index.ts";
import { intersectShape, type Shape } from "../shapes/Shape.ts";
import type { ShapeBase } from "../shapes/ShapeBase.ts";
import { Sphere } from "../shapes/Sphere.ts";
import type { ComputedHit } from "./ComputedHit.ts";
import { prepareComputationsForHit } from "./Intersection.ts";
import { Intersections } from "./Intersections.ts";
import { Material } from "./Material.ts";
import { Ray } from "./Ray.ts";

export class World {
  static readonly MAX_REFLECTION_ITERATIONS = 6;
  static readonly DEFAULT_COLOR = Color.BLACK;

  readonly lights: Light[];
  readonly shapes: Shape[];

  constructor(lights: Light[] = [], shapes: Shape[] = []) {
    this.lights = lights;
    this.shapes = shapes;
  }

  /** Creates the book's standard default world for tests. */
  static default(): World {
    const light = Light.DEFAULT;
    const outer = new Sphere(
      new Material({
        color: new Color(0.8, 1.0, 0.6),
        diffuse: 0.7,
        specular: 0.2,
      }),
    );
    const inner = new Sphere(Material.DEFAULT, scaling(0.5, 0.5, 0.5));
    return new World([light], [outer, inner]);
  }

  collectIntersections(ray: Ray, intersections: Intersections): void {
    intersections.clear();
    const ox = ray.origin.x;
    const oy = ray.origin.y;
    const oz = ray.origin.z;
    const dx = ray.direction.x;
    const dy = ray.direction.y;
    const dz = ray.direction.z;
    const shapes = this.shapes;
    for (let i = 0; i < shapes.length; i++) {
      const shape = shapes[i];
      if (shape !== undefined) {
        intersectShape(shape, ox, oy, oz, dx, dy, dz, intersections);
      }
    }
    intersections.sort();
  }

  shadeHit(
    computedHit: ComputedHit,
    intersections: Intersections,
    remainingIterations: number = World.MAX_REFLECTION_ITERATIONS,
  ): Color {
    const shape = computedHit.shape;
    const overPoint = computedHit.overPoint;
    const cameraDirection = computedHit.cameraDirection;
    const normal = computedHit.normal;
    const material = shape.material;
    let surfaceR = 0.0;
    let surfaceG = 0.0;
    let surfaceB = 0.0;

    const lights = this.lights;
    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      if (light !== undefined) {
        const inShadow = this.isShadowed(overPoint, light, intersections);
        const lit = material.lighting(shape, light, overPoint, cameraDirection, normal, inShadow);
        surfaceR += lit.red;
        surfaceG += lit.green;
        surfaceB += lit.blue;
      }
    }

    const reflected = this.reflectedColor(computedHit, intersections, remainingIterations);
    const refracted = this.refractedColor(computedHit, intersections, remainingIterations);

    if (material.isReflective && material.isTransparent) {
      const reflectance = computedHit.schlick();
      const transmit = 1.0 - reflectance;
      return new Color(
        surfaceR + reflected.red * reflectance + refracted.red * transmit,
        surfaceG + reflected.green * reflectance + refracted.green * transmit,
        surfaceB + reflected.blue * reflectance + refracted.blue * transmit,
      );
    }

    return new Color(
      surfaceR + reflected.red + refracted.red,
      surfaceG + reflected.green + refracted.green,
      surfaceB + reflected.blue + refracted.blue,
    );
  }

  colorAt(
    ray: Ray,
    intersections: Intersections = new Intersections(),
    remainingIterations: number = World.MAX_REFLECTION_ITERATIONS,
  ): Color {
    return this.localColorAt(ray, intersections, remainingIterations);
  }

  private localColorAt(ray: Ray, intersections: Intersections, remainingIterations: number): Color {
    this.collectIntersections(ray, intersections);
    const hitIdx = intersections.hitIndex();
    if (hitIdx < 0) {
      return World.DEFAULT_COLOR;
    }
    const shape = intersections.shapes[hitIdx];
    if (shape === undefined) {
      return World.DEFAULT_COLOR;
    }
    const distance = intersections.distances[hitIdx] ?? 0.0;
    const computedHit = prepareComputationsForHit(distance, shape, ray, intersections, hitIdx);
    return this.shadeHit(computedHit, intersections, remainingIterations);
  }

  /**
   * Checks whether `point` is shadowed from `light`. Stops at the first blocking
   * shadow-casting shape without sorting or intersecting remaining shapes.
   */
  isShadowed(
    point: Point,
    light: Light,
    intersections: Intersections = new Intersections(),
  ): boolean {
    const dx = light.position.x - point.x;
    const dy = light.position.y - point.y;
    const dz = light.position.z - point.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq === 0.0) {
      return false;
    }
    let distanceToLight: number;
    let dirX: number;
    let dirY: number;
    let dirZ: number;
    if (Number.isFinite(distSq) && distSq > 1e-300) {
      distanceToLight = Math.sqrt(distSq);
      const invDist = 1.0 / distanceToLight;
      dirX = dx * invDist;
      dirY = dy * invDist;
      dirZ = dz * invDist;
    } else {
      distanceToLight = Math.hypot(dx, dy, dz);
      if (!(distanceToLight > 0.0) || !Number.isFinite(distanceToLight)) {
        return false;
      }
      dirX = dx / distanceToLight;
      dirY = dy / distanceToLight;
      dirZ = dz / distanceToLight;
    }
    const ox = point.x;
    const oy = point.y;
    const oz = point.z;
    const shapes = this.shapes;
    for (let i = 0; i < shapes.length; i++) {
      const shape = shapes[i];
      if (shape === undefined || !shape.material.castsShadow) {
        continue;
      }
      intersections.clear();
      intersectShape(shape, ox, oy, oz, dirX, dirY, dirZ, intersections);
      const count = intersections.length;
      const dists = intersections.distances;
      const hitShapes = intersections.shapes;
      for (let j = 0; j < count; j++) {
        const d = dists[j] ?? -1.0;
        if (d >= 0.0 && d < distanceToLight) {
          const hitShape = hitShapes[j];
          if (hitShape !== undefined && shapeCastsShadowInHierarchy(hitShape)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  reflectedColor(
    computedHit: ComputedHit,
    intersections: Intersections,
    remainingIterations: number = World.MAX_REFLECTION_ITERATIONS,
  ): Color {
    if (remainingIterations <= 0 || computedHit.shape.material.isUnreflective) {
      return World.DEFAULT_COLOR;
    }
    const reflectedRay = new Ray(computedHit.overPoint, computedHit.reflectDirection());
    const reflected = this.localColorAt(reflectedRay, intersections, remainingIterations - 1);
    return reflected.scale(computedHit.shape.material.reflectiveness);
  }

  refractedColor(
    computedHit: ComputedHit,
    intersections: Intersections,
    remainingIterations: number = World.MAX_REFLECTION_ITERATIONS,
  ): Color {
    if (remainingIterations <= 0 || computedHit.shape.material.isOpaque) {
      return World.DEFAULT_COLOR;
    }
    const nRatio = computedHit.refractiveIndex1 / computedHit.refractiveIndex2;
    const cosI = clamp(computedHit.cameraDirection.dot(computedHit.normal), -1.0, 1.0);
    const sin2t = nRatio * nRatio * (1.0 - cosI * cosI);
    if (!(sin2t <= 1.0)) {
      return World.DEFAULT_COLOR;
    }
    const cosT = Math.sqrt(1.0 - sin2t);
    const direction = computedHit.normal
      .scale(nRatio * cosI - cosT)
      .sub(computedHit.cameraDirection.scale(nRatio));
    const refractedRay = new Ray(computedHit.underPoint(), direction);
    const refracted = this.localColorAt(refractedRay, intersections, remainingIterations - 1);
    return refracted.scale(computedHit.shape.material.transparency);
  }

  toString(): string {
    return `World(lights=${this.lights.length}, shapes=${this.shapes.length})`;
  }
}

function shapeCastsShadowInHierarchy(shape: ShapeBase): boolean {
  let current: ShapeBase | null = shape;
  while (current !== null) {
    if (!current.material.castsShadow) {
      return false;
    }
    current = current.parent;
  }
  return true;
}
