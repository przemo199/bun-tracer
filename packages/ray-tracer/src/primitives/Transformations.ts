import { Matrix, type Transformation } from "./Matrix.ts";
import type { Point } from "./Point.ts";
import type { Vector } from "./Vector.ts";

export function translation(x: number, y: number, z: number): Transformation {
  return new Matrix(1.0, 0.0, 0.0, x, 0.0, 1.0, 0.0, y, 0.0, 0.0, 1.0, z, 0.0, 0.0, 0.0, 1.0);
}

export function scaling(x: number, y: number, z: number): Transformation {
  return new Matrix(x, 0.0, 0.0, 0.0, 0.0, y, 0.0, 0.0, 0.0, 0.0, z, 0.0, 0.0, 0.0, 0.0, 1.0);
}

export function rotationX(radians: number): Transformation {
  const cosR = Math.cos(radians);
  const sinR = Math.sin(radians);
  return new Matrix(
    1.0,
    0.0,
    0.0,
    0.0,
    0.0,
    cosR,
    -sinR,
    0.0,
    0.0,
    sinR,
    cosR,
    0.0,
    0.0,
    0.0,
    0.0,
    1.0,
  );
}

export function rotationY(radians: number): Transformation {
  const cosR = Math.cos(radians);
  const sinR = Math.sin(radians);
  return new Matrix(
    cosR,
    0.0,
    sinR,
    0.0,
    0.0,
    1.0,
    0.0,
    0.0,
    -sinR,
    0.0,
    cosR,
    0.0,
    0.0,
    0.0,
    0.0,
    1.0,
  );
}

export function rotationZ(radians: number): Transformation {
  const cosR = Math.cos(radians);
  const sinR = Math.sin(radians);
  return new Matrix(
    cosR,
    -sinR,
    0.0,
    0.0,
    sinR,
    cosR,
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
}

export function shearing(
  xy: number,
  xz: number,
  yx: number,
  yz: number,
  zx: number,
  zy: number,
): Transformation {
  return new Matrix(1.0, xy, xz, 0.0, yx, 1.0, yz, 0.0, zx, zy, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0);
}

/**
 * Constructs a camera view transform following Jamis Buck's _The Ray Tracer Challenge_ (Chapter 7).
 * Note: `left = forward × upNormalized` intentionally omits a secondary normalization to match
 * the book's reference formula and golden renders on pitched cameras.
 */
export function viewTransform(from: Point, to: Point, up: Vector): Transformation {
  const forward = to.subPoint(from).normalized();
  const upNormalized = up.normalized();
  const left = forward.cross(upNormalized);
  const trueUp = left.cross(forward);
  const orientation = new Matrix(
    left.x,
    left.y,
    left.z,
    0.0,
    trueUp.x,
    trueUp.y,
    trueUp.z,
    0.0,
    -forward.x,
    -forward.y,
    -forward.z,
    0.0,
    0.0,
    0.0,
    0.0,
    1.0,
  );
  return orientation.mul(translation(-from.x, -from.y, -from.z));
}

/** Composes transforms in application order: `chain(a, b)` applies `a` first, then `b` (`b.mul(a)`). */
export function chain(...transforms: readonly Transformation[]): Transformation {
  let result = Matrix.IDENTITY;
  for (let i = 0; i < transforms.length; i++) {
    const step = transforms[i];
    if (step !== undefined) {
      result = step.mul(result);
    }
  }
  return result;
}
