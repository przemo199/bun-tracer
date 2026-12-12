import { renderParallel } from "../parallel/renderParallel.ts";
import { Matrix, Point, Vector, type Transformation } from "../primitives/index.ts";
import { Canvas } from "./Canvas.ts";
import { Intersections } from "./Intersections.ts";
import { Ray } from "./Ray.ts";
import type { World } from "./World.ts";

export interface RenderOptions {
  readonly onProgress?: (completedRows: number, totalRows: number) => void;
}

export interface ParallelRenderOptions extends RenderOptions {
  readonly workers?: number;
  readonly createWorker?: () => Worker;
}

export class Camera {
  readonly horizontalSize: number;
  readonly verticalSize: number;
  readonly fieldOfView: number;
  readonly halfWidth: number;
  readonly halfHeight: number;
  readonly pixelSize: number;

  private transformMatrix: Transformation;
  private transformInverse: Transformation;
  private cameraOrigin: Point;

  constructor(
    horizontalSize: number,
    verticalSize: number,
    fieldOfView: number,
    transformation: Transformation = Matrix.IDENTITY,
  ) {
    if (
      !Number.isInteger(horizontalSize) ||
      !Number.isInteger(verticalSize) ||
      horizontalSize <= 0 ||
      verticalSize <= 0
    ) {
      throw new RangeError(
        `Camera dimensions must be positive integers, got ${horizontalSize}x${verticalSize}`,
      );
    }
    if (!Number.isFinite(fieldOfView) || fieldOfView <= 0.0 || fieldOfView >= Math.PI) {
      throw new RangeError(`Camera fieldOfView must be in (0, PI), got ${fieldOfView}`);
    }
    const halfView = Math.tan(fieldOfView / 2.0);
    const aspect = horizontalSize / verticalSize;
    let halfWidth: number;
    let halfHeight: number;

    if (aspect >= 1.0) {
      halfWidth = halfView;
      halfHeight = halfView / aspect;
    } else {
      halfWidth = halfView * aspect;
      halfHeight = halfView;
    }

    this.horizontalSize = horizontalSize;
    this.verticalSize = verticalSize;
    this.fieldOfView = fieldOfView;
    this.halfWidth = halfWidth;
    this.halfHeight = halfHeight;
    this.pixelSize = (halfWidth * 2.0) / horizontalSize;

    this.transformMatrix = transformation;
    this.transformInverse = transformation.inverse();
    this.cameraOrigin = this.transformInverse.mulPoint(Point.ORIGIN);
  }

  get transformation(): Transformation {
    return this.transformMatrix;
  }

  set transformation(value: Transformation) {
    const inv = value.inverse();
    this.transformMatrix = value;
    this.transformInverse = inv;
    this.cameraOrigin = inv.mulPoint(Point.ORIGIN);
  }

  get transformationInverse(): Transformation {
    return this.transformInverse;
  }

  get origin(): Point {
    return this.cameraOrigin;
  }

  rayForPixel(px: number, py: number): Ray {
    const offsetX = (px + 0.5) * this.pixelSize;
    const offsetY = (py + 0.5) * this.pixelSize;
    const worldX = this.halfWidth - offsetX;
    const worldY = this.halfHeight - offsetY;
    const m = this.transformInverse;
    const pixelX = m.m00 * worldX + m.m01 * worldY - m.m02 + m.m03;
    const pixelY = m.m10 * worldX + m.m11 * worldY - m.m12 + m.m13;
    const pixelZ = m.m20 * worldX + m.m21 * worldY - m.m22 + m.m23;
    const origin = this.cameraOrigin;
    const dx = pixelX - origin.x;
    const dy = pixelY - origin.y;
    const dz = pixelZ - origin.z;
    const magSq = dx * dx + dy * dy + dz * dz;
    let direction: Vector;
    if (magSq > 0.0 && Number.isFinite(magSq)) {
      const invMag = 1.0 / Math.sqrt(magSq);
      direction = new Vector(dx * invMag, dy * invMag, dz * invMag);
    } else {
      direction = new Vector(dx, dy, dz).normalized();
    }
    return new Ray(origin, direction);
  }

  renderRow(world: World, y: number, canvas: Canvas, intersections: Intersections): void {
    const width = this.horizontalSize;
    if (canvas.width !== width || !Number.isInteger(y) || y < 0 || y >= canvas.height) {
      throw new RangeError(
        `renderRow out of bounds: row ${y} on ${canvas.width}x${canvas.height} canvas (camera width ${width})`,
      );
    }
    const rowOffset = y * width * 3;
    const data = canvas.data;

    for (let x = 0; x < width; x++) {
      const ray = this.rayForPixel(x, y);
      const color = world.colorAt(ray, intersections);
      const offset = rowOffset + x * 3;
      data[offset] = color.red;
      data[offset + 1] = color.green;
      data[offset + 2] = color.blue;
    }
  }

  render(world: World, options: RenderOptions = {}): Canvas {
    const canvas = new Canvas(this.horizontalSize, this.verticalSize);
    const intersections = new Intersections();
    const height = this.verticalSize;
    const onProgress = options.onProgress;

    for (let y = 0; y < height; y++) {
      this.renderRow(world, y, canvas, intersections);
      if (onProgress !== undefined) {
        onProgress(y + 1, height);
      }
    }

    return canvas;
  }

  async renderParallel(world: World, options: ParallelRenderOptions = {}): Promise<Canvas> {
    return renderParallel(this, world, options);
  }

  toString(): string {
    return (
      `Camera(horizontalSize=${this.horizontalSize}, verticalSize=${this.verticalSize}, ` +
      `fieldOfView=${this.fieldOfView})`
    );
  }
}
