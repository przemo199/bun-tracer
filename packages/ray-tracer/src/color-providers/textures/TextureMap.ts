import { EPSILON } from "../../math.ts";
import { Matrix, type Color, type Point, type Transformation } from "../../primitives/index.ts";
import type { Shape } from "../../shapes/Shape.ts";
import type { ColorProvider } from "../ColorProvider.ts";
import { ColorProviderBase } from "../ColorProviderBase.ts";
import { mapPoint, mappingsEqual, type Mapping } from "../mappings/Mapping.ts";
import {
  colorAtUvPattern,
  uvPatternsCoarseEqual,
  uvPatternsEqual,
  type UvPattern,
} from "./UvPattern.ts";

export class TextureMap extends ColorProviderBase {
  readonly kind = "texture_map" as const;
  readonly uvPattern: UvPattern;
  readonly mapping: Mapping;

  constructor(
    uvPattern: UvPattern,
    mapping: Mapping,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    super(transformation);
    this.uvPattern = uvPattern;
    this.mapping = mapping;
  }

  colorAtShape(shape: Shape, worldPoint: Point): Color {
    const point = this.toPatternSpace(shape, worldPoint);
    return colorAtUvPattern(this.uvPattern, mapPoint(this.mapping, point));
  }

  equals(other: ColorProvider): boolean {
    return (
      this === other ||
      (other.kind === "texture_map" &&
        this.transformation.equals(other.transformation) &&
        mappingsEqual(this.mapping, other.mapping) &&
        uvPatternsEqual(this.uvPattern, other.uvPattern))
    );
  }

  coarseEquals(other: ColorProvider, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "texture_map" &&
        this.transformation.coarseEquals(other.transformation, epsilon) &&
        mappingsEqual(this.mapping, other.mapping) &&
        uvPatternsCoarseEqual(this.uvPattern, other.uvPattern, epsilon))
    );
  }

  override toString(): string {
    return `TextureMap(mapping=${this.mapping.toString()}, uvPattern=${this.uvPattern.toString()})`;
  }
}
