import type { Coordinates, Point } from "../../primitives/index.ts";
import type { CylindricalMapping } from "./CylindricalMapping.ts";
import type { PlanarMapping } from "./PlanarMapping.ts";
import type { SphericalMapping } from "./SphericalMapping.ts";

export type MappingKind = "planar" | "spherical" | "cylindrical";

export type Mapping = PlanarMapping | SphericalMapping | CylindricalMapping;

export function mapPoint(mapping: Mapping, point: Point): Coordinates {
  switch (mapping.kind) {
    case "planar":
      return mapping.map(point);
    case "spherical":
      return mapping.map(point);
    case "cylindrical":
      return mapping.map(point);
  }
}

export function mappingsEqual(a: Mapping, b: Mapping): boolean {
  return a.kind === b.kind;
}

/**
 * Computes `u` wrapping around the y-axis in `[0, 1)`: 0 at `-z`, increasing counterclockwise
 * viewed from above (0.25 at `+x`, 0.5 at `+z`, 0.75 at `-x`).
 */
export function aroundYAxis(point: Point): number {
  const x = point.x === 0.0 ? 0.0 : point.x;
  const z = point.z === 0.0 ? 0.0 : point.z;
  const theta = Math.atan2(x, z);
  const rawU = theta / (2.0 * Math.PI);
  const u = 1.0 - (rawU + 0.5);
  return u >= 1.0 || u === 0.0 ? 0.0 : u;
}
