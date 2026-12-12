import { euclideanMod } from "../../math.ts";
import { Coordinates, type Point } from "../../primitives/index.ts";
import { aroundYAxis, type Mapping } from "./Mapping.ts";

export class CylindricalMapping {
  static readonly INSTANCE = new CylindricalMapping();

  readonly kind = "cylindrical" as const;

  map(point: Point): Coordinates {
    return new Coordinates(aroundYAxis(point), euclideanMod(point.y, 1.0));
  }

  equals(other: Mapping): boolean {
    return other.kind === "cylindrical";
  }

  toString(): string {
    return "CylindricalMapping";
  }
}
