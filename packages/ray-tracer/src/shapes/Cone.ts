import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { EPSILON } from "../math.ts";
import { Matrix, Point, Vector, type Transformation } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import type { Shape } from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

export interface ConeOptions {
  readonly min?: number;
  readonly max?: number;
  readonly closed?: boolean;
  readonly material?: Material;
  readonly transformation?: Transformation;
}

export class Cone extends ShapeBase {
  readonly kind = "cone" as const;

  private minValue: number;
  private maxValue: number;
  closed: boolean;

  constructor(options: ConeOptions = {}) {
    super(options.material ?? Material.DEFAULT, options.transformation ?? Matrix.IDENTITY);
    const min = options.min ?? Number.NEGATIVE_INFINITY;
    const max = options.max ?? Number.POSITIVE_INFINITY;
    if (Number.isNaN(min) || Number.isNaN(max) || min > max) {
      throw new RangeError(`Cone requires min <= max, got min=${min}, max=${max}`);
    }
    this.minValue = min;
    this.maxValue = max;
    this.closed = options.closed ?? false;
  }

  get min(): number {
    return this.minValue;
  }

  set min(value: number) {
    if (Number.isNaN(value) || value > this.maxValue) {
      throw new RangeError(`Cone min (${value}) must be <= max (${this.maxValue})`);
    }
    this.minValue = value;
    this.invalidateCachedBounds();
  }

  get max(): number {
    return this.maxValue;
  }

  set max(value: number) {
    if (Number.isNaN(value) || value < this.minValue) {
      throw new RangeError(`Cone max (${value}) must be >= min (${this.minValue})`);
    }
    this.maxValue = value;
    this.invalidateCachedBounds();
  }

  private static checkCap(
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    distance: number,
    radius: number,
  ): boolean {
    const x = ox + dx * distance;
    const z = oz + dz * distance;
    return x * x + z * z <= radius * radius;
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
    if (dirSq === 0.0) {
      return;
    }
    const a = dx * dx - dy * dy + dz * dz;
    const b = 2.0 * (ox * dx - oy * dy + oz * dz);
    const c = ox * ox - oy * oy + oz * oz;

    if (Math.abs(a) < EPSILON * dirSq) {
      if (Math.abs(b) > EPSILON * EPSILON * Math.sqrt(dirSq)) {
        // b already includes the factor of 2 in a*t^2 + b*t + c = 0, so b*t + c = 0 => t = -c / b
        const t = -c / b;
        const y = oy + dy * t;
        if (this.minValue < y && y < this.maxValue) {
          intersections.pushPair(t, this);
        }
      }
    } else {
      const discriminant = b * b - 4.0 * a * c;
      if (discriminant >= 0.0) {
        const doubleA = 2.0 * a;
        const root = Math.sqrt(discriminant);
        let t0 = (-b - root) / doubleA;
        let t1 = (-b + root) / doubleA;
        if (t0 > t1) {
          const tmp = t0;
          t0 = t1;
          t1 = tmp;
        }
        const y0 = oy + dy * t0;
        if (this.minValue < y0 && y0 < this.maxValue) {
          intersections.pushPair(t0, this);
        }
        const y1 = oy + dy * t1;
        if (this.minValue < y1 && y1 < this.maxValue) {
          intersections.pushPair(t1, this);
        }
      }
    }

    if (this.closed && dy * dy >= EPSILON * EPSILON * dirSq) {
      if (Number.isFinite(this.minValue)) {
        const tMin = (this.minValue - oy) / dy;
        if (Cone.checkCap(ox, oz, dx, dz, tMin, this.minValue)) {
          intersections.pushPair(tMin, this);
        }
      }

      if (Number.isFinite(this.maxValue)) {
        const tMax = (this.maxValue - oy) / dy;
        if (Cone.checkCap(ox, oz, dx, dz, tMax, this.maxValue)) {
          intersections.pushPair(tMax, this);
        }
      }
    }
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
    const dist = point.x * point.x + point.z * point.z;
    if (this.closed) {
      if (
        Number.isFinite(this.maxValue) &&
        dist <= this.maxValue * this.maxValue &&
        point.y >= this.maxValue - EPSILON
      ) {
        return Vector.UP;
      }
      if (
        Number.isFinite(this.minValue) &&
        dist <= this.minValue * this.minValue &&
        point.y <= this.minValue + EPSILON
      ) {
        return Vector.DOWN;
      }
    }
    let y = Math.sqrt(dist);
    if (point.y > 0.0) {
      y = -y;
    }
    return new Vector(point.x, y, point.z);
  }

  normalAt(worldPoint: Point): Vector {
    return this.normalToWorld(this.localNormalAt(this.worldToObject(worldPoint)));
  }

  boundingBox(): BoundingBox {
    const limit = Math.max(Math.abs(this.minValue), Math.abs(this.maxValue));
    return new BoundingBox(
      new Point(-limit, this.minValue, -limit),
      new Point(limit, this.maxValue, limit),
    );
  }

  parentSpaceBounds(): BoundingBox {
    return this.boundingBox().transform(this.transformation);
  }

  equals(other: Shape): boolean {
    return (
      this === other ||
      (other.kind === "cone" &&
        this.baseEquals(other) &&
        this.closed === other.closed &&
        this.minValue === other.minValue &&
        this.maxValue === other.maxValue)
    );
  }

  override toString(): string {
    return `Cone(min=${this.minValue}, max=${this.maxValue}, closed=${this.closed})`;
  }
}
