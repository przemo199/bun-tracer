import { EPSILON, coarseEquals } from "../math.ts";

export class Coordinates {
  readonly u: number;
  readonly v: number;

  constructor(u: number, v: number) {
    this.u = u;
    this.v = v;
  }

  equals(other: Coordinates): boolean {
    return this.u === other.u && this.v === other.v;
  }

  coarseEquals(other: Coordinates, epsilon: number = EPSILON): boolean {
    return coarseEquals(this.u, other.u, epsilon) && coarseEquals(this.v, other.v, epsilon);
  }

  toString(): string {
    return `Coordinates(u=${this.u}, v=${this.v})`;
  }
}
