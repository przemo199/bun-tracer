import { EPSILON, coarseEquals } from "../math.ts";
import { normalAtShape, shapesEqual, type Shape } from "../shapes/Shape.ts";
import { ComputedHit } from "./ComputedHit.ts";
import type { Intersections } from "./Intersections.ts";
import { Material } from "./Material.ts";
import type { Ray } from "./Ray.ts";

export function prepareComputationsForHit(
  distance: number,
  shape: Shape,
  ray: Ray,
  intersections: Intersections,
  hitIndex: number = -1,
): ComputedHit {
  const point = ray.position(distance);
  let normal = normalAtShape(shape, point);
  const camera = ray.direction.negate();
  const isInside = normal.dot(camera) < 0.0;

  if (isInside) {
    normal = normal.negate();
  }

  let refractiveIndex1 = Material.DEFAULT_REFRACTIVE_INDEX;
  let refractiveIndex2 = Material.DEFAULT_REFRACTIVE_INDEX;

  if (shape.material.isTransparent) {
    const containers = intersections.containerScratch;
    containers.length = 0;

    const count = intersections.length;
    const dists = intersections.distances;
    const shapes = intersections.shapes;
    for (let i = 0; i < count; i++) {
      const curShape = shapes[i];
      if (curShape === undefined) {
        continue;
      }
      const isThis =
        hitIndex >= 0
          ? i === hitIndex
          : coarseEquals(dists[i] ?? 0.0, distance) && curShape === shape;
      if (isThis) {
        const last = containers[containers.length - 1];
        refractiveIndex1 =
          last !== undefined ? last.material.refractiveIndex : Material.DEFAULT_REFRACTIVE_INDEX;
      }

      const existingIndex = findShapeIndex(containers, curShape);
      if (existingIndex >= 0) {
        containers.splice(existingIndex, 1);
      } else {
        containers.push(curShape);
      }

      if (isThis) {
        const last = containers[containers.length - 1];
        refractiveIndex2 =
          last !== undefined ? last.material.refractiveIndex : Material.DEFAULT_REFRACTIVE_INDEX;
        break;
      }
    }
    containers.length = 0;
  }

  return new ComputedHit(
    distance,
    shape,
    point,
    camera,
    normal,
    refractiveIndex1,
    refractiveIndex2,
    isInside,
  );
}

export class Intersection {
  readonly distance: number;
  readonly shape: Shape;

  constructor(distance: number, shape: Shape) {
    this.distance = distance;
    this.shape = shape;
  }

  prepareComputations(ray: Ray, intersections: Intersections): ComputedHit {
    return prepareComputationsForHit(this.distance, this.shape, ray, intersections);
  }

  isWithinDistance(distance: number): boolean {
    return this.distance >= 0.0 && this.distance < distance;
  }

  equals(other: Intersection): boolean {
    return this.distance === other.distance && shapesEqual(this.shape, other.shape);
  }

  coarseEquals(other: Intersection, epsilon: number = EPSILON): boolean {
    return (
      coarseEquals(this.distance, other.distance, epsilon) && shapesEqual(this.shape, other.shape)
    );
  }

  toString(): string {
    return `Intersection(distance=${this.distance}, shape=${this.shape.toString()})`;
  }
}

function findShapeIndex(containers: readonly Shape[], target: Shape): number {
  for (let i = 0; i < containers.length; i++) {
    if (containers[i] === target) {
      return i;
    }
  }
  return -1;
}
