import type { Ray } from "../composites/Ray.ts";
import { EPSILON } from "../math.ts";
import { Point, type Transformation } from "../primitives/index.ts";
import { parentSpaceBoundsOfShape, type Shape } from "./Shape.ts";

const POS_INF = Number.POSITIVE_INFINITY;
const NEG_INF = Number.NEGATIVE_INFINITY;

export class BoundingBox {
  min: Point;
  max: Point;

  constructor(
    min: Point = new Point(POS_INF, POS_INF, POS_INF),
    max: Point = new Point(NEG_INF, NEG_INF, NEG_INF),
  ) {
    this.min = min;
    this.max = max;
  }

  static fromShapes(shapes: readonly Shape[]): BoundingBox {
    const box = new BoundingBox();
    for (let i = 0; i < shapes.length; i++) {
      const shape = shapes[i];
      if (shape !== undefined) {
        box.addBox(parentSpaceBoundsOfShape(shape));
      }
    }
    return box;
  }

  isEmpty(): boolean {
    return this.min.x > this.max.x || this.min.y > this.max.y || this.min.z > this.max.z;
  }

  clone(): BoundingBox {
    return new BoundingBox(this.min, this.max);
  }

  addPoint(point: Point): void {
    const minX = point.x < this.min.x ? point.x : this.min.x;
    const minY = point.y < this.min.y ? point.y : this.min.y;
    const minZ = point.z < this.min.z ? point.z : this.min.z;
    const maxX = point.x > this.max.x ? point.x : this.max.x;
    const maxY = point.y > this.max.y ? point.y : this.max.y;
    const maxZ = point.z > this.max.z ? point.z : this.max.z;
    this.min = new Point(minX, minY, minZ);
    this.max = new Point(maxX, maxY, maxZ);
  }

  addBox(box: BoundingBox): void {
    if (box.isEmpty()) {
      return;
    }
    this.addPoint(box.min);
    this.addPoint(box.max);
  }

  addShape(shape: Shape): void {
    this.addBox(parentSpaceBoundsOfShape(shape));
  }

  containsPoint(point: Point): boolean {
    return (
      this.min.x <= point.x &&
      point.x <= this.max.x &&
      this.min.y <= point.y &&
      point.y <= this.max.y &&
      this.min.z <= point.z &&
      point.z <= this.max.z
    );
  }

  containsBox(box: BoundingBox): boolean {
    if (box.isEmpty()) {
      return false;
    }
    return this.containsPoint(box.min) && this.containsPoint(box.max);
  }

  /**
   * Transforms this AABB using affine interval arithmetic (Arvo's method), skipping zero matrix
   * entries so `0 * ±Infinity` never yields `NaN` for unbounded shapes (`Plane`, open cylinders/cones).
   */
  transform(transformation: Transformation): BoundingBox {
    if (this.isEmpty()) {
      return new BoundingBox();
    }
    const minX = this.min.x;
    const minY = this.min.y;
    const minZ = this.min.z;
    const maxX = this.max.x;
    const maxY = this.max.y;
    const maxZ = this.max.z;

    let outMinX = transformation.m03;
    let outMaxX = transformation.m03;
    if (transformation.m00 !== 0.0) {
      const a = transformation.m00 * minX;
      const b = transformation.m00 * maxX;
      outMinX += a < b ? a : b;
      outMaxX += a > b ? a : b;
    }
    if (transformation.m01 !== 0.0) {
      const a = transformation.m01 * minY;
      const b = transformation.m01 * maxY;
      outMinX += a < b ? a : b;
      outMaxX += a > b ? a : b;
    }
    if (transformation.m02 !== 0.0) {
      const a = transformation.m02 * minZ;
      const b = transformation.m02 * maxZ;
      outMinX += a < b ? a : b;
      outMaxX += a > b ? a : b;
    }

    let outMinY = transformation.m13;
    let outMaxY = transformation.m13;
    if (transformation.m10 !== 0.0) {
      const a = transformation.m10 * minX;
      const b = transformation.m10 * maxX;
      outMinY += a < b ? a : b;
      outMaxY += a > b ? a : b;
    }
    if (transformation.m11 !== 0.0) {
      const a = transformation.m11 * minY;
      const b = transformation.m11 * maxY;
      outMinY += a < b ? a : b;
      outMaxY += a > b ? a : b;
    }
    if (transformation.m12 !== 0.0) {
      const a = transformation.m12 * minZ;
      const b = transformation.m12 * maxZ;
      outMinY += a < b ? a : b;
      outMaxY += a > b ? a : b;
    }

    let outMinZ = transformation.m23;
    let outMaxZ = transformation.m23;
    if (transformation.m20 !== 0.0) {
      const a = transformation.m20 * minX;
      const b = transformation.m20 * maxX;
      outMinZ += a < b ? a : b;
      outMaxZ += a > b ? a : b;
    }
    if (transformation.m21 !== 0.0) {
      const a = transformation.m21 * minY;
      const b = transformation.m21 * maxY;
      outMinZ += a < b ? a : b;
      outMaxZ += a > b ? a : b;
    }
    if (transformation.m22 !== 0.0) {
      const a = transformation.m22 * minZ;
      const b = transformation.m22 * maxZ;
      outMinZ += a < b ? a : b;
      outMaxZ += a > b ? a : b;
    }

    return new BoundingBox(
      new Point(outMinX, outMinY, outMinZ),
      new Point(outMaxX, outMaxY, outMaxZ),
    );
  }

  intersectsScalars(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
  ): boolean {
    if (this.isEmpty()) {
      return false;
    }

    const dirSq = dx * dx + dy * dy + dz * dz;
    if (!(dirSq > 0.0)) {
      return false;
    }
    const epsSq = EPSILON * EPSILON * dirSq;

    let xMin: number;
    let xMax: number;
    if (dx * dx >= epsSq) {
      xMin = (this.min.x - ox) / dx;
      xMax = (this.max.x - ox) / dx;
      if (xMin > xMax) {
        const tmp = xMin;
        xMin = xMax;
        xMax = tmp;
      }
    } else if (ox < this.min.x || ox > this.max.x) {
      return false;
    } else {
      xMin = NEG_INF;
      xMax = POS_INF;
    }

    let yMin: number;
    let yMax: number;
    if (dy * dy >= epsSq) {
      yMin = (this.min.y - oy) / dy;
      yMax = (this.max.y - oy) / dy;
      if (yMin > yMax) {
        const tmp = yMin;
        yMin = yMax;
        yMax = tmp;
      }
    } else if (oy < this.min.y || oy > this.max.y) {
      return false;
    } else {
      yMin = NEG_INF;
      yMax = POS_INF;
    }

    const xyMin = xMin > yMin ? xMin : yMin;
    const xyMax = xMax < yMax ? xMax : yMax;
    if (!(xyMin <= xyMax)) {
      return false;
    }

    let zMin: number;
    let zMax: number;
    if (dz * dz >= epsSq) {
      zMin = (this.min.z - oz) / dz;
      zMax = (this.max.z - oz) / dz;
      if (zMin > zMax) {
        const tmp = zMin;
        zMin = zMax;
        zMax = tmp;
      }
    } else if (oz < this.min.z || oz > this.max.z) {
      return false;
    } else {
      zMin = NEG_INF;
      zMax = POS_INF;
    }

    const tMin = xyMin > zMin ? xyMin : zMin;
    const tMax = xyMax < zMax ? xyMax : zMax;
    return tMin <= tMax;
  }

  intersects(ray: Ray): boolean {
    return this.intersectsScalars(
      ray.origin.x,
      ray.origin.y,
      ray.origin.z,
      ray.direction.x,
      ray.direction.y,
      ray.direction.z,
    );
  }

  splitBounds(): readonly [BoundingBox, BoundingBox] {
    if (this.isEmpty()) {
      return [new BoundingBox(), new BoundingBox()];
    }

    const finiteX = Number.isFinite(this.min.x) && Number.isFinite(this.max.x);
    const finiteY = Number.isFinite(this.min.y) && Number.isFinite(this.max.y);
    const finiteZ = Number.isFinite(this.min.z) && Number.isFinite(this.max.z);

    // Divide half-extents to compute span without overflowing to Infinity for [-MAX, +MAX]
    const halfDx = finiteX ? this.max.x * 0.5 - this.min.x * 0.5 : -1.0;
    const halfDy = finiteY ? this.max.y * 0.5 - this.min.y * 0.5 : -1.0;
    const halfDz = finiteZ ? this.max.z * 0.5 - this.min.z * 0.5 : -1.0;
    const greatest = Math.max(halfDx, halfDy, halfDz);

    if (greatest <= 0.0) {
      return [this.clone(), this.clone()];
    }

    let x0 = this.min.x;
    let y0 = this.min.y;
    let z0 = this.min.z;
    let x1 = this.max.x;
    let y1 = this.max.y;
    let z1 = this.max.z;

    if (greatest === halfDx) {
      const mid = this.min.x * 0.5 + this.max.x * 0.5;
      x0 = mid;
      x1 = mid;
    } else if (greatest === halfDy) {
      const mid = this.min.y * 0.5 + this.max.y * 0.5;
      y0 = mid;
      y1 = mid;
    } else {
      const mid = this.min.z * 0.5 + this.max.z * 0.5;
      z0 = mid;
      z1 = mid;
    }

    const midMin = new Point(x0, y0, z0);
    const midMax = new Point(x1, y1, z1);
    return [new BoundingBox(this.min, midMax), new BoundingBox(midMin, this.max)];
  }

  equals(other: BoundingBox): boolean {
    return this === other || (this.min.equals(other.min) && this.max.equals(other.max));
  }

  coarseEquals(other: BoundingBox, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (this.min.coarseEquals(other.min, epsilon) && this.max.coarseEquals(other.max, epsilon))
    );
  }

  toString(): string {
    return `BoundingBox(min=${this.min.toString()}, max=${this.max.toString()})`;
  }
}
