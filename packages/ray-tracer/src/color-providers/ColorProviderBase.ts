import { Matrix, type Point, type Transformation } from "../primitives/index.ts";
import type { Shape } from "../shapes/Shape.ts";

export class ColorProviderBase {
  readonly transformation: Transformation;
  readonly transformationInverse: Transformation;

  constructor(transformation: Transformation = Matrix.IDENTITY) {
    this.transformation = transformation;
    this.transformationInverse = transformation.inverse();
  }

  protected toPatternSpace(shape: Shape, worldPoint: Point): Point {
    return this.transformationInverse.mulPoint(shape.worldToObject(worldPoint));
  }
}
