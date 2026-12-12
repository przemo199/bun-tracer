import {
  Color,
  Point,
  Vector,
  rotationX,
  rotationY,
  scaling,
  translation,
  type Transformation,
} from "@bun-tracer/ray-tracer";

export const BATCH = 1024;

const MASK_64 = (1n << 64n) - 1n;
const GOLDEN_GAMMA = 0x9e3779b97f4a7c15n;
const MIX_1 = 0xbf58476d1ce4e5b9n;
const MIX_2 = 0x94d049bb133111ebn;
const SCALE_53 = 1 / 9007199254740992; // 2^-53

function rotl64(value: bigint, k: bigint): bigint {
  return ((value << k) | (value >> (64n - k))) & MASK_64;
}

function splitMix64Next(state: bigint): readonly [bigint, bigint] {
  const nextState = (state + GOLDEN_GAMMA) & MASK_64;
  let z = nextState;
  z = ((z ^ (z >> 30n)) * MIX_1) & MASK_64;
  z = ((z ^ (z >> 27n)) * MIX_2) & MASK_64;
  z = (z ^ (z >> 31n)) & MASK_64;
  return [nextState, z];
}

/** Deterministic Xoshiro256++ PRNG seeded via SplitMix64 (setup-only, never called in timed loops). */
export class Rng {
  private s0 = 0n;
  private s1 = 0n;
  private s2 = 0n;
  private s3 = 0n;

  constructor(seed: bigint) {
    const [st0, v0] = splitMix64Next(seed & MASK_64);
    const [st1, v1] = splitMix64Next(st0);
    const [st2, v2] = splitMix64Next(st1);
    const [, v3] = splitMix64Next(st2);
    this.s0 = v0;
    this.s1 = v1;
    this.s2 = v2;
    this.s3 = v3;
  }

  nextU64(): bigint {
    const result = (rotl64((this.s0 + this.s3) & MASK_64, 23n) + this.s0) & MASK_64;
    const t = (this.s1 << 17n) & MASK_64;

    this.s2 ^= this.s0;
    this.s3 ^= this.s1;
    this.s1 ^= this.s2;
    this.s0 ^= this.s3;
    this.s2 ^= t;
    this.s3 = rotl64(this.s3, 45n);

    return result;
  }

  /** Uniform double in `[min, max)`. */
  range(min: number, max: number): number {
    const unit = Number(this.nextU64() >> 11n) * SCALE_53;
    return min + (max - min) * unit;
  }

  vector(): Vector {
    return new Vector(this.range(-1.0, 1.0), this.range(-1.0, 1.0), this.range(-1.0, 1.0));
  }

  unitVector(): Vector {
    while (true) {
      const v = this.vector();
      const mag = v.magnitude();
      if (mag > 0.01 && mag <= 1.0) {
        return v.div(mag);
      }
    }
  }

  point(): Point {
    const v = this.vector();
    return new Point(v.x, v.y, v.z);
  }

  pointInBall(center: Point, radius: number): Point {
    const scale = radius * Math.cbrt(this.range(0.0, 1.0));
    return center.addVector(this.unitVector().scale(scale));
  }

  color(): Color {
    return new Color(this.range(0.0, 1.0), this.range(0.0, 1.0), this.range(0.0, 1.0));
  }

  transformation(): Transformation {
    const offset = this.vector().scale(5.0);
    return translation(offset.x, offset.y, offset.z)
      .mul(rotationX(this.range(0.0, 2.0 * Math.PI)))
      .mul(rotationY(this.range(0.0, 2.0 * Math.PI)))
      .mul(scaling(this.range(0.5, 2.0), this.range(0.5, 2.0), 1.5));
  }
}

/** Mutable numeric sink to defeat dead-code elimination without escaping object types. */
let blackholeSink = 0.0;

export function blackhole(value: number): void {
  blackholeSink += value;
}

export function readBlackhole(): number {
  return blackholeSink;
}
