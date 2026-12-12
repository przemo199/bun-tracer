import { EPSILON } from "../../math.ts";
import { Matrix, type Color, type Point, type Transformation } from "../../primitives/index.ts";
import type { Shape } from "../../shapes/Shape.ts";
import type { ColorProvider } from "../ColorProvider.ts";
import { ColorProviderBase } from "../ColorProviderBase.ts";

export class RingPattern extends ColorProviderBase {
  readonly kind = "ring" as const;
  readonly colorA: Color;
  readonly colorB: Color;

  constructor(colorA: Color, colorB: Color, transformation: Transformation = Matrix.IDENTITY) {
    super(transformation);
    this.colorA = colorA;
    this.colorB = colorB;
  }

  colorAt(point: Point): Color {
    const radius = Math.sqrt(point.x * point.x + point.z * point.z);
    return Math.floor(radius) % 2 === 0 ? this.colorA : this.colorB;
  }

  colorAtShape(shape: Shape, worldPoint: Point): Color {
    return this.colorAt(this.toPatternSpace(shape, worldPoint));
  }

  equals(other: ColorProvider): boolean {
    return (
      this === other ||
      (other.kind === "ring" &&
        this.transformation.equals(other.transformation) &&
        this.colorA.equals(other.colorA) &&
        this.colorB.equals(other.colorB))
    );
  }

  coarseEquals(other: ColorProvider, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "ring" &&
        this.transformation.coarseEquals(other.transformation, epsilon) &&
        this.colorA.coarseEquals(other.colorA, epsilon) &&
        this.colorB.coarseEquals(other.colorB, epsilon))
    );
  }

  override toString(): string {
    return `RingPattern(colorA=${this.colorA.toString()}, colorB=${this.colorB.toString()})`;
  }
}
