import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { EPSILON } from "../math.ts";
import { Matrix, Point, Vector, type Transformation } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import type { Shape } from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

export interface CylinderOptions {
  readonly min?: number;
  readonly max?: number;
  readonly closed?: boolean;
  readonly material?: Material;
  readonly transformation?: Transformation;
}

export class Cylinder extends ShapeBase {
  readonly kind = "cylinder" as const;

  private minValue: number;
  private maxValue: number;
  closed: boolean;

  constructor(options: CylinderOptions = {}) {
    super(options.material ?? Material.DEFAULT, options.transformation ?? Matrix.IDENTITY);
    const min = options.min ?? Number.NEGATIVE_INFINITY;
    const max = options.max ?? Number.POSITIVE_INFINITY;
    if (Number.isNaN(min) || Number.isNaN(max) || min > max) {
      throw new RangeError(`Cylinder requires min <= max, got min=${min}, max=${max}`);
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
      throw new RangeError(`Cylinder min (${value}) must be <= max (${this.maxValue})`);
    }
    this.minValue = value;
    this.invalidateCachedBounds();
  }

  get max(): number {
    return this.maxValue;
  }

  set max(value: number) {
    if (Number.isNaN(value) || value < this.minValue) {
      throw new RangeError(`Cylinder max (${value}) must be >= min (${this.minValue})`);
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
  ): boolean {
    const x = ox + dx * distance;
    const z = oz + dz * distance;
    return x * x + z * z <= 1.0;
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
    const a = dx * dx + dz * dz;
    const dirSq = a + dy * dy;

    if (dirSq > 0.0 && a > EPSILON * EPSILON * dirSq) {
      const b = 2.0 * (ox * dx + oz * dz);
      const c = ox * ox + oz * oz - 1.0;
      const discriminant = b * b - 4.0 * a * c;
      if (discriminant >= 0.0) {
        const doubleA = 2.0 * a;
        const root = Math.sqrt(discriminant);
        const t0 = (-b - root) / doubleA;
        const t1 = (-b + root) / doubleA;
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

    if (this.closed && dirSq > 0.0 && dy * dy >= EPSILON * EPSILON * dirSq) {
      if (Number.isFinite(this.minValue)) {
        const tMin = (this.minValue - oy) / dy;
        if (Cylinder.checkCap(ox, oz, dx, dz, tMin)) {
          intersections.pushPair(tMin, this);
        }
      }

      if (Number.isFinite(this.maxValue)) {
        const tMax = (this.maxValue - oy) / dy;
        if (Cylinder.checkCap(ox, oz, dx, dz, tMax)) {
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
      if (Number.isFinite(this.maxValue) && dist <= 1.0 && point.y >= this.maxValue - EPSILON) {
        return Vector.UP;
      }
      if (Number.isFinite(this.minValue) && dist <= 1.0 && point.y <= this.minValue + EPSILON) {
        return Vector.DOWN;
      }
    }
    return new Vector(point.x, 0.0, point.z);
  }

  normalAt(worldPoint: Point): Vector {
    return this.normalToWorld(this.localNormalAt(this.worldToObject(worldPoint)));
  }

  boundingBox(): BoundingBox {
    return new BoundingBox(
      new Point(-1.0, this.minValue, -1.0),
      new Point(1.0, this.maxValue, 1.0),
    );
  }

  parentSpaceBounds(): BoundingBox {
    return this.boundingBox().transform(this.transformation);
  }

  equals(other: Shape): boolean {
    return (
      this === other ||
      (other.kind === "cylinder" &&
        this.baseEquals(other) &&
        this.closed === other.closed &&
        this.minValue === other.minValue &&
        this.maxValue === other.maxValue)
    );
  }

  override toString(): string {
    return `Cylinder(min=${this.minValue}, max=${this.maxValue}, closed=${this.closed})`;
  }
}
