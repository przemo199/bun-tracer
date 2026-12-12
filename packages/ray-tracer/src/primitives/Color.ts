import { EPSILON, clamp, coarseEquals } from "../math.ts";

export class Color {
  static readonly BLACK = new Color(0.0, 0.0, 0.0);
  static readonly WHITE = new Color(1.0, 1.0, 1.0);
  static readonly RED = new Color(1.0, 0.0, 0.0);
  static readonly GREEN = new Color(0.0, 1.0, 0.0);
  static readonly BLUE = new Color(0.0, 0.0, 1.0);

  readonly red: number;
  readonly green: number;
  readonly blue: number;

  constructor(red: number, green: number, blue: number) {
    this.red = red;
    this.green = green;
    this.blue = blue;
  }

  add(other: Color): Color {
    return new Color(this.red + other.red, this.green + other.green, this.blue + other.blue);
  }

  sub(other: Color): Color {
    return new Color(this.red - other.red, this.green - other.green, this.blue - other.blue);
  }

  scale(factor: number): Color {
    return new Color(this.red * factor, this.green * factor, this.blue * factor);
  }

  hadamard(other: Color): Color {
    return new Color(this.red * other.red, this.green * other.green, this.blue * other.blue);
  }

  clamped(): Color {
    return new Color(
      clamp(Number(this.red), 0.0, 1.0),
      clamp(Number(this.green), 0.0, 1.0),
      clamp(Number(this.blue), 0.0, 1.0),
    );
  }

  redByte(): number {
    return Math.round(clamp(this.red, 0.0, 1.0) * 255.0);
  }

  greenByte(): number {
    return Math.round(clamp(this.green, 0.0, 1.0) * 255.0);
  }

  blueByte(): number {
    return Math.round(clamp(this.blue, 0.0, 1.0) * 255.0);
  }

  equals(other: Color): boolean {
    return this.red === other.red && this.green === other.green && this.blue === other.blue;
  }

  coarseEquals(other: Color, epsilon: number = EPSILON): boolean {
    return (
      coarseEquals(this.red, other.red, epsilon) &&
      coarseEquals(this.green, other.green, epsilon) &&
      coarseEquals(this.blue, other.blue, epsilon)
    );
  }

  toString(): string {
    return `Color(red=${this.red}, green=${this.green}, blue=${this.blue})`;
  }
}
