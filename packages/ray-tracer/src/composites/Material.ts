import {
  colorAtColorProvider,
  colorProvidersCoarseEqual,
  colorProvidersEqual,
  type ColorProvider,
} from "../color-providers/ColorProvider.ts";
import { EPSILON, coarseEquals } from "../math.ts";
import { Color, type Light, type Point, type Vector } from "../primitives/index.ts";
import type { Shape } from "../shapes/Shape.ts";
import type { ComputedHit } from "./ComputedHit.ts";

export interface MaterialOptions {
  readonly color?: Color;
  readonly ambient?: number;
  readonly diffuse?: number;
  readonly specular?: number;
  readonly shininess?: number;
  readonly reflectiveness?: number;
  readonly refractiveIndex?: number;
  readonly transparency?: number;
  readonly castsShadow?: boolean;
  readonly colorProvider?: ColorProvider | null;
}

export class Material {
  static readonly DEFAULT_REFRACTIVE_INDEX = 1.0;

  readonly color: Color;
  readonly ambient: number;
  readonly diffuse: number;
  readonly specular: number;
  readonly shininess: number;
  readonly reflectiveness: number;
  readonly refractiveIndex: number;
  readonly transparency: number;
  readonly castsShadow: boolean;
  readonly colorProvider: ColorProvider | null;

  static readonly DEFAULT = new Material();
  static readonly GLASS = new Material({
    transparency: 1.0,
    refractiveIndex: 1.5,
  });

  constructor(options: MaterialOptions = {}) {
    const ambient = options.ambient ?? 0.1;
    const diffuse = options.diffuse ?? 0.9;
    const specular = options.specular ?? 0.9;
    const shininess = options.shininess ?? 200.0;
    const reflectiveness = options.reflectiveness ?? 0.0;
    const refractiveIndex = options.refractiveIndex ?? Material.DEFAULT_REFRACTIVE_INDEX;
    const transparency = options.transparency ?? 0.0;

    if (!Number.isFinite(refractiveIndex) || refractiveIndex <= 0.0) {
      throw new RangeError(`Material refractiveIndex must be positive, got ${refractiveIndex}`);
    }
    if (!Number.isFinite(ambient) || ambient < 0.0) {
      throw new RangeError(`Material ambient must be non-negative, got ${ambient}`);
    }
    if (!Number.isFinite(diffuse) || diffuse < 0.0) {
      throw new RangeError(`Material diffuse must be non-negative, got ${diffuse}`);
    }
    if (!Number.isFinite(specular) || specular < 0.0) {
      throw new RangeError(`Material specular must be non-negative, got ${specular}`);
    }
    if (!Number.isFinite(shininess) || shininess < 0.0) {
      throw new RangeError(`Material shininess must be non-negative, got ${shininess}`);
    }
    if (!Number.isFinite(reflectiveness) || reflectiveness < 0.0) {
      throw new RangeError(`Material reflectiveness must be non-negative, got ${reflectiveness}`);
    }
    if (!Number.isFinite(transparency) || transparency < 0.0) {
      throw new RangeError(`Material transparency must be non-negative, got ${transparency}`);
    }

    this.color = options.color ?? Color.WHITE;
    this.ambient = ambient;
    this.diffuse = diffuse;
    this.specular = specular;
    this.shininess = shininess;
    this.reflectiveness = reflectiveness;
    this.refractiveIndex = refractiveIndex;
    this.transparency = transparency;
    this.castsShadow = options.castsShadow ?? true;
    this.colorProvider = options.colorProvider ?? null;
  }

  get isReflective(): boolean {
    return this.reflectiveness > 0.0;
  }

  get isTransparent(): boolean {
    return this.transparency > 0.0;
  }

  get isUnreflective(): boolean {
    return this.reflectiveness <= 0.0;
  }

  get isOpaque(): boolean {
    return this.transparency <= 0.0;
  }

  with(overrides: MaterialOptions): Material {
    return new Material({
      color: overrides.color ?? this.color,
      ambient: overrides.ambient ?? this.ambient,
      diffuse: overrides.diffuse ?? this.diffuse,
      specular: overrides.specular ?? this.specular,
      shininess: overrides.shininess ?? this.shininess,
      reflectiveness: overrides.reflectiveness ?? this.reflectiveness,
      refractiveIndex: overrides.refractiveIndex ?? this.refractiveIndex,
      transparency: overrides.transparency ?? this.transparency,
      castsShadow: overrides.castsShadow ?? this.castsShadow,
      colorProvider:
        overrides.colorProvider !== undefined ? overrides.colorProvider : this.colorProvider,
    });
  }

  lighting(
    shape: Shape,
    light: Light,
    point: Point,
    cameraDirection: Vector,
    normal: Vector,
    inShadow: boolean,
  ): Color {
    const surfaceColor =
      this.colorProvider !== null
        ? colorAtColorProvider(this.colorProvider, shape, point)
        : this.color;
    const lr = light.intensity.red;
    const lg = light.intensity.green;
    const lb = light.intensity.blue;
    const effR = surfaceColor.red * lr;
    const effG = surfaceColor.green * lg;
    const effB = surfaceColor.blue * lb;
    const ambR = effR * this.ambient;
    const ambG = effG * this.ambient;
    const ambB = effB * this.ambient;

    if (inShadow) {
      return new Color(ambR, ambG, ambB);
    }

    const dx = light.position.x - point.x;
    const dy = light.position.y - point.y;
    const dz = light.position.z - point.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    let ldx = 0.0;
    let ldy = 0.0;
    let ldz = 0.0;
    if (distSq > 0.0 && Number.isFinite(distSq)) {
      const invDist = 1.0 / Math.sqrt(distSq);
      ldx = dx * invDist;
      ldy = dy * invDist;
      ldz = dz * invDist;
    } else if (dx !== 0.0 || dy !== 0.0 || dz !== 0.0) {
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 0.0 && Number.isFinite(dist)) {
        ldx = dx / dist;
        ldy = dy / dist;
        ldz = dz / dist;
      }
    }

    const nx = normal.x;
    const ny = normal.y;
    const nz = normal.z;
    const lightDotNormal = ldx * nx + ldy * ny + ldz * nz;
    if (lightDotNormal < 0.0) {
      return new Color(ambR, ambG, ambB);
    }

    const diffFactor = this.diffuse * lightDotNormal;
    const diffR = effR * diffFactor;
    const diffG = effG * diffFactor;
    const diffB = effB * diffFactor;

    const twoDot = 2.0 * lightDotNormal;
    const refX = nx * twoDot - ldx;
    const refY = ny * twoDot - ldy;
    const refZ = nz * twoDot - ldz;
    const reflectDotCamera =
      refX * cameraDirection.x + refY * cameraDirection.y + refZ * cameraDirection.z;

    if (reflectDotCamera <= 0.0) {
      return new Color(ambR + diffR, ambG + diffG, ambB + diffB);
    }

    const specFactor = this.specular * Math.pow(reflectDotCamera, this.shininess);
    return new Color(
      ambR + diffR + lr * specFactor,
      ambG + diffG + lg * specFactor,
      ambB + diffB + lb * specFactor,
    );
  }

  calculateLighting(computedHit: ComputedHit, light: Light, inShadow: boolean): Color {
    return this.lighting(
      computedHit.shape,
      light,
      computedHit.overPoint,
      computedHit.cameraDirection,
      computedHit.normal,
      inShadow,
    );
  }

  equals(other: Material): boolean {
    if (this === other) {
      return true;
    }
    const providersEqual =
      this.colorProvider === other.colorProvider ||
      (this.colorProvider !== null &&
        other.colorProvider !== null &&
        colorProvidersEqual(this.colorProvider, other.colorProvider));
    return (
      this.color.equals(other.color) &&
      this.ambient === other.ambient &&
      this.diffuse === other.diffuse &&
      this.specular === other.specular &&
      this.shininess === other.shininess &&
      this.reflectiveness === other.reflectiveness &&
      this.refractiveIndex === other.refractiveIndex &&
      this.transparency === other.transparency &&
      this.castsShadow === other.castsShadow &&
      providersEqual
    );
  }

  coarseEquals(other: Material, epsilon: number = EPSILON): boolean {
    if (this === other) {
      return true;
    }
    const providersEqual =
      this.colorProvider === other.colorProvider ||
      (this.colorProvider !== null &&
        other.colorProvider !== null &&
        colorProvidersCoarseEqual(this.colorProvider, other.colorProvider, epsilon));
    return (
      this.color.coarseEquals(other.color, epsilon) &&
      coarseEquals(this.ambient, other.ambient, epsilon) &&
      coarseEquals(this.diffuse, other.diffuse, epsilon) &&
      coarseEquals(this.specular, other.specular, epsilon) &&
      coarseEquals(this.shininess, other.shininess, epsilon) &&
      coarseEquals(this.reflectiveness, other.reflectiveness, epsilon) &&
      coarseEquals(this.refractiveIndex, other.refractiveIndex, epsilon) &&
      coarseEquals(this.transparency, other.transparency, epsilon) &&
      this.castsShadow === other.castsShadow &&
      providersEqual
    );
  }

  toString(): string {
    return (
      `Material(color=${this.color.toString()}, ambient=${this.ambient}, diffuse=${this.diffuse}, ` +
      `specular=${this.specular}, shininess=${this.shininess}, reflectiveness=${this.reflectiveness}, ` +
      `refractiveIndex=${this.refractiveIndex}, transparency=${this.transparency}, ` +
      `castsShadow=${this.castsShadow})`
    );
  }
}
