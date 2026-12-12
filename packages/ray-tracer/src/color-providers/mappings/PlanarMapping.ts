import { euclideanMod } from "../../math.ts";
import { Coordinates, type Point } from "../../primitives/index.ts";
import type { Mapping } from "./Mapping.ts";

export class PlanarMapping {
  static readonly INSTANCE = new PlanarMapping();

  readonly kind = "planar" as const;

  map(point: Point): Coordinates {
    return new Coordinates(euclideanMod(point.x, 1.0), euclideanMod(point.z, 1.0));
  }

  equals(other: Mapping): boolean {
    return other.kind === "planar";
  }

  toString(): string {
    return "PlanarMapping";
  }
}
