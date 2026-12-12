import { EPSILON, coarseEquals } from "../math.ts";

export class Vector {
  static readonly ZERO = new Vector(0.0, 0.0, 0.0);
  static readonly UP = new Vector(0.0, 1.0, 0.0);
  static readonly DOWN = new Vector(0.0, -1.0, 0.0);
  static readonly RIGHT = new Vector(1.0, 0.0, 0.0);
  static readonly LEFT = new Vector(-1.0, 0.0, 0.0);
  static readonly FORWARD = new Vector(0.0, 0.0, 1.0);
  static readonly BACKWARD = new Vector(0.0, 0.0, -1.0);

  readonly x: number;
  readonly y: number;
  readonly z: number;

  constructor(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  add(other: Vector): Vector {
    return new Vector(this.x + other.x, this.y + other.y, this.z + other.z);
  }

  sub(other: Vector): Vector {
    return new Vector(this.x - other.x, this.y - other.y, this.z - other.z);
  }

  negate(): Vector {
    return new Vector(-this.x, -this.y, -this.z);
  }

  scale(factor: number): Vector {
    return new Vector(this.x * factor, this.y * factor, this.z * factor);
  }

  div(divisor: number): Vector {
    return new Vector(this.x / divisor, this.y / divisor, this.z / divisor);
  }

  magnitudeSquared(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  magnitude(): number {
    return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
  }

  normalized(): Vector {
    const x = this.x;
    const y = this.y;
    const z = this.z;
    const magSq = x * x + y * y + z * z;
    if (magSq > 0.0 && Number.isFinite(magSq)) {
      const invMag = 1.0 / Math.sqrt(magSq);
      return new Vector(x * invMag, y * invMag, z * invMag);
    }
    if (x === 0.0 && y === 0.0 && z === 0.0) {
      return Vector.ZERO;
    }
    const mag = Math.hypot(x, y, z);
    if (mag === 0.0 || !Number.isFinite(mag)) {
      return Vector.ZERO;
    }
    return new Vector(x / mag, y / mag, z / mag);
  }

  dot(other: Vector): number {
    return this.x * other.x + this.y * other.y + this.z * other.z;
  }

  cross(other: Vector): Vector {
    return new Vector(
      this.y * other.z - this.z * other.y,
      this.z * other.x - this.x * other.z,
      this.x * other.y - this.y * other.x,
    );
  }

  reflect(normal: Vector): Vector {
    const scale = 2.0 * this.dot(normal);
    return new Vector(
      this.x - normal.x * scale,
      this.y - normal.y * scale,
      this.z - normal.z * scale,
    );
  }

  equals(other: Vector): boolean {
    return this.x === other.x && this.y === other.y && this.z === other.z;
  }

  coarseEquals(other: Vector, epsilon: number = EPSILON): boolean {
    return (
      coarseEquals(this.x, other.x, epsilon) &&
      coarseEquals(this.y, other.y, epsilon) &&
      coarseEquals(this.z, other.z, epsilon)
    );
  }

  toString(): string {
    return `Vector(x=${this.x}, y=${this.y}, z=${this.z})`;
  }
}
