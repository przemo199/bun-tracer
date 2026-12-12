import { describe, expect, test } from "bun:test";
import {
  Color,
  Coordinates,
  EPSILON,
  Light,
  Matrix,
  Point,
  Vector,
  chain,
  checkAxis,
  clamp,
  coarseEquals,
  euclideanMod,
  rotationX,
  rotationY,
  rotationZ,
  scaling,
  shearing,
  solveQuadratic,
  translation,
  viewTransform,
} from "../src/index.ts";

describe("Point & Vector", () => {
  test("adding vector to point produces a point", () => {
    const p = new Point(3, -2, 5);
    const v = new Vector(-2, 3, 1);
    expect(p.addVector(v).equals(new Point(1, 1, 6))).toBe(true);
  });

  test("subtracting two points produces a vector", () => {
    const p1 = new Point(3, 2, 1);
    const p2 = new Point(5, 6, 7);
    expect(p1.subPoint(p2).equals(new Vector(-2, -4, -6))).toBe(true);
  });

  test("subtracting vector from point produces a point", () => {
    const p = new Point(3, 2, 1);
    const v = new Vector(5, 6, 7);
    expect(p.subVector(v).equals(new Point(-2, -4, -6))).toBe(true);
  });

  test("vector arithmetic, magnitude, normalization, dot, cross, and reflection", () => {
    const v1 = new Vector(1, 2, 3);
    const v2 = new Vector(2, 3, 4);

    expect(v1.add(v2).equals(new Vector(3, 5, 7))).toBe(true);
    expect(v1.sub(v2).equals(new Vector(-1, -1, -1))).toBe(true);
    expect(v1.negate().equals(new Vector(-1, -2, -3))).toBe(true);
    expect(v1.scale(3.5).equals(new Vector(3.5, 7, 10.5))).toBe(true);
    expect(new Vector(1, -2, 3).div(2).equals(new Vector(0.5, -1, 1.5))).toBe(true);

    expect(coarseEquals(new Vector(1, 2, 3).magnitude(), Math.sqrt(14))).toBe(true);
    expect(new Vector(4, 0, 0).normalized().equals(new Vector(1, 0, 0))).toBe(true);
    const norm = new Vector(1, 2, 3).normalized();
    expect(coarseEquals(norm.magnitude(), 1.0)).toBe(true);
    expect(Vector.ZERO.normalized().equals(Vector.ZERO)).toBe(true);

    expect(v1.dot(v2)).toBe(20);
    expect(v1.cross(v2).equals(new Vector(-1, 2, -1))).toBe(true);
    expect(v2.cross(v1).equals(new Vector(1, -2, 1))).toBe(true);

    // Reflecting a vector approaching at 45 degrees
    const v = new Vector(1, -1, 0);
    const n = new Vector(0, 1, 0);
    expect(v.reflect(n).coarseEquals(new Vector(1, 1, 0))).toBe(true);

    // Reflecting off a slanted surface
    const slantedV = new Vector(0, -1, 0);
    const slantedN = new Vector(Math.SQRT1_2, Math.SQRT1_2, 0);
    expect(slantedV.reflect(slantedN).coarseEquals(new Vector(1, 0, 0))).toBe(true);
  });

  test("normalized handles extreme magnitudes without overflow or underflow", () => {
    const huge = new Vector(1e200, 0, 0).normalized();
    expect(huge.equals(new Vector(1, 0, 0))).toBe(true);

    const hugeDiag = new Vector(3e200, 4e200, 0).normalized();
    expect(hugeDiag.coarseEquals(new Vector(0.6, 0.8, 0), 1e-12)).toBe(true);

    const tiny = new Vector(0, 3e-200, 4e-200).normalized();
    expect(tiny.coarseEquals(new Vector(0, 0.6, 0.8), 1e-12)).toBe(true);
  });
});

describe("Math helpers", () => {
  test("clamp maps NaN to min and clamps finite bounds", () => {
    expect(clamp(Number.NaN, 0, 1)).toBe(0);
    expect(clamp(-2, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });

  test("euclideanMod normalizes -0 and tiny negative values strictly into [0, modulus)", () => {
    expect(Object.is(euclideanMod(-0, 1), 0)).toBe(true);
    expect(Object.is(euclideanMod(-1e-17, 1), 0)).toBe(true);
    expect(euclideanMod(-0.25, 1)).toBe(0.75);
    expect(euclideanMod(2.25, 1)).toBe(0.25);
  });

  test("solveQuadratic guards a === 0 and solves standard quadratics", () => {
    expect(solveQuadratic(0, 0, -4)).toBeNull();
    const linear = solveQuadratic(0, 2, -4);
    expect(linear?.min).toBe(2);
    expect(linear?.max).toBe(2);
    const roots = solveQuadratic(1, -5, 6);
    expect(roots?.min).toBe(2);
    expect(roots?.max).toBe(3);
    expect(solveQuadratic(1, 0, 1)).toBeNull();
  });

  test("checkAxis handles parallel rays inside, on boundary, and outside slab", () => {
    const inside = checkAxis(0, 0, -1, 1);
    expect(inside.min).toBe(Number.NEGATIVE_INFINITY);
    expect(inside.max).toBe(Number.POSITIVE_INFINITY);

    const lowEdge = checkAxis(-1, 0, -1, 1);
    expect(lowEdge.min).toBe(Number.NEGATIVE_INFINITY);
    expect(lowEdge.max).toBe(Number.POSITIVE_INFINITY);

    const highEdge = checkAxis(1, 0, -1, 1);
    expect(highEdge.min).toBe(Number.NEGATIVE_INFINITY);
    expect(highEdge.max).toBe(Number.POSITIVE_INFINITY);

    const above = checkAxis(2, 0, -1, 1);
    expect(above.min).toBe(Number.POSITIVE_INFINITY);
    expect(above.max).toBe(Number.NEGATIVE_INFINITY);

    const below = checkAxis(-2, 0, -1, 1);
    expect(below.min).toBe(Number.POSITIVE_INFINITY);
    expect(below.max).toBe(Number.NEGATIVE_INFINITY);

    // Empty slab (min > max) returns miss even for non-parallel rays
    const emptyNonParallel = checkAxis(0, 1, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);
    expect(emptyNonParallel.min).toBe(Number.POSITIVE_INFINITY);
    expect(emptyNonParallel.max).toBe(Number.NEGATIVE_INFINITY);
    const emptyFinite = checkAxis(0, 1, 2, 1);
    expect(emptyFinite.min).toBe(Number.POSITIVE_INFINITY);
    expect(emptyFinite.max).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe("Color, Light & Coordinates", () => {
  test("color arithmetic and clamping", () => {
    const c1 = new Color(0.9, 0.6, 0.75);
    const c2 = new Color(0.7, 0.1, 0.25);
    expect(c1.add(c2).coarseEquals(new Color(1.6, 0.7, 1.0))).toBe(true);
    expect(c1.sub(c2).coarseEquals(new Color(0.2, 0.5, 0.5))).toBe(true);
    expect(new Color(0.2, 0.3, 0.4).scale(2).coarseEquals(new Color(0.4, 0.6, 0.8))).toBe(true);
    expect(
      new Color(1, 0.2, 0.4)
        .hadamard(new Color(0.9, 1, 0.1))
        .coarseEquals(new Color(0.9, 0.2, 0.04)),
    ).toBe(true);
    expect(new Color(-0.5, 0.5, 1.5).clamped().equals(new Color(0, 0.5, 1))).toBe(true);
  });

  test("light and coordinates equality", () => {
    const light = new Light(new Point(0, 0, 0), Color.WHITE);
    expect(light.equals(new Light(Point.ORIGIN, Color.WHITE))).toBe(true);
    const uv = new Coordinates(0.25, 0.75);
    expect(uv.coarseEquals(new Coordinates(0.25 + EPSILON / 2, 0.75))).toBe(true);
  });
});

describe("Matrix", () => {
  test("4x4 multiplication, transpose, determinant, and inverse", () => {
    const a = new Matrix(1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2);
    const b = new Matrix(-2, 1, 2, 3, 3, 2, 1, -1, 4, 3, 6, 5, 1, 2, 7, 8);
    const expected = new Matrix(20, 22, 50, 48, 44, 54, 114, 108, 40, 58, 110, 102, 16, 26, 46, 42);
    expect(a.mul(b).equals(expected)).toBe(true);

    expect(a.mul(Matrix.IDENTITY).equals(a)).toBe(true);
    expect(Matrix.IDENTITY.transpose().equals(Matrix.IDENTITY)).toBe(true);

    const m = new Matrix(-2, -8, 3, 5, -3, 1, 7, 3, 1, 2, -9, 6, -6, 7, 7, -9);
    expect(m.determinant()).toBe(-4071);

    const inv = new Matrix(-5, 2, 6, -8, 1, -5, 1, 8, 7, 7, -6, -7, 1, -3, 7, 4);
    const invResult = inv.inverse();
    expect(inv.determinant()).toBe(532);
    expect(inv.mul(invResult).coarseEquals(Matrix.IDENTITY)).toBe(true);
    expect(invResult.mul(inv).coarseEquals(Matrix.IDENTITY)).toBe(true);

    const singular = new Matrix(-4, 2, -2, -3, 9, 6, 2, 6, 0, -5, 1, -5, 0, 0, 0, 0);
    expect(singular.isInvertible()).toBe(false);
    expect(singular.tryInverse()).toBeNull();
    expect(() => singular.inverse()).toThrow();
  });

  test("A * B * inv(B) recovers A", () => {
    const a = new Matrix(3, -9, 7, 3, 3, -8, 2, -9, -4, 4, 4, 1, -6, 5, -1, 1);
    const b = new Matrix(8, 2, 2, 2, 3, -1, 7, 0, 7, 0, 5, 4, 6, -2, 0, 5);
    const c = a.mul(b);
    expect(c.mul(b.inverse()).coarseEquals(a, 1e-6)).toBe(true);
  });

  test("Matrix indexing validates integer bounds and rejects subnormal or overflowing inverses", () => {
    expect(() => Matrix.IDENTITY.at(4, 0)).toThrow(RangeError);
    expect(() => Matrix.IDENTITY.at(0, -1)).toThrow(RangeError);
    expect(() => Matrix.IDENTITY.at(1.5, 0)).toThrow(RangeError);
    expect(() => Matrix.IDENTITY.at(0, 4)).toThrow(RangeError);

    const subnormal = scaling(1e-105, 1e-105, 1e-105);
    expect(subnormal.isInvertible()).toBe(false);
    expect(subnormal.tryInverse()).toBeNull();
    expect(() => subnormal.inverse()).toThrow();

    // Finite determinant & 1/det whose inverse entries overflow to ±Infinity
    const overflowInv = translation(1e200, 0, 0).mul(scaling(1e-150, 1, 1));
    expect(overflowInv.isInvertible()).toBe(false);
    expect(overflowInv.tryInverse()).toBeNull();
    expect(() => overflowInv.inverse()).toThrow();
  });
});

describe("Transformations", () => {
  test("translation, scaling, rotations, shearing, and chaining", () => {
    const t = translation(5, -3, 2);
    expect(t.mulPoint(new Point(-3, 4, 5)).equals(new Point(2, 1, 7))).toBe(true);
    expect(
      t
        .inverse()
        .mulPoint(new Point(-3, 4, 5))
        .equals(new Point(-8, 7, 3)),
    ).toBe(true);
    expect(t.mulVector(new Vector(-3, 4, 5)).equals(new Vector(-3, 4, 5))).toBe(true);

    const s = scaling(2, 3, 4);
    expect(s.mulPoint(new Point(-4, 6, 8)).equals(new Point(-8, 18, 32))).toBe(true);
    expect(s.mulVector(new Vector(-4, 6, 8)).equals(new Vector(-8, 18, 32))).toBe(true);

    const p = new Point(0, 1, 0);
    expect(
      rotationX(Math.PI / 4)
        .mulPoint(p)
        .coarseEquals(new Point(0, Math.SQRT1_2, Math.SQRT1_2)),
    ).toBe(true);
    expect(
      rotationY(Math.PI / 2)
        .mulPoint(new Point(0, 0, 1))
        .coarseEquals(new Point(1, 0, 0)),
    ).toBe(true);
    expect(
      rotationZ(Math.PI / 2)
        .mulPoint(p)
        .coarseEquals(new Point(-1, 0, 0)),
    ).toBe(true);

    expect(
      shearing(1, 0, 0, 0, 0, 0)
        .mulPoint(new Point(2, 3, 4))
        .equals(new Point(5, 3, 4)),
    ).toBe(true);

    const chained = chain(rotationX(Math.PI / 2), scaling(5, 5, 5), translation(10, 5, 7));
    expect(chained.mulPoint(new Point(1, 0, 1)).coarseEquals(new Point(15, 0, 7))).toBe(true);
  });

  test("viewTransform default orientation and arbitrary orientation", () => {
    expect(
      viewTransform(new Point(0, 0, 0), new Point(0, 0, -1), new Vector(0, 1, 0)).coarseEquals(
        Matrix.IDENTITY,
      ),
    ).toBe(true);

    expect(
      viewTransform(new Point(0, 0, 0), new Point(0, 0, 1), new Vector(0, 1, 0)).coarseEquals(
        scaling(-1, 1, -1),
      ),
    ).toBe(true);

    expect(
      viewTransform(new Point(0, 0, 8), new Point(0, 0, 0), new Vector(0, 1, 0)).coarseEquals(
        translation(0, 0, -8),
      ),
    ).toBe(true);

    const arbitrary = viewTransform(new Point(1, 3, 2), new Point(4, -2, 8), new Vector(1, 1, 0));
    const expected = new Matrix(
      -0.50709,
      0.50709,
      0.67612,
      -2.36643,
      0.76772,
      0.60609,
      0.12122,
      -2.82843,
      -0.35857,
      0.59761,
      -0.71714,
      0.0,
      0.0,
      0.0,
      0.0,
      1.0,
    );
    expect(arbitrary.coarseEquals(expected, 1e-4)).toBe(true);

    // Degenerate view transform is non-invertible
    expect(viewTransform(Point.ORIGIN, Point.ORIGIN, Vector.UP).isInvertible()).toBe(false);
  });
});
