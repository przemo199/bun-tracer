import { EPSILON } from "../../math.ts";
import { Color, Matrix, type Point, type Transformation } from "../../primitives/index.ts";
import type { Shape } from "../../shapes/Shape.ts";
import type { ColorProvider } from "../ColorProvider.ts";
import { ColorProviderBase } from "../ColorProviderBase.ts";

export class GradientPattern extends ColorProviderBase {
  readonly kind = "gradient" as const;
  readonly colorA: Color;
  readonly colorB: Color;
  private readonly deltaRed: number;
  private readonly deltaGreen: number;
  private readonly deltaBlue: number;

  constructor(colorA: Color, colorB: Color, transformation: Transformation = Matrix.IDENTITY) {
    super(transformation);
    this.colorA = colorA;
    this.colorB = colorB;
    this.deltaRed = colorB.red - colorA.red;
    this.deltaGreen = colorB.green - colorA.green;
    this.deltaBlue = colorB.blue - colorA.blue;
  }

  colorAt(point: Point): Color {
    const fraction = point.x - Math.floor(point.x);
    return new Color(
      this.colorA.red + this.deltaRed * fraction,
      this.colorA.green + this.deltaGreen * fraction,
      this.colorA.blue + this.deltaBlue * fraction,
    );
  }

  colorAtShape(shape: Shape, worldPoint: Point): Color {
    return this.colorAt(this.toPatternSpace(shape, worldPoint));
  }

  equals(other: ColorProvider): boolean {
    return (
      this === other ||
      (other.kind === "gradient" &&
        this.transformation.equals(other.transformation) &&
        this.colorA.equals(other.colorA) &&
        this.colorB.equals(other.colorB))
    );
  }

  coarseEquals(other: ColorProvider, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "gradient" &&
        this.transformation.coarseEquals(other.transformation, epsilon) &&
        this.colorA.coarseEquals(other.colorA, epsilon) &&
        this.colorB.coarseEquals(other.colorB, epsilon))
    );
  }

  override toString(): string {
    return `GradientPattern(colorA=${this.colorA.toString()}, colorB=${this.colorB.toString()})`;
  }
}
