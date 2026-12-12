import { EPSILON } from "../../math.ts";
import { Matrix, type Color, type Point, type Transformation } from "../../primitives/index.ts";
import type { Shape } from "../../shapes/Shape.ts";
import {
  colorAtPattern,
  colorProvidersCoarseEqual,
  colorProvidersEqual,
  type ColorProvider,
  type Pattern,
} from "../ColorProvider.ts";
import { ColorProviderBase } from "../ColorProviderBase.ts";

/**
 * Nested pattern: alternates between `patternA` and `patternB` along x,
 * evaluating each sub-pattern in its own pattern space.
 */
export class ComplexPattern extends ColorProviderBase {
  readonly kind = "complex" as const;
  readonly patternA: Pattern;
  readonly patternB: Pattern;

  constructor(
    patternA: Pattern,
    patternB: Pattern,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(transformation);
    this.patternA = patternA;
    this.patternB = patternB;
  }

  colorAt(point: Point): Color {
    const chosen = Math.floor(point.x) % 2 === 0 ? this.patternA : this.patternB;
    return colorAtPattern(chosen, chosen.transformationInverse.mulPoint(point));
  }

  colorAtShape(shape: Shape, worldPoint: Point): Color {
    return this.colorAt(this.toPatternSpace(shape, worldPoint));
  }

  equals(other: ColorProvider): boolean {
    return (
      this === other ||
      (other.kind === "complex" &&
        this.transformation.equals(other.transformation) &&
        colorProvidersEqual(this.patternA, other.patternA) &&
        colorProvidersEqual(this.patternB, other.patternB))
    );
  }

  coarseEquals(other: ColorProvider, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "complex" &&
        this.transformation.coarseEquals(other.transformation, epsilon) &&
        colorProvidersCoarseEqual(this.patternA, other.patternA, epsilon) &&
        colorProvidersCoarseEqual(this.patternB, other.patternB, epsilon))
    );
  }

  override toString(): string {
    return `ComplexPattern(patternA=${this.patternA.toString()}, patternB=${this.patternB.toString()})`;
  }
}
