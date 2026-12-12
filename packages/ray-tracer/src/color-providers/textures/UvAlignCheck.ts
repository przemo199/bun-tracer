import { EPSILON } from "../../math.ts";
import type { Color, Coordinates } from "../../primitives/index.ts";
import type { UvPattern } from "./UvPattern.ts";

export class UvAlignCheck {
  readonly kind = "align_check" as const;
  readonly main: Color;
  readonly upperLeft: Color;
  readonly upperRight: Color;
  readonly bottomLeft: Color;
  readonly bottomRight: Color;

  constructor(
    main: Color,
    upperLeft: Color,
    upperRight: Color,
    bottomLeft: Color,
    bottomRight: Color,
  ) {
    this.main = main;
    this.upperLeft = upperLeft;
    this.upperRight = upperRight;
    this.bottomLeft = bottomLeft;
    this.bottomRight = bottomRight;
  }

  colorAt(coordinates: Coordinates): Color {
    const u = coordinates.u;
    const v = coordinates.v;
    if (v > 0.8) {
      if (u < 0.2) {
        return this.upperLeft;
      }
      if (u > 0.8) {
        return this.upperRight;
      }
    } else if (v < 0.2) {
      if (u < 0.2) {
        return this.bottomLeft;
      }
      if (u > 0.8) {
        return this.bottomRight;
      }
    }
    return this.main;
  }

  equals(other: UvPattern): boolean {
    return (
      this === other ||
      (other.kind === "align_check" &&
        this.main.equals(other.main) &&
        this.upperLeft.equals(other.upperLeft) &&
        this.upperRight.equals(other.upperRight) &&
        this.bottomLeft.equals(other.bottomLeft) &&
        this.bottomRight.equals(other.bottomRight))
    );
  }

  coarseEquals(other: UvPattern, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "align_check" &&
        this.main.coarseEquals(other.main, epsilon) &&
        this.upperLeft.coarseEquals(other.upperLeft, epsilon) &&
        this.upperRight.coarseEquals(other.upperRight, epsilon) &&
        this.bottomLeft.coarseEquals(other.bottomLeft, epsilon) &&
        this.bottomRight.coarseEquals(other.bottomRight, epsilon))
    );
  }

  toString(): string {
    return "UvAlignCheck";
  }
}
