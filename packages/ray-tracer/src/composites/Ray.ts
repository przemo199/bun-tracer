import type { Matrix, Point, Vector } from "../primitives/index.ts";
import { intersectShape, type Shape } from "../shapes/Shape.ts";
import type { Intersections } from "./Intersections.ts";

export class Ray {
  readonly origin: Point;
  readonly direction: Vector;

  constructor(origin: Point, direction: Vector) {
    this.origin = origin;
    this.direction = direction;
  }

  position(distance: number): Point {
    return this.origin.addVector(this.direction.scale(distance));
  }

  transform(matrix: Matrix): Ray {
    return new Ray(matrix.mulPoint(this.origin), matrix.mulVector(this.direction));
  }

  intersect(shape: Shape, intersections: Intersections): void {
    intersectShape(
      shape,
      Number(this.origin.x),
      Number(this.origin.y),
      Number(this.origin.z),
      Number(this.direction.x),
      Number(this.direction.y),
      Number(this.direction.z),
      intersections,
    );
  }

  toString(): string {
    return `Ray(origin=${this.origin.toString()}, direction=${this.direction.toString()})`;
  }
}
