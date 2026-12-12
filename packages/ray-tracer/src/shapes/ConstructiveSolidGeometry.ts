import { Intersections } from "../composites/Intersections.ts";
import { Material } from "../composites/Material.ts";
import type { Ray } from "../composites/Ray.ts";
import { Matrix, type Point, type Transformation, type Vector } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import { Group } from "./Group.ts";
import {
  divideShape,
  intersectShape,
  parentSpaceBoundsOfShape,
  shapeContains,
  shapesEqual,
  type Shape,
} from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

export type CsgOperand = "union" | "intersection" | "difference";

export class ConstructiveSolidGeometry extends ShapeBase {
  readonly kind = "csg" as const;

  readonly operand: CsgOperand;
  readonly left: Shape;
  readonly right: Shape;

  constructor(
    operand: CsgOperand,
    left: Shape,
    right: Shape,
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    if (left === right || shapeContains(left, right) || shapeContains(right, left)) {
      throw new Error("CSG left and right operands must be distinct, non-overlapping subtrees");
    }
    if (left.parent !== null && !(left.parent instanceof Group)) {
      throw new Error("CSG left operand already belongs to another CSG node");
    }
    if (right.parent !== null && !(right.parent instanceof Group)) {
      throw new Error("CSG right operand already belongs to another CSG node");
    }
    super(material, transformation);
    this.operand = operand;
    this.left = left;
    this.right = right;
    if (left.parent instanceof Group) {
      left.parent.removeChild(left);
    }
    if (right.parent instanceof Group) {
      right.parent.removeChild(right);
    }
    this.left.parent = this;
    this.right.parent = this;
  }

  static intersectionAllowed(
    operand: CsgOperand,
    leftHit: boolean,
    inLeft: boolean,
    inRight: boolean,
  ): boolean {
    switch (operand) {
      case "union":
        return (leftHit && !inRight) || (!leftHit && !inLeft);
      case "intersection":
        return (leftHit && inRight) || (!leftHit && inLeft);
      case "difference":
        return (leftHit && !inRight) || (!leftHit && inLeft);
    }
  }

  filterIntersections(intersections: Intersections): Intersections {
    const result = new Intersections();
    let inLeft = false;
    let inRight = false;
    const count = intersections.length;
    const dists = intersections.distances;
    const shapes = intersections.shapes;
    const left = this.left;
    const operand = this.operand;

    for (let i = 0; i < count; i++) {
      const hitShape = shapes[i];
      if (hitShape === undefined) {
        continue;
      }
      const leftHit = shapeContains(left, hitShape);

      if (ConstructiveSolidGeometry.intersectionAllowed(operand, leftHit, inLeft, inRight)) {
        result.pushPair(dists[i] ?? 0.0, hitShape);
      }

      if (leftHit) {
        inLeft = !inLeft;
      } else {
        inRight = !inRight;
      }
    }

    return result;
  }

  localNormalAt(_point: Point): Vector {
    throw new Error("ConstructiveSolidGeometry does not have a local normal");
  }

  normalAt(_worldPoint: Point): Vector {
    throw new Error("ConstructiveSolidGeometry does not have a normal");
  }

  private getBounds(): BoundingBox {
    if (this.cachedBounds !== null) {
      return this.cachedBounds;
    }
    const box = new BoundingBox();
    box.addBox(parentSpaceBoundsOfShape(this.left));
    box.addBox(parentSpaceBoundsOfShape(this.right));
    this.cachedBounds = box;
    return box;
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
    if (!this.getBounds().intersectsScalars(ox, oy, oz, dx, dy, dz)) {
      return;
    }

    const local = new Intersections();
    intersectShape(this.left, ox, oy, oz, dx, dy, dz, local);
    intersectShape(this.right, ox, oy, oz, dx, dy, dz, local);

    if (local.isEmpty()) {
      return;
    }

    local.sort();
    intersections.pushAll(this.filterIntersections(local));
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

  contains(other: Shape): boolean {
    return this === other || shapeContains(this.left, other) || shapeContains(this.right, other);
  }

  boundingBox(): BoundingBox {
    return this.getBounds().clone();
  }

  parentSpaceBounds(): BoundingBox {
    return this.getBounds().transform(this.transformation);
  }

  divide(threshold: number): void {
    divideShape(this.left, threshold);
    divideShape(this.right, threshold);
  }

  equals(other: Shape): boolean {
    return (
      this === other ||
      (other.kind === "csg" &&
        this.baseEquals(other) &&
        this.operand === other.operand &&
        shapesEqual(this.left, other.left) &&
        shapesEqual(this.right, other.right))
    );
  }

  override toString(): string {
    return `ConstructiveSolidGeometry(operand=${this.operand}, left=${this.left.toString()}, right=${this.right.toString()})`;
  }
}
