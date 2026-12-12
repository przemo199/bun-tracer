import { EPSILON } from "../math.ts";
import type { Color, Point } from "../primitives/index.ts";
import type { Shape } from "../shapes/Shape.ts";
import type { CheckerPattern } from "./patterns/CheckerPattern.ts";
import type { ComplexPattern } from "./patterns/ComplexPattern.ts";
import type { GradientPattern } from "./patterns/GradientPattern.ts";
import type { RingPattern } from "./patterns/RingPattern.ts";
import type { StripePattern } from "./patterns/StripePattern.ts";
import type { CubeMap } from "./textures/CubeMap.ts";
import type { TextureMap } from "./textures/TextureMap.ts";

export type Pattern =
  StripePattern | GradientPattern | RingPattern | CheckerPattern | ComplexPattern;

export type ColorProvider = Pattern | TextureMap | CubeMap;

export function colorAtPattern(pattern: Pattern, point: Point): Color {
  switch (pattern.kind) {
    case "stripe":
      return pattern.colorAt(point);
    case "gradient":
      return pattern.colorAt(point);
    case "ring":
      return pattern.colorAt(point);
    case "checker":
      return pattern.colorAt(point);
    case "complex":
      return pattern.colorAt(point);
  }
}

export function colorAtColorProvider(
  provider: ColorProvider,
  shape: Shape,
  worldPoint: Point,
): Color {
  switch (provider.kind) {
    case "stripe":
      return provider.colorAtShape(shape, worldPoint);
    case "gradient":
      return provider.colorAtShape(shape, worldPoint);
    case "ring":
      return provider.colorAtShape(shape, worldPoint);
    case "checker":
      return provider.colorAtShape(shape, worldPoint);
    case "complex":
      return provider.colorAtShape(shape, worldPoint);
    case "texture_map":
      return provider.colorAtShape(shape, worldPoint);
    case "cube_map":
      return provider.colorAtShape(shape, worldPoint);
  }
}

export function colorProvidersEqual(a: ColorProvider, b: ColorProvider): boolean {
  if (a === b) {
    return true;
  }
  switch (a.kind) {
    case "stripe":
      return a.equals(b);
    case "gradient":
      return a.equals(b);
    case "ring":
      return a.equals(b);
    case "checker":
      return a.equals(b);
    case "complex":
      return a.equals(b);
    case "texture_map":
      return a.equals(b);
    case "cube_map":
      return a.equals(b);
  }
}

export function colorProvidersCoarseEqual(
  a: ColorProvider,
  b: ColorProvider,
  epsilon: number = EPSILON,
): boolean {
  if (a === b) {
    return true;
  }
  switch (a.kind) {
    case "stripe":
      return a.coarseEquals(b, epsilon);
    case "gradient":
      return a.coarseEquals(b, epsilon);
    case "ring":
      return a.coarseEquals(b, epsilon);
    case "checker":
      return a.coarseEquals(b, epsilon);
    case "complex":
      return a.coarseEquals(b, epsilon);
    case "texture_map":
      return a.coarseEquals(b, epsilon);
    case "cube_map":
      return a.coarseEquals(b, epsilon);
  }
}
