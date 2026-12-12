import { EPSILON, coarseEquals } from "../math.ts";
import { Point } from "./Point.ts";
import { Vector } from "./Vector.ts";

/**
 * Immutable 4x4 matrix stored as 16 flat numeric fields so Bun AOT compiles element loads
 * into direct fixed-offset reads with zero bounds checks.
 */
export class Matrix {
  static readonly IDENTITY = new Matrix(
    1.0,
    0.0,
    0.0,
    0.0,
    0.0,
    1.0,
    0.0,
    0.0,
    0.0,
    0.0,
    1.0,
    0.0,
    0.0,
    0.0,
    0.0,
    1.0,
  );

  readonly m00: number;
  readonly m01: number;
  readonly m02: number;
  readonly m03: number;
  readonly m10: number;
  readonly m11: number;
  readonly m12: number;
  readonly m13: number;
  readonly m20: number;
  readonly m21: number;
  readonly m22: number;
  readonly m23: number;
  readonly m30: number;
  readonly m31: number;
  readonly m32: number;
  readonly m33: number;

  constructor(
    m00: number,
    m01: number,
    m02: number,
    m03: number,
    m10: number,
    m11: number,
    m12: number,
    m13: number,
    m20: number,
    m21: number,
    m22: number,
    m23: number,
    m30: number,
    m31: number,
    m32: number,
    m33: number,
  ) {
    this.m00 = m00;
    this.m01 = m01;
    this.m02 = m02;
    this.m03 = m03;
    this.m10 = m10;
    this.m11 = m11;
    this.m12 = m12;
    this.m13 = m13;
    this.m20 = m20;
    this.m21 = m21;
    this.m22 = m22;
    this.m23 = m23;
    this.m30 = m30;
    this.m31 = m31;
    this.m32 = m32;
    this.m33 = m33;
  }

  static identity(): Matrix {
    return Matrix.IDENTITY;
  }

  static fromArray(values: readonly number[] | Float64Array): Matrix {
    if (values.length !== 16) {
      throw new RangeError(`Expected 16 matrix elements, got ${values.length}`);
    }
    return new Matrix(
      values[0] ?? 0.0,
      values[1] ?? 0.0,
      values[2] ?? 0.0,
      values[3] ?? 0.0,
      values[4] ?? 0.0,
      values[5] ?? 0.0,
      values[6] ?? 0.0,
      values[7] ?? 0.0,
      values[8] ?? 0.0,
      values[9] ?? 0.0,
      values[10] ?? 0.0,
      values[11] ?? 0.0,
      values[12] ?? 0.0,
      values[13] ?? 0.0,
      values[14] ?? 0.0,
      values[15] ?? 0.0,
    );
  }

  toArray(): Float64Array {
    return new Float64Array([
      this.m00,
      this.m01,
      this.m02,
      this.m03,
      this.m10,
      this.m11,
      this.m12,
      this.m13,
      this.m20,
      this.m21,
      this.m22,
      this.m23,
      this.m30,
      this.m31,
      this.m32,
      this.m33,
    ]);
  }

  at(row: number, col: number): number {
    if (
      !Number.isInteger(row) ||
      !Number.isInteger(col) ||
      row < 0 ||
      row > 3 ||
      col < 0 ||
      col > 3
    ) {
      throw new RangeError(`Matrix index out of bounds: (${row}, ${col})`);
    }
    switch (row * 4 + col) {
      case 0:
        return this.m00;
      case 1:
        return this.m01;
      case 2:
        return this.m02;
      case 3:
        return this.m03;
      case 4:
        return this.m10;
      case 5:
        return this.m11;
      case 6:
        return this.m12;
      case 7:
        return this.m13;
      case 8:
        return this.m20;
      case 9:
        return this.m21;
      case 10:
        return this.m22;
      case 11:
        return this.m23;
      case 12:
        return this.m30;
      case 13:
        return this.m31;
      case 14:
        return this.m32;
      default:
        return this.m33;
    }
  }

  mul(other: Matrix): Matrix {
    return new Matrix(
      this.m00 * other.m00 + this.m01 * other.m10 + this.m02 * other.m20 + this.m03 * other.m30,
      this.m00 * other.m01 + this.m01 * other.m11 + this.m02 * other.m21 + this.m03 * other.m31,
      this.m00 * other.m02 + this.m01 * other.m12 + this.m02 * other.m22 + this.m03 * other.m32,
      this.m00 * other.m03 + this.m01 * other.m13 + this.m02 * other.m23 + this.m03 * other.m33,

      this.m10 * other.m00 + this.m11 * other.m10 + this.m12 * other.m20 + this.m13 * other.m30,
      this.m10 * other.m01 + this.m11 * other.m11 + this.m12 * other.m21 + this.m13 * other.m31,
      this.m10 * other.m02 + this.m11 * other.m12 + this.m12 * other.m22 + this.m13 * other.m32,
      this.m10 * other.m03 + this.m11 * other.m13 + this.m12 * other.m23 + this.m13 * other.m33,

      this.m20 * other.m00 + this.m21 * other.m10 + this.m22 * other.m20 + this.m23 * other.m30,
      this.m20 * other.m01 + this.m21 * other.m11 + this.m22 * other.m21 + this.m23 * other.m31,
      this.m20 * other.m02 + this.m21 * other.m12 + this.m22 * other.m22 + this.m23 * other.m32,
      this.m20 * other.m03 + this.m21 * other.m13 + this.m22 * other.m23 + this.m23 * other.m33,

      this.m30 * other.m00 + this.m31 * other.m10 + this.m32 * other.m20 + this.m33 * other.m30,
      this.m30 * other.m01 + this.m31 * other.m11 + this.m32 * other.m21 + this.m33 * other.m31,
      this.m30 * other.m02 + this.m31 * other.m12 + this.m32 * other.m22 + this.m33 * other.m32,
      this.m30 * other.m03 + this.m31 * other.m13 + this.m32 * other.m23 + this.m33 * other.m33,
    );
  }

  mulPoint(point: Point): Point {
    return new Point(
      this.m00 * point.x + this.m01 * point.y + this.m02 * point.z + this.m03,
      this.m10 * point.x + this.m11 * point.y + this.m12 * point.z + this.m13,
      this.m20 * point.x + this.m21 * point.y + this.m22 * point.z + this.m23,
    );
  }

  mulVector(vector: Vector): Vector {
    return new Vector(
      this.m00 * vector.x + this.m01 * vector.y + this.m02 * vector.z,
      this.m10 * vector.x + this.m11 * vector.y + this.m12 * vector.z,
      this.m20 * vector.x + this.m21 * vector.y + this.m22 * vector.z,
    );
  }

  transpose(): Matrix {
    return new Matrix(
      this.m00,
      this.m10,
      this.m20,
      this.m30,
      this.m01,
      this.m11,
      this.m21,
      this.m31,
      this.m02,
      this.m12,
      this.m22,
      this.m32,
      this.m03,
      this.m13,
      this.m23,
      this.m33,
    );
  }

  determinant(): number {
    const s0 = this.m00 * this.m11 - this.m10 * this.m01;
    const s1 = this.m00 * this.m12 - this.m10 * this.m02;
    const s2 = this.m00 * this.m13 - this.m10 * this.m03;
    const s3 = this.m01 * this.m12 - this.m11 * this.m02;
    const s4 = this.m01 * this.m13 - this.m11 * this.m03;
    const s5 = this.m02 * this.m13 - this.m12 * this.m03;

    const c5 = this.m22 * this.m33 - this.m32 * this.m23;
    const c4 = this.m21 * this.m33 - this.m31 * this.m23;
    const c3 = this.m21 * this.m32 - this.m31 * this.m22;
    const c2 = this.m20 * this.m33 - this.m30 * this.m23;
    const c1 = this.m20 * this.m32 - this.m30 * this.m22;
    const c0 = this.m20 * this.m31 - this.m30 * this.m21;

    return s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0;
  }

  isInvertible(): boolean {
    return this.tryInverse() !== null;
  }

  tryInverse(): Matrix | null {
    const s0 = this.m00 * this.m11 - this.m10 * this.m01;
    const s1 = this.m00 * this.m12 - this.m10 * this.m02;
    const s2 = this.m00 * this.m13 - this.m10 * this.m03;
    const s3 = this.m01 * this.m12 - this.m11 * this.m02;
    const s4 = this.m01 * this.m13 - this.m11 * this.m03;
    const s5 = this.m02 * this.m13 - this.m12 * this.m03;

    const c5 = this.m22 * this.m33 - this.m32 * this.m23;
    const c4 = this.m21 * this.m33 - this.m31 * this.m23;
    const c3 = this.m21 * this.m32 - this.m31 * this.m22;
    const c2 = this.m20 * this.m33 - this.m30 * this.m23;
    const c1 = this.m20 * this.m32 - this.m30 * this.m22;
    const c0 = this.m20 * this.m31 - this.m30 * this.m21;

    const det = s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0;
    const invDet = 1.0 / det;
    if (!Number.isFinite(det) || !Number.isFinite(invDet)) {
      return null;
    }

    const r00 = (this.m11 * c5 - this.m12 * c4 + this.m13 * c3) * invDet;
    const r01 = (-this.m01 * c5 + this.m02 * c4 - this.m03 * c3) * invDet;
    const r02 = (this.m31 * s5 - this.m32 * s4 + this.m33 * s3) * invDet;
    const r03 = (-this.m21 * s5 + this.m22 * s4 - this.m23 * s3) * invDet;

    const r10 = (-this.m10 * c5 + this.m12 * c2 - this.m13 * c1) * invDet;
    const r11 = (this.m00 * c5 - this.m02 * c2 + this.m03 * c1) * invDet;
    const r12 = (-this.m30 * s5 + this.m32 * s2 - this.m33 * s1) * invDet;
    const r13 = (this.m20 * s5 - this.m22 * s2 + this.m23 * s1) * invDet;

    const r20 = (this.m10 * c4 - this.m11 * c2 + this.m13 * c0) * invDet;
    const r21 = (-this.m00 * c4 + this.m01 * c2 - this.m03 * c0) * invDet;
    const r22 = (this.m30 * s4 - this.m31 * s2 + this.m33 * s0) * invDet;
    const r23 = (-this.m20 * s4 + this.m21 * s2 - this.m23 * s0) * invDet;

    const r30 = (-this.m10 * c3 + this.m11 * c1 - this.m12 * c0) * invDet;
    const r31 = (this.m00 * c3 - this.m01 * c1 + this.m02 * c0) * invDet;
    const r32 = (-this.m30 * s3 + this.m31 * s1 - this.m32 * s0) * invDet;
    const r33 = (this.m20 * s3 - this.m21 * s1 + this.m22 * s0) * invDet;

    if (
      !Number.isFinite(r00) ||
      !Number.isFinite(r01) ||
      !Number.isFinite(r02) ||
      !Number.isFinite(r03) ||
      !Number.isFinite(r10) ||
      !Number.isFinite(r11) ||
      !Number.isFinite(r12) ||
      !Number.isFinite(r13) ||
      !Number.isFinite(r20) ||
      !Number.isFinite(r21) ||
      !Number.isFinite(r22) ||
      !Number.isFinite(r23) ||
      !Number.isFinite(r30) ||
      !Number.isFinite(r31) ||
      !Number.isFinite(r32) ||
      !Number.isFinite(r33)
    ) {
      return null;
    }

    return new Matrix(
      r00,
      r01,
      r02,
      r03,
      r10,
      r11,
      r12,
      r13,
      r20,
      r21,
      r22,
      r23,
      r30,
      r31,
      r32,
      r33,
    );
  }

  inverse(): Matrix {
    const inv = this.tryInverse();
    if (inv === null) {
      throw new Error("Matrix is not invertible");
    }
    return inv;
  }

  equals(other: Matrix): boolean {
    return (
      this === other ||
      (this.m00 === other.m00 &&
        this.m01 === other.m01 &&
        this.m02 === other.m02 &&
        this.m03 === other.m03 &&
        this.m10 === other.m10 &&
        this.m11 === other.m11 &&
        this.m12 === other.m12 &&
        this.m13 === other.m13 &&
        this.m20 === other.m20 &&
        this.m21 === other.m21 &&
        this.m22 === other.m22 &&
        this.m23 === other.m23 &&
        this.m30 === other.m30 &&
        this.m31 === other.m31 &&
        this.m32 === other.m32 &&
        this.m33 === other.m33)
    );
  }

  coarseEquals(other: Matrix, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (coarseEquals(this.m00, other.m00, epsilon) &&
        coarseEquals(this.m01, other.m01, epsilon) &&
        coarseEquals(this.m02, other.m02, epsilon) &&
        coarseEquals(this.m03, other.m03, epsilon) &&
        coarseEquals(this.m10, other.m10, epsilon) &&
        coarseEquals(this.m11, other.m11, epsilon) &&
        coarseEquals(this.m12, other.m12, epsilon) &&
        coarseEquals(this.m13, other.m13, epsilon) &&
        coarseEquals(this.m20, other.m20, epsilon) &&
        coarseEquals(this.m21, other.m21, epsilon) &&
        coarseEquals(this.m22, other.m22, epsilon) &&
        coarseEquals(this.m23, other.m23, epsilon) &&
        coarseEquals(this.m30, other.m30, epsilon) &&
        coarseEquals(this.m31, other.m31, epsilon) &&
        coarseEquals(this.m32, other.m32, epsilon) &&
        coarseEquals(this.m33, other.m33, epsilon))
    );
  }

  toString(): string {
    return (
      `Matrix(\n` +
      `  [${this.m00}, ${this.m01}, ${this.m02}, ${this.m03}]\n` +
      `  [${this.m10}, ${this.m11}, ${this.m12}, ${this.m13}]\n` +
      `  [${this.m20}, ${this.m21}, ${this.m22}, ${this.m23}]\n` +
      `  [${this.m30}, ${this.m31}, ${this.m32}, ${this.m33}]\n` +
      `)`
    );
  }
}

export type Transformation = Matrix;
