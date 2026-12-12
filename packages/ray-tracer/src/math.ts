export const EPSILON = 0.00000008;

export const MIN = -Number.MAX_VALUE;

export const MAX = Number.MAX_VALUE;

export function coarseEquals(a: number, b: number, epsilon: number = EPSILON): boolean {
  return a === b || Math.abs(a - b) < epsilon;
}

export function squared(value: number): number {
  return value * value;
}

export function clamp(value: number, min: number, max: number): number {
  if (!(value >= min)) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

/** Euclidean modulo always returning a value in `[0, divisor)` for positive divisors. */
export function euclideanMod(value: number, divisor: number): number {
  const remainder = value % divisor;
  if (remainder < 0.0) {
    const wrapped = remainder + divisor;
    return wrapped >= divisor ? 0.0 : wrapped;
  }
  return remainder === 0.0 ? 0.0 : remainder;
}

export class QuadraticSolutions {
  readonly min: number;
  readonly max: number;

  constructor(min: number, max: number) {
    this.min = min;
    this.max = max;
  }
}

export function solveQuadratic(a: number, b: number, c: number): QuadraticSolutions | null {
  if (a === 0.0) {
    if (b === 0.0) {
      return null;
    }
    const root = -c / b;
    return new QuadraticSolutions(root, root);
  }
  const discriminant = b * b - 4.0 * a * c;
  if (!(discriminant >= 0.0)) {
    return null;
  }
  const doubleA = 2.0 * a;
  const discriminantRoot = Math.sqrt(discriminant);
  const solution1 = (-b - discriminantRoot) / doubleA;
  const solution2 = (-b + discriminantRoot) / doubleA;
  return solution1 < solution2
    ? new QuadraticSolutions(solution1, solution2)
    : new QuadraticSolutions(solution2, solution1);
}

export class AxisDistances {
  readonly min: number;
  readonly max: number;

  constructor(min: number, max: number) {
    this.min = min;
    this.max = max;
  }
}

export function checkAxis(
  origin: number,
  direction: number,
  min: number,
  max: number,
): AxisDistances {
  if (!(min <= max)) {
    return new AxisDistances(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);
  }
  if (Math.abs(direction) < EPSILON) {
    if (origin < min || origin > max) {
      return new AxisDistances(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY);
    }
    return new AxisDistances(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY);
  }

  const tMin = (min - origin) / direction;
  const tMax = (max - origin) / direction;
  return tMin > tMax ? new AxisDistances(tMax, tMin) : new AxisDistances(tMin, tMax);
}
