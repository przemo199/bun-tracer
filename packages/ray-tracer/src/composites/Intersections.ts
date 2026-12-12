import type { Shape } from "../shapes/Shape.ts";
import { Intersection } from "./Intersection.ts";

/**
 * Reused per-thread/per-worker scratch buffer for ray intersections.
 * Internally stores parallel `distances` and `shapes` arrays with an active `count` so hot
 * ray-shape intersection and sorting allocate zero `Intersection` objects.
 */
export class Intersections {
  distances: Float64Array = new Float64Array(32);
  readonly shapes: Shape[] = [];
  private count = 0;
  /** Reused scratch array for refractive-index container tracking in `prepareComputations`. */
  readonly containerScratch: Shape[] = [];

  constructor(...initial: readonly Intersection[]) {
    for (let i = 0; i < initial.length; i++) {
      const item = initial[i];
      if (item !== undefined) {
        this.pushPair(item.distance, item.shape);
      }
    }
  }

  get length(): number {
    return this.count;
  }

  isEmpty(): boolean {
    return this.count === 0;
  }

  distanceAt(index: number): number | undefined {
    return index >= 0 && index < this.count ? this.distances[index] : undefined;
  }

  shapeAt(index: number): Shape | undefined {
    return index >= 0 && index < this.count ? this.shapes[index] : undefined;
  }

  at(index: number): Intersection | undefined {
    if (index < 0 || index >= this.count) {
      return undefined;
    }
    const shape = this.shapes[index];
    if (shape === undefined) {
      return undefined;
    }
    return new Intersection(this.distances[index] ?? 0.0, shape);
  }

  push(intersection: Intersection): void {
    this.pushPair(intersection.distance, intersection.shape);
  }

  pushPair(distance: number, shape: Shape): void {
    const idx = this.count;
    if (idx >= this.distances.length) {
      const grown = new Float64Array(this.distances.length * 2);
      grown.set(this.distances);
      this.distances = grown;
    }
    this.distances[idx] = distance;
    if (idx < this.shapes.length) {
      this.shapes[idx] = shape;
    } else {
      this.shapes.push(shape);
    }
    this.count = idx + 1;
  }

  pushAll(other: Intersections): void {
    const otherCount = other.count;
    const otherDists = other.distances;
    const otherShapes = other.shapes;
    for (let i = 0; i < otherCount; i++) {
      const shape = otherShapes[i];
      if (shape !== undefined) {
        this.pushPair(otherDists[i] ?? 0.0, shape);
      }
    }
  }

  clear(): void {
    this.count = 0;
  }

  sort(): void {
    const len = this.count;
    if (len <= 1) {
      return;
    }
    const dists = this.distances;
    const shapes = this.shapes;
    for (let i = 1; i < len; i++) {
      const keyDist = dists[i] ?? 0.0;
      const keyShape = shapes[i];
      if (keyShape === undefined) {
        continue;
      }
      let j = i - 1;
      while (j >= 0) {
        const prevDist = dists[j] ?? 0.0;
        const prevShape = shapes[j];
        if (prevDist <= keyDist || prevShape === undefined) {
          break;
        }
        dists[j + 1] = prevDist;
        shapes[j + 1] = prevShape;
        j--;
      }
      dists[j + 1] = keyDist;
      shapes[j + 1] = keyShape;
    }
  }

  /** Returns the index of the smallest non-negative intersection, or `-1` if none exists. */
  hitIndex(): number {
    const len = this.count;
    const dists = this.distances;
    let bestIndex = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let i = 0; i < len; i++) {
      const d = dists[i] ?? -1.0;
      if (d >= 0.0 && d < bestDistance) {
        bestIndex = i;
        bestDistance = d;
      }
    }
    return bestIndex;
  }

  /** Returns the intersection with the smallest non-negative distance, or `null` if none exists. */
  hit(): Intersection | null {
    const idx = this.hitIndex();
    if (idx < 0) {
      return null;
    }
    const shape = this.shapes[idx];
    if (shape === undefined) {
      return null;
    }
    return new Intersection(this.distances[idx] ?? 0.0, shape);
  }

  toArray(): readonly Intersection[] {
    const result: Intersection[] = [];
    for (let i = 0; i < this.count; i++) {
      const shape = this.shapes[i];
      if (shape !== undefined) {
        result.push(new Intersection(this.distances[i] ?? 0.0, shape));
      }
    }
    return result;
  }

  toString(): string {
    const parts: string[] = [];
    for (let i = 0; i < this.count; i++) {
      const shape = this.shapes[i];
      if (shape !== undefined) {
        parts.push(`Intersection(distance=${this.distances[i] ?? 0.0}, shape=${shape.toString()})`);
      }
    }
    return `Intersections(${parts.join(", ")})`;
  }
}
