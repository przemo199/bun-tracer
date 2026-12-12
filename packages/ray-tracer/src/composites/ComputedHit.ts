import { EPSILON, clamp } from "../math.ts";
import { Point, Vector } from "../primitives/index.ts";
import type { Shape } from "../shapes/Shape.ts";

export class ComputedHit {
  readonly distance: number;
  readonly shape: Shape;
  readonly point: Point;
  readonly overPoint: Point;
  readonly cameraDirection: Vector;
  readonly normal: Vector;
  /** Computed only for non-opaque surfaces; 1.0 otherwise. */
  readonly refractiveIndex1: number;
  readonly refractiveIndex2: number;
  readonly isInside: boolean;

  constructor(
    distance: number,
    shape: Shape,
    point: Point,
    cameraDirection: Vector,
    normal: Vector,
    refractiveIndex1: number,
    refractiveIndex2: number,
    isInside: boolean,
  ) {
    this.distance = distance;
    this.shape = shape;
    this.point = point;
    this.overPoint = new Point(
      point.x + normal.x * EPSILON,
      point.y + normal.y * EPSILON,
      point.z + normal.z * EPSILON,
    );
    this.cameraDirection = cameraDirection;
    this.normal = normal;
    this.refractiveIndex1 = refractiveIndex1;
    this.refractiveIndex2 = refractiveIndex2;
    this.isInside = isInside;
  }

  reflectDirection(): Vector {
    const inX = -this.cameraDirection.x;
    const inY = -this.cameraDirection.y;
    const inZ = -this.cameraDirection.z;
    const nx = this.normal.x;
    const ny = this.normal.y;
    const nz = this.normal.z;
    const scale = 2.0 * (inX * nx + inY * ny + inZ * nz);
    return new Vector(inX - nx * scale, inY - ny * scale, inZ - nz * scale);
  }

  underPoint(): Point {
    return new Point(
      this.point.x - this.normal.x * EPSILON,
      this.point.y - this.normal.y * EPSILON,
      this.point.z - this.normal.z * EPSILON,
    );
  }

  schlick(): number {
    let cos = clamp(this.cameraDirection.dot(this.normal), 0.0, 1.0);

    if (this.refractiveIndex1 > this.refractiveIndex2) {
      const refractionRatio = this.refractiveIndex1 / this.refractiveIndex2;
      const sin2t = refractionRatio * refractionRatio * (1.0 - cos * cos);

      if (!(sin2t <= 1.0)) {
        return 1.0;
      }

      cos = Math.sqrt(1.0 - sin2t);
    }

    const ratio =
      (this.refractiveIndex1 - this.refractiveIndex2) /
      (this.refractiveIndex1 + this.refractiveIndex2);
    const r0 = ratio * ratio;
    const oneMinusCos = 1.0 - cos;
    const oneMinusCos2 = oneMinusCos * oneMinusCos;
    const oneMinusCos5 = oneMinusCos2 * oneMinusCos2 * oneMinusCos;
    return r0 + (1.0 - r0) * oneMinusCos5;
  }
}
