import { euclideanMod } from "../../math.ts";
import { Coordinates, type Point } from "../../primitives/index.ts";

export type CubeFace = "left" | "right" | "front" | "back" | "up" | "down";

export function cubeFaceOf(point: Point): CubeFace {
  const absX = Math.abs(point.x);
  const absY = Math.abs(point.y);
  const absZ = Math.abs(point.z);
  const largest = Math.max(absX, absY, absZ);

  if (largest === point.x) {
    return "right";
  }
  if (largest === -point.x) {
    return "left";
  }
  if (largest === point.y) {
    return "up";
  }
  if (largest === -point.y) {
    return "down";
  }
  if (largest === point.z) {
    return "front";
  }
  return "back";
}

function unit(u: number, v: number): Coordinates {
  return new Coordinates(euclideanMod(u, 2.0) / 2.0, euclideanMod(v, 2.0) / 2.0);
}

/**
 * Texture coordinates of `point` on `face` using Jamis Buck's skybox `mod 2` tiling convention
 * (upright when viewed from inside the cube; mirrored from outside).
 */
export function cubeFaceCoordinates(face: CubeFace, point: Point): Coordinates {
  switch (face) {
    case "front":
      return unit(point.x + 1.0, point.y + 1.0);
    case "back":
      return unit(1.0 - point.x, point.y + 1.0);
    case "left":
      return unit(point.z + 1.0, point.y + 1.0);
    case "right":
      return unit(1.0 - point.z, point.y + 1.0);
    case "up":
      return unit(point.x + 1.0, 1.0 - point.z);
    case "down":
      return unit(point.x + 1.0, point.z + 1.0);
  }
}
