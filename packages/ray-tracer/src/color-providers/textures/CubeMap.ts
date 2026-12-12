import { EPSILON } from "../../math.ts";
import { Matrix, type Color, type Point, type Transformation } from "../../primitives/index.ts";
import type { Shape } from "../../shapes/Shape.ts";
import type { ColorProvider } from "../ColorProvider.ts";
import { ColorProviderBase } from "../ColorProviderBase.ts";
import { cubeFaceCoordinates, cubeFaceOf, type CubeFace } from "../mappings/CubeFace.ts";
import {
  colorAtUvPattern,
  uvPatternsCoarseEqual,
  uvPatternsEqual,
  type UvPattern,
} from "./UvPattern.ts";

export interface CubeMapFaces {
  readonly left: UvPattern;
  readonly front: UvPattern;
  readonly right: UvPattern;
  readonly back: UvPattern;
  readonly up: UvPattern;
  readonly down: UvPattern;
}

export class CubeMap extends ColorProviderBase {
  readonly kind = "cube_map" as const;
  readonly left: UvPattern;
  readonly front: UvPattern;
  readonly right: UvPattern;
  readonly back: UvPattern;
  readonly up: UvPattern;
  readonly down: UvPattern;

  constructor(faces: CubeMapFaces, transformation: Transformation = Matrix.IDENTITY) {
    super(transformation);
    this.left = faces.left;
    this.front = faces.front;
    this.right = faces.right;
    this.back = faces.back;
    this.up = faces.up;
    this.down = faces.down;
  }

  facePattern(face: CubeFace): UvPattern {
    switch (face) {
      case "left":
        return this.left;
      case "front":
        return this.front;
      case "right":
        return this.right;
      case "back":
        return this.back;
      case "up":
        return this.up;
      case "down":
        return this.down;
    }
  }

  colorAtShape(shape: Shape, worldPoint: Point): Color {
    const point = this.toPatternSpace(shape, worldPoint);
    const face = cubeFaceOf(point);
    const uv = cubeFaceCoordinates(face, point);
    return colorAtUvPattern(this.facePattern(face), uv);
  }

  equals(other: ColorProvider): boolean {
    return (
      this === other ||
      (other.kind === "cube_map" &&
        this.transformation.equals(other.transformation) &&
        uvPatternsEqual(this.left, other.left) &&
        uvPatternsEqual(this.front, other.front) &&
        uvPatternsEqual(this.right, other.right) &&
        uvPatternsEqual(this.back, other.back) &&
        uvPatternsEqual(this.up, other.up) &&
        uvPatternsEqual(this.down, other.down))
    );
  }

  coarseEquals(other: ColorProvider, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "cube_map" &&
        this.transformation.coarseEquals(other.transformation, epsilon) &&
        uvPatternsCoarseEqual(this.left, other.left, epsilon) &&
        uvPatternsCoarseEqual(this.front, other.front, epsilon) &&
        uvPatternsCoarseEqual(this.right, other.right, epsilon) &&
        uvPatternsCoarseEqual(this.back, other.back, epsilon) &&
        uvPatternsCoarseEqual(this.up, other.up, epsilon) &&
        uvPatternsCoarseEqual(this.down, other.down, epsilon))
    );
  }

  override toString(): string {
    return "CubeMap";
  }
}
