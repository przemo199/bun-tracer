import { EPSILON, coarseEquals } from "../math.ts";
import { Vector } from "./Vector.ts";

export class Point {
  static readonly ORIGIN = new Point(0.0, 0.0, 0.0);

  readonly x: number;
  readonly y: number;
  readonly z: number;

  constructor(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  addVector(vector: Vector): Point {
    return new Point(this.x + vector.x, this.y + vector.y, this.z + vector.z);
  }

  subPoint(other: Point): Vector {
    return new Vector(this.x - other.x, this.y - other.y, this.z - other.z);
  }

  subVector(vector: Vector): Point {
    return new Point(this.x - vector.x, this.y - vector.y, this.z - vector.z);
  }

  negate(): Point {
    return new Point(-this.x, -this.y, -this.z);
  }

  withX(x: number): Point {
    return new Point(x, this.y, this.z);
  }

  withY(y: number): Point {
    return new Point(this.x, y, this.z);
  }

  withZ(z: number): Point {
    return new Point(this.x, this.y, z);
  }

  equals(other: Point): boolean {
    return this.x === other.x && this.y === other.y && this.z === other.z;
  }

  coarseEquals(other: Point, epsilon: number = EPSILON): boolean {
    return (
      coarseEquals(this.x, other.x, epsilon) &&
      coarseEquals(this.y, other.y, epsilon) &&
      coarseEquals(this.z, other.z, epsilon)
    );
  }

  toString(): string {
    return `Point(x=${this.x}, y=${this.y}, z=${this.z})`;
  }
}
