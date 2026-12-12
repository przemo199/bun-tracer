import { Material } from "../composites/Material.ts";
import { Matrix, type Point, type Transformation, type Vector } from "../primitives/index.ts";
import type { BoundingBox } from "./BoundingBox.ts";

export class ShapeBase {
  material: Material;
  parent: ShapeBase | null = null;
  protected cachedBounds: BoundingBox | null = null;

  private transformMatrix: Transformation;
  private transformInverse: Transformation;
  private normalTransformMatrix: Transformation;

  constructor(
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    this.material = material;
    this.transformMatrix = transformation;
    this.transformInverse = transformation.inverse();
    this.normalTransformMatrix = this.transformInverse.transpose();
  }

  invalidateCachedBounds(): void {
    this.cachedBounds = null;
    let current = this.parent;
    while (current !== null) {
      current.cachedBounds = null;
      current = current.parent;
    }
  }

  get transformation(): Transformation {
    return this.transformMatrix;
  }

  set transformation(value: Transformation) {
    const inv = value.inverse();
    this.transformMatrix = value;
    this.transformInverse = inv;
    this.normalTransformMatrix = inv.transpose();
    this.invalidateCachedBounds();
  }

  get transformationInverse(): Transformation {
    return this.transformInverse;
  }

  get normalTransformation(): Transformation {
    return this.normalTransformMatrix;
  }

  worldToObject(point: Point): Point {
    const parentPoint = this.parent !== null ? this.parent.worldToObject(point) : point;
    return this.transformInverse.mulPoint(parentPoint);
  }

  normalToWorld(normal: Vector): Vector {
    const worldNormal = this.normalTransformMatrix.mulVector(normal).normalized();
    return this.parent !== null ? this.parent.normalToWorld(worldNormal) : worldNormal;
  }

  protected baseEquals(other: ShapeBase): boolean {
    return (
      this.transformMatrix.equals(other.transformMatrix) && this.material.equals(other.material)
    );
  }
}
