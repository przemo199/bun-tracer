import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { EPSILON } from "../math.ts";
import { Matrix, type Point, type Transformation, type Vector } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import type { Shape } from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

export class Triangle extends ShapeBase {
  readonly kind = "triangle" as const;

  readonly vertex1: Point;
  readonly vertex2: Point;
  readonly vertex3: Point;
  readonly edge1: Vector;
  readonly edge2: Vector;
  readonly normal: Vector;
  private readonly area2Sq: number;
  private readonly bounds: BoundingBox;

  constructor(
    vertex1: Point,
    vertex2: Point,
    vertex3: Point,
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(material, transformation);
    this.vertex1 = vertex1;
    this.vertex2 = vertex2;
    this.vertex3 = vertex3;
    this.edge1 = vertex2.subPoint(vertex1);
    this.edge2 = vertex3.subPoint(vertex1);
    const cross = this.edge2.cross(this.edge1);
    this.area2Sq = cross.magnitudeSquared();
    this.normal = cross.normalized();

    const box = new BoundingBox();
    box.addPoint(vertex1);
    box.addPoint(vertex2);
    box.addPoint(vertex3);
    this.bounds = box;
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
    if (this.area2Sq === 0.0) {
      return;
    }
    const dirSq = dx * dx + dy * dy + dz * dz;
    if (dirSq === 0.0) {
      return;
    }

    const e1x = this.edge1.x;
    const e1y = this.edge1.y;
    const e1z = this.edge1.z;
    const e2x = this.edge2.x;
    const e2y = this.edge2.y;
    const e2z = this.edge2.z;

    const dce2x = dy * e2z - dz * e2y;
    const dce2y = dz * e2x - dx * e2z;
    const dce2z = dx * e2y - dy * e2x;

    const det = e1x * dce2x + e1y * dce2y + e1z * dce2z;
    if (det * det < EPSILON * EPSILON * this.area2Sq * dirSq) {
      return;
    }

    const f = 1.0 / det;
    const p1x = ox - this.vertex1.x;
    const p1y = oy - this.vertex1.y;
    const p1z = oz - this.vertex1.z;

    const u = f * (p1x * dce2x + p1y * dce2y + p1z * dce2z);
    if (u < 0.0 || u > 1.0) {
      return;
    }

    const oce1x = p1y * e1z - p1z * e1y;
    const oce1y = p1z * e1x - p1x * e1z;
    const oce1z = p1x * e1y - p1y * e1x;

    const v = f * (dx * oce1x + dy * oce1y + dz * oce1z);
    if (v < 0.0 || u + v > 1.0) {
      return;
    }

    const t = f * (e2x * oce1x + e2y * oce1y + e2z * oce1z);
    intersections.pushPair(t, this);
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
    return this.normal;
  }

  normalAt(_worldPoint: Point): Vector {
    return this.normalToWorld(this.normal);
  }

  boundingBox(): BoundingBox {
    return this.bounds.clone();
  }

  parentSpaceBounds(): BoundingBox {
    return this.bounds.transform(this.transformation);
  }

  equals(other: Shape): boolean {
    return (
      this === other ||
      (other.kind === "triangle" &&
        this.baseEquals(other) &&
        this.vertex1.equals(other.vertex1) &&
        this.vertex2.equals(other.vertex2) &&
        this.vertex3.equals(other.vertex3))
    );
  }

  override toString(): string {
    return `Triangle(v1=${this.vertex1.toString()}, v2=${this.vertex2.toString()}, v3=${this.vertex3.toString()})`;
  }
}
