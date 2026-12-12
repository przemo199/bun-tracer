import { EPSILON } from "../../math.ts";
import type { Color, Coordinates } from "../../primitives/index.ts";
import type { UvAlignCheck } from "./UvAlignCheck.ts";
import type { UvCheckers } from "./UvCheckers.ts";
import type { UvImage } from "./UvImage.ts";

export type UvPattern = UvCheckers | UvAlignCheck | UvImage;

export function colorAtUvPattern(pattern: UvPattern, coordinates: Coordinates): Color {
  switch (pattern.kind) {
    case "checkers":
      return pattern.colorAt(coordinates);
    case "align_check":
      return pattern.colorAt(coordinates);
    case "image":
      return pattern.colorAt(coordinates);
  }
}

export function uvPatternsEqual(a: UvPattern, b: UvPattern): boolean {
  if (a === b) {
    return true;
  }
  switch (a.kind) {
    case "checkers":
      return a.equals(b);
    case "align_check":
      return a.equals(b);
    case "image":
      return a.equals(b);
  }
}

export function uvPatternsCoarseEqual(
  a: UvPattern,
  b: UvPattern,
  epsilon: number = EPSILON,
): boolean {
  if (a === b) {
    return true;
  }
  switch (a.kind) {
    case "checkers":
      return a.coarseEquals(b, epsilon);
    case "align_check":
      return a.coarseEquals(b, epsilon);
    case "image":
      return a.coarseEquals(b, epsilon);
  }
}
