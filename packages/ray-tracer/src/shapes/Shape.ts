import type { Intersections } from "../composites/Intersections.ts";
import type { Point, Vector } from "../primitives/index.ts";
import type { BoundingBox } from "./BoundingBox.ts";
import { Cone } from "./Cone.ts";
import { ConstructiveSolidGeometry } from "./ConstructiveSolidGeometry.ts";
import { Cube } from "./Cube.ts";
import { Cylinder } from "./Cylinder.ts";
import { Group } from "./Group.ts";
import { Plane } from "./Plane.ts";
import { Sphere } from "./Sphere.ts";
import { Triangle } from "./Triangle.ts";

export type Shape =
  Sphere | Plane | Cube | Cylinder | Cone | Triangle | Group | ConstructiveSolidGeometry;

/**
 * Transforms a ray `(ox, oy, oz, dx, dy, dz)` into `shape`'s object space with zero heap
 * allocations and dispatches to the concrete shape using `instanceof` checks so Bun AOT
 * proves the exact class and never marks `intersections` as exposed to unknown code.
 */
export function intersectShape(
  shape: Shape,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  intersections: Intersections,
): void {
  const m = shape.transformationInverse;
  const lox = m.m00 * ox + m.m01 * oy + m.m02 * oz + m.m03;
  const loy = m.m10 * ox + m.m11 * oy + m.m12 * oz + m.m13;
  const loz = m.m20 * ox + m.m21 * oy + m.m22 * oz + m.m23;
  const ldx = m.m00 * dx + m.m01 * dy + m.m02 * dz;
  const ldy = m.m10 * dx + m.m11 * dy + m.m12 * dz;
  const ldz = m.m20 * dx + m.m21 * dy + m.m22 * dz;

  if (shape instanceof Cube) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof Sphere) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof Plane) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof Cylinder) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof Cone) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof Triangle) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof Group) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  } else if (shape instanceof ConstructiveSolidGeometry) {
    shape.intersectLocal(lox, loy, loz, ldx, ldy, ldz, intersections);
  }
}

export function normalAtShape(shape: Shape, worldPoint: Point): Vector {
  if (shape instanceof Cube) {
    return shape.normalAt(worldPoint);
  }
  if (shape instanceof Sphere) {
    return shape.normalAt(worldPoint);
  }
  if (shape instanceof Plane) {
    return shape.normalAt(worldPoint);
  }
  if (shape instanceof Cylinder) {
    return shape.normalAt(worldPoint);
  }
  if (shape instanceof Cone) {
    return shape.normalAt(worldPoint);
  }
  if (shape instanceof Triangle) {
    return shape.normalAt(worldPoint);
  }
  if (shape instanceof Group) {
    return shape.normalAt(worldPoint);
  }
  return shape.normalAt(worldPoint);
}

export function boundingBoxOfShape(shape: Shape): BoundingBox {
  if (shape instanceof Cube) {
    return shape.boundingBox();
  }
  if (shape instanceof Sphere) {
    return shape.boundingBox();
  }
  if (shape instanceof Plane) {
    return shape.boundingBox();
  }
  if (shape instanceof Cylinder) {
    return shape.boundingBox();
  }
  if (shape instanceof Cone) {
    return shape.boundingBox();
  }
  if (shape instanceof Triangle) {
    return shape.boundingBox();
  }
  if (shape instanceof Group) {
    return shape.boundingBox();
  }
  return shape.boundingBox();
}

export function parentSpaceBoundsOfShape(shape: Shape): BoundingBox {
  if (shape instanceof Cube) {
    return shape.parentSpaceBounds();
  }
  if (shape instanceof Sphere) {
    return shape.parentSpaceBounds();
  }
  if (shape instanceof Plane) {
    return shape.parentSpaceBounds();
  }
  if (shape instanceof Cylinder) {
    return shape.parentSpaceBounds();
  }
  if (shape instanceof Cone) {
    return shape.parentSpaceBounds();
  }
  if (shape instanceof Triangle) {
    return shape.parentSpaceBounds();
  }
  if (shape instanceof Group) {
    return shape.parentSpaceBounds();
  }
  return shape.parentSpaceBounds();
}

export function shapesEqual(a: Shape, b: Shape): boolean {
  if (a === b) {
    return true;
  }
  if (a instanceof Cube) {
    return a.equals(b);
  }
  if (a instanceof Sphere) {
    return a.equals(b);
  }
  if (a instanceof Plane) {
    return a.equals(b);
  }
  if (a instanceof Cylinder) {
    return a.equals(b);
  }
  if (a instanceof Cone) {
    return a.equals(b);
  }
  if (a instanceof Triangle) {
    return a.equals(b);
  }
  if (a instanceof Group) {
    return a.equals(b);
  }
  return a.equals(b);
}

export function shapeContains(container: Shape, target: Shape): boolean {
  if (container === target) {
    return true;
  }
  if (container instanceof Group) {
    return container.contains(target);
  }
  if (container instanceof ConstructiveSolidGeometry) {
    return container.contains(target);
  }
  return false;
}

export function divideShape(shape: Shape, threshold: number): void {
  if (shape instanceof Group) {
    shape.divide(threshold);
  } else if (shape instanceof ConstructiveSolidGeometry) {
    shape.divide(threshold);
  }
}
