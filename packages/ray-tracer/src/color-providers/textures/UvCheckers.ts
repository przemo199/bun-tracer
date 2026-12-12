import { EPSILON, euclideanMod } from "../../math.ts";
import type { Color, Coordinates } from "../../primitives/index.ts";
import type { UvPattern } from "./UvPattern.ts";

export class UvCheckers {
  readonly kind = "checkers" as const;
  readonly width: number;
  readonly height: number;
  readonly colorA: Color;
  readonly colorB: Color;

  constructor(width: number, height: number, colorA: Color, colorB: Color) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(
        `UvCheckers requires positive integer dimensions, got ${width}x${height}`,
      );
    }
    this.width = width;
    this.height = height;
    this.colorA = colorA;
    this.colorB = colorB;
  }

  colorAt(coordinates: Coordinates): Color {
    const u = coordinates.u === 1.0 ? this.width - 1 : Math.floor(coordinates.u * this.width);
    const v = coordinates.v === 1.0 ? this.height - 1 : Math.floor(coordinates.v * this.height);
    return euclideanMod(u + v, 2) === 0 ? this.colorA : this.colorB;
  }

  equals(other: UvPattern): boolean {
    return (
      this === other ||
      (other.kind === "checkers" &&
        this.width === other.width &&
        this.height === other.height &&
        this.colorA.equals(other.colorA) &&
        this.colorB.equals(other.colorB))
    );
  }

  coarseEquals(other: UvPattern, epsilon: number = EPSILON): boolean {
    return (
      this === other ||
      (other.kind === "checkers" &&
        this.width === other.width &&
        this.height === other.height &&
        this.colorA.coarseEquals(other.colorA, epsilon) &&
        this.colorB.coarseEquals(other.colorB, epsilon))
    );
  }

  toString(): string {
    return `UvCheckers(width=${this.width}, height=${this.height})`;
  }
}
