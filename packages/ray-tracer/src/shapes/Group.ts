import type { Intersections, Ray } from "../composites/index.ts";
import { Material } from "../composites/Material.ts";
import { Matrix, type Point, type Transformation, type Vector } from "../primitives/index.ts";
import { BoundingBox } from "./BoundingBox.ts";
import {
  divideShape,
  intersectShape,
  parentSpaceBoundsOfShape,
  shapeContains,
  shapesEqual,
  type Shape,
} from "./Shape.ts";
import { ShapeBase } from "./ShapeBase.ts";

function isAncestorOf(potentialAncestor: ShapeBase, node: ShapeBase): boolean {
  let current: ShapeBase | null = node;
  while (current !== null) {
    if (current === potentialAncestor) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

export class Group extends ShapeBase {
  readonly kind = "group" as const;

  private readonly childList: Shape[] = [];

  constructor(
    material: Material = Material.DEFAULT,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(material, transformation);
  }

  get children(): readonly Shape[] {
    return this.childList;
  }

  removeChild(shape: Shape): boolean {
    const idx = this.childList.indexOf(shape);
    if (idx < 0) {
      return false;
    }
    this.childList.splice(idx, 1);
    if (shape.parent === this) {
      shape.parent = null;
    }
    this.invalidateCachedBounds();
    return true;
  }

  private attachChild(shape: Shape): void {
    if (isAncestorOf(shape, this)) {
      throw new Error("Cannot add a shape that would create a cycle in the shape hierarchy");
    }
    if (shape.parent === this) {
      return;
    }
    if (shape.parent !== null) {
      if (shape.parent instanceof Group) {
        shape.parent.removeChild(shape);
      } else {
        throw new Error("Cannot reparent a shape that already belongs to a CSG node");
      }
    }
    shape.parent = this;
    this.childList.push(shape);
  }

  add(shape: Shape): void {
    this.attachChild(shape);
    this.invalidateCachedBounds();
  }

  addAll(shapes: readonly Shape[]): void {
    try {
      for (let i = 0; i < shapes.length; i++) {
        const shape = shapes[i];
        if (shape !== undefined) {
          this.attachChild(shape);
        }
      }
    } finally {
      this.invalidateCachedBounds();
    }
  }

  invalidateBounds(): void {
    this.invalidateCachedBounds();
  }

  localNormalAt(_point: Point): Vector {
    throw new Error("Group does not have a local normal");
  }

  normalAt(_worldPoint: Point): Vector {
    throw new Error("Group does not have a normal");
  }

  private getBounds(): BoundingBox {
    if (this.cachedBounds !== null) {
      return this.cachedBounds;
    }
    const box = BoundingBox.fromShapes(this.childList);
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
    if (this.childList.length === 0) {
      return;
    }
    if (!this.getBounds().intersectsScalars(ox, oy, oz, dx, dy, dz)) {
      return;
    }
    const children = this.childList;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child !== undefined) {
        intersectShape(child, ox, oy, oz, dx, dy, dz, intersections);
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

  contains(other: Shape): boolean {
    if (this === other) {
      return true;
    }
    const children = this.childList;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child !== undefined && shapeContains(child, other)) {
        return true;
      }
    }
    return false;
  }

  boundingBox(): BoundingBox {
    return this.getBounds().clone();
  }

  parentSpaceBounds(): BoundingBox {
    return this.getBounds().transform(this.transformation);
  }

  partitionChildren(): readonly [Shape[], Shape[]] {
    const [leftBox, rightBox] = this.getBounds().splitBounds();
    const leftGroup: Shape[] = [];
    const rightGroup: Shape[] = [];
    const remaining: Shape[] = [];

    for (let i = 0; i < this.childList.length; i++) {
      const child = this.childList[i];
      if (child === undefined) {
        continue;
      }
      const childBox = parentSpaceBoundsOfShape(child);
      const inLeft = leftBox.containsBox(childBox);
      const inRight = rightBox.containsBox(childBox);
      if (inLeft && !inRight) {
        child.parent = null;
        leftGroup.push(child);
      } else if (inRight && !inLeft) {
        child.parent = null;
        rightGroup.push(child);
      } else {
        remaining.push(child);
      }
    }

    this.childList.length = 0;
    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i];
      if (item !== undefined) {
        this.childList.push(item);
      }
    }
    this.invalidateCachedBounds();
    return [leftGroup, rightGroup];
  }

  addSubGroup(shapes: readonly Shape[]): void {
    if (shapes.length === 0) {
      return;
    }
    const subGroup = new Group();
    subGroup.addAll(shapes);
    this.add(subGroup);
  }

  divide(threshold: number): void {
    if (!Number.isFinite(threshold) || threshold < 1) {
      return;
    }
    const originalCount = this.childList.length;
    if (originalCount >= threshold) {
      const [left, right] = this.partitionChildren();
      if (left.length === originalCount) {
        this.addAll(left);
      } else if (right.length === originalCount) {
        this.addAll(right);
      } else {
        this.addSubGroup(left);
        this.addSubGroup(right);
      }
    }

    for (let i = 0; i < this.childList.length; i++) {
      const child = this.childList[i];
      if (child !== undefined) {
        divideShape(child, threshold);
      }
    }
  }

  equals(other: Shape): boolean {
    if (this === other) {
      return true;
    }
    if (other.kind !== "group" || !this.baseEquals(other)) {
      return false;
    }
    if (this.childList.length !== other.childList.length) {
      return false;
    }
    for (let i = 0; i < this.childList.length; i++) {
      const a = this.childList[i];
      const b = other.childList[i];
      if (a === undefined || b === undefined || !shapesEqual(a, b)) {
        return false;
      }
    }
    return true;
  }

  override toString(): string {
    return `Group(children=${this.childList.length})`;
  }
}
