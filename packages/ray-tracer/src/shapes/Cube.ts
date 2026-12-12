import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { EPSILON } from "../math.ts";
import { Matrix, Point, Vector, type Transformation } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import type { Shape } from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

const CUBE_MIN = new Point(-1.0, -1.0, -1.0);
const CUBE_MAX = new Point(1.0, 1.0, 1.0);

export class Cube extends ShapeBase {
  readonly kind = "cube" as const;

  constructor(
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(material, transformation);
  }

  intersectLocal(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    intersections: Intersections,
  ): void {
    const dirSq = dx * dx + dy * dy + dz * dz;
    if (!(dirSq > 0.0)) {
      return;
    }
    const epsSq = EPSILON * EPSILON * dirSq;

    let xMin: number;
    let xMax: number;
    if (dx * dx >= epsSq) {
      xMin = (-1.0 - ox) / dx;
      xMax = (1.0 - ox) / dx;
      if (xMin > xMax) {
        const tmp = xMin;
        xMin = xMax;
        xMax = tmp;
      }
    } else if (ox < -1.0 || ox > 1.0) {
      return;
    } else {
      xMin = Number.NEGATIVE_INFINITY;
      xMax = Number.POSITIVE_INFINITY;
    }

    let yMin: number;
    let yMax: number;
    if (dy * dy >= epsSq) {
      yMin = (-1.0 - oy) / dy;
      yMax = (1.0 - oy) / dy;
      if (yMin > yMax) {
        const tmp = yMin;
        yMin = yMax;
        yMax = tmp;
      }
    } else if (oy < -1.0 || oy > 1.0) {
      return;
    } else {
      yMin = Number.NEGATIVE_INFINITY;
      yMax = Number.POSITIVE_INFINITY;
    }

    const xyMin = xMin > yMin ? xMin : yMin;
    const xyMax = xMax < yMax ? xMax : yMax;
    if (!(xyMin <= xyMax)) {
      return;
    }

    let zMin: number;
    let zMax: number;
    if (dz * dz >= epsSq) {
      zMin = (-1.0 - oz) / dz;
      zMax = (1.0 - oz) / dz;
      if (zMin > zMax) {
        const tmp = zMin;
        zMin = zMax;
        zMax = tmp;
      }
    } else if (oz < -1.0 || oz > 1.0) {
      return;
    } else {
      zMin = Number.NEGATIVE_INFINITY;
      zMax = Number.POSITIVE_INFINITY;
    }

    const tMin = xyMin > zMin ? xyMin : zMin;
    const tMax = xyMax < zMax ? xyMax : zMax;
    if (!(tMin <= tMax)) {
      return;
    }

    intersections.pushPair(tMin, this);
    intersections.pushPair(tMax, this);
  }

  localIntersect(ray: Ray, intersections: Intersections): void {
    this.intersectLocal(
      ray.origin.x,
      ray.origin.y,
      ray.origin.z,
      ray.direction.x,
      ray.direction.y,
      ray.direction.z,
      intersections,
    );
  }

  localNormalAt(point: Point): Vector {
    const absX = Math.abs(point.x);
    const absY = Math.abs(point.y);
    const absZ = Math.abs(point.z);
    const maxComponent = Math.max(absX, absY, absZ);

    if (maxComponent === absX) {
      return new Vector(point.x, 0.0, 0.0);
    }
    if (maxComponent === absY) {
      return new Vector(0.0, point.y, 0.0);
    }
    return new Vector(0.0, 0.0, point.z);
  }

  normalAt(worldPoint: Point): Vector {
    return this.normalToWorld(this.localNormalAt(this.worldToObject(worldPoint)));
  }

  boundingBox(): BoundingBox {
    return new BoundingBox(CUBE_MIN, CUBE_MAX);
  }

  parentSpaceBounds(): BoundingBox {
    return this.boundingBox().transform(this.transformation);
  }

  equals(other: Shape): boolean {
    return this === other || (other.kind === "cube" && this.baseEquals(other));
  }

  override toString(): string {
    return `Cube(material=${this.material.toString()}, transformation=${this.transformation.toString()})`;
  }
}
