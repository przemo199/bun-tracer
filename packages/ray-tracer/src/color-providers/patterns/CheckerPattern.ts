import { EPSILON } from "../../math.ts";
import { Matrix, type Color, type Point, type Transformation } from "../../primitives/index.ts";
import type { Shape } from "../../shapes/Shape.ts";
import type { ColorProvider } from "../ColorProvider.ts";
import { ColorProviderBase } from "../ColorProviderBase.ts";

export class CheckerPattern extends ColorProviderBase {
  readonly kind = "checker" as const;
  readonly colorA: Color;
  readonly colorB: Color;

  constructor(colorA: Color, colorB: Color, transformation: Transformation = Matrix.IDENTITY) {
    super(transformation);
    this.colorA = colorA;
    this.colorB = colorB;
  }

  colorAt(point: Point): Color {
    const sum = Math.floor(point.x) + Math.floor(point.y) + Math.floor(point.z);
    return sum % 2 === 0 ? this.colorA : this.colorB;
  }

  colorAtShape(shape: Shape, worldPoint: Point): Color {
    return this.colorAt(this.toPatternSpace(shape, worldPoint));
  }

  equals(other: ColorProvider): boolean {
    return (
      this === other ||
      (other.kind === "checker" &&
        this.transformation.equals(other.transformation) &&
        this.colorA.equals(other.colorA) &&
        this.colorB.equals(other.colorB))
    );
  }

  coarseEquals(other: ColorProvider, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "checker" &&
        this.transformation.coarseEquals(other.transformation, epsilon) &&
        this.colorA.coarseEquals(other.colorA, epsilon) &&
        this.colorB.coarseEquals(other.colorB, epsilon))
    );
  }

  override toString(): string {
    return `CheckerPattern(colorA=${this.colorA.toString()}, colorB=${this.colorB.toString()})`;
  }
}
