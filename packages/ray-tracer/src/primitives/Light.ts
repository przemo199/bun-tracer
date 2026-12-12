import { EPSILON } from "../math.ts";
import { Color } from "./Color.ts";
import { Point } from "./Point.ts";

const DEFAULT_LIGHT_POSITION = new Point(-10.0, 10.0, -10.0);
const DEFAULT_LIGHT_INTENSITY = new Color(1.0, 1.0, 1.0);

export class Light {
  static readonly DEFAULT = new Light(DEFAULT_LIGHT_POSITION, DEFAULT_LIGHT_INTENSITY);

  readonly position: Point;
  readonly intensity: Color;

  constructor(
    position: Point = DEFAULT_LIGHT_POSITION,
    intensity: Color = DEFAULT_LIGHT_INTENSITY,
  ) {
    this.position = position;
    this.intensity = intensity;
  }

  equals(other: Light): boolean {
    return this.position.equals(other.position) && this.intensity.equals(other.intensity);
  }

  coarseEquals(other: Light, epsilon: number = EPSILON): boolean {
    return (
      this.position.coarseEquals(other.position, epsilon) &&
      this.intensity.coarseEquals(other.intensity, epsilon)
    );
  }

  toString(): string {
    return `Light(position=${this.position.toString()}, intensity=${this.intensity.toString()})`;
  }
}
