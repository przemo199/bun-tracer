import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { Matrix, Point, Vector, type Transformation } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import type { Shape } from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

const SPHERE_MIN = new Point(-1.0, -1.0, -1.0);
const SPHERE_MAX = new Point(1.0, 1.0, 1.0);

export class Sphere extends ShapeBase {
  readonly kind = "sphere" as const;

  constructor(
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(material, transformation);
  }

  static glass(transformation: Transformation = Matrix.IDENTITY): Sphere {
    return new Sphere(Material.GLASS, transformation);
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
    const a = dx * dx + dy * dy + dz * dz;
    if (!(a > 0.0)) {
      return;
    }
    const b = 2.0 * (ox * dx + oy * dy + oz * dz);
    const c = ox * ox + oy * oy + oz * oz - 1.0;

    const discriminant = b * b - 4.0 * a * c;
    if (!(discriminant >= 0.0)) {
      return;
    }
    const doubleA = 2.0 * a;
    const root = Math.sqrt(discriminant);
    const t0 = (-b - root) / doubleA;
    const t1 = (-b + root) / doubleA;
    intersections.pushPair(t0, this);
    intersections.pushPair(t1, this);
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
    return new Vector(point.x, point.y, point.z);
  }

  normalAt(worldPoint: Point): Vector {
    return this.normalToWorld(this.localNormalAt(this.worldToObject(worldPoint)));
  }

  boundingBox(): BoundingBox {
    return new BoundingBox(SPHERE_MIN, SPHERE_MAX);
  }

  parentSpaceBounds(): BoundingBox {
    return this.boundingBox().transform(this.transformation);
  }

  equals(other: Shape): boolean {
    return this === other || (other.kind === "sphere" && this.baseEquals(other));
  }

  override toString(): string {
    return `Sphere(material=${this.material.toString()}, transformation=${this.transformation.toString()})`;
  }
}
