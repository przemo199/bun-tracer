import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { EPSILON } from "../math.ts";
import { Matrix, Point, Vector, type Transformation } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import type { Shape } from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

const PLANE_MIN = new Point(Number.NEGATIVE_INFINITY, 0.0, Number.NEGATIVE_INFINITY);
const PLANE_MAX = new Point(Number.POSITIVE_INFINITY, 0.0, Number.POSITIVE_INFINITY);

export class Plane extends ShapeBase {
  readonly kind = "plane" as const;

  constructor(
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(material, transformation);
  }

  intersectLocal(
    _ox: number,
    oy: number,
    _oz: number,
    dx: number,
    dy: number,
    dz: number,
    intersections: Intersections,
  ): void {
    const dirSq = dx * dx + dy * dy + dz * dz;
    if (!(dirSq > 0.0) || dy * dy < EPSILON * EPSILON * dirSq) {
      return;
    }
    intersections.pushPair(-oy / dy, this);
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

  localNormalAt(_point: Point): Vector {
    return Vector.UP;
  }

  normalAt(_worldPoint: Point): Vector {
    return this.normalToWorld(Vector.UP);
  }

  boundingBox(): BoundingBox {
    return new BoundingBox(PLANE_MIN, PLANE_MAX);
  }

  parentSpaceBounds(): BoundingBox {
    return this.boundingBox().transform(this.transformation);
  }

  equals(other: Shape): boolean {
    return this === other || (other.kind === "plane" && this.baseEquals(other));
  }

  override toString(): string {
    return `Plane(material=${this.material.toString()}, transformation=${this.transformation.toString()})`;
  }
}
