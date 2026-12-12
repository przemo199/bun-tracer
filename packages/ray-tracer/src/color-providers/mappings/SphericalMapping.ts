import { Coordinates, type Point } from "../../primitives/index.ts";
import { aroundYAxis, type Mapping } from "./Mapping.ts";

export class SphericalMapping {
  static readonly INSTANCE = new SphericalMapping();

  readonly kind = "spherical" as const;

  map(point: Point): Coordinates {
    if (point.x === 0.0 && point.y === 0.0 && point.z === 0.0) {
      return new Coordinates(0.0, 0.5);
    }
    const phi = Math.atan2(Math.hypot(point.x, point.z), point.y);
    return new Coordinates(aroundYAxis(point), 1.0 - phi / Math.PI);
  }

  equals(other: Mapping): boolean {
    return other.kind === "spherical";
  }

  toString(): string {
    return "SphericalMapping";
  }
}
