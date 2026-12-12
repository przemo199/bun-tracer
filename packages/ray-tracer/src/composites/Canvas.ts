import { encode as encodePng } from "fast-png";
import { clamp } from "../math.ts";
import { Color } from "../primitives/Color.ts";

/**
 * Pixel canvas backed by a contiguous interleaved RGB `Float64Array` (`length = width * height * 3`).
 * Can wrap a `SharedArrayBuffer` so Web Workers write pixels directly with zero copy.
 */
export class Canvas {
  static readonly MAX_COLOR_VALUE = 255.0;
  static readonly PPM_MAX_LINE_LENGTH = 70;

  readonly width: number;
  readonly height: number;
  readonly size: number;
  readonly data: Float64Array;

  constructor(width: number, height: number, buffer?: ArrayBufferLike) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(`Canvas dimensions must be positive integers, got ${width}x${height}`);
    }
    this.width = width;
    this.height = height;
    this.size = width * height;
    const expectedFloats = this.size * 3;
    if (buffer !== undefined) {
      const view = new Float64Array(buffer);
      if (view.length < expectedFloats) {
        throw new RangeError(
          `Canvas backing buffer too small: need ${expectedFloats} floats, got ${view.length}`,
        );
      }
      this.data = view.subarray(0, expectedFloats);
    } else {
      this.data = new Float64Array(expectedFloats);
    }
  }

  coordinatesToIndex(x: number, y: number): number {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      x >= this.width ||
      y < 0 ||
      y >= this.height
    ) {
      throw new RangeError(
        `Canvas coordinates out of bounds: (${x}, ${y}) for ${this.width}x${this.height}`,
      );
    }
    return y * this.width + x;
  }

  getPixel(x: number, y: number): Color {
    const offset = this.coordinatesToIndex(x, y) * 3;
    return new Color(
      this.data[offset] ?? 0.0,
      this.data[offset + 1] ?? 0.0,
      this.data[offset + 2] ?? 0.0,
    );
  }

  setPixel(x: number, y: number, color: Color): void {
    const offset = this.coordinatesToIndex(x, y) * 3;
    this.data[offset] = color.red;
    this.data[offset + 1] = color.green;
    this.data[offset + 2] = color.blue;
  }

  setPixelAtIndex(index: number, color: Color): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) {
      throw new RangeError(`Canvas pixel index out of bounds: ${index} (size ${this.size})`);
    }
    const offset = index * 3;
    this.data[offset] = color.red;
    this.data[offset + 1] = color.green;
    this.data[offset + 2] = color.blue;
  }

  getPixelAtIndex(index: number): Color {
    if (!Number.isInteger(index) || index < 0 || index >= this.size) {
      throw new RangeError(`Canvas pixel index out of bounds: ${index} (size ${this.size})`);
    }
    const offset = index * 3;
    return new Color(
      this.data[offset] ?? 0.0,
      this.data[offset + 1] ?? 0.0,
      this.data[offset + 2] ?? 0.0,
    );
  }

  fillColor(color: Color): void {
    const data = this.data;
    const len = data.length;
    for (let i = 0; i < len; i += 3) {
      data[i] = color.red;
      data[i + 1] = color.green;
      data[i + 2] = color.blue;
    }
  }

  toRgbBytes(): Uint8Array {
    const data = this.data;
    const len = data.length;
    const rgb = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      rgb[i] = Math.round(clamp(data[i] ?? 0.0, 0.0, 1.0) * Canvas.MAX_COLOR_VALUE);
    }
    return rgb;
  }

  toPngBytes(): Uint8Array {
    return encodePng({
      width: this.width,
      height: this.height,
      data: this.toRgbBytes(),
      channels: 3,
      depth: 8,
    });
  }

  async saveAsPng(path: string): Promise<void> {
    await Bun.write(path, this.toPngBytes());
  }

  toPpm(): string {
    const width = this.width;
    const height = this.height;
    const rowStride = width * 3;
    const lines: string[] = ["P3", `${width} ${height}`, "255"];
    const data = this.data;

    for (let y = 0; y < height; y++) {
      let currentLine = "";
      const rowStart = y * rowStride;
      const rowEnd = rowStart + rowStride;

      for (let i = rowStart; i < rowEnd; i++) {
        const value = Math.round(clamp(data[i] ?? 0.0, 0.0, 1.0) * Canvas.MAX_COLOR_VALUE);
        const token = String(value);

        if (currentLine.length === 0) {
          currentLine = token;
        } else if (currentLine.length + 1 + token.length > Canvas.PPM_MAX_LINE_LENGTH) {
          lines.push(currentLine);
          currentLine = token;
        } else {
          currentLine += ` ${token}`;
        }
      }

      if (currentLine.length > 0) {
        lines.push(currentLine);
      }
    }

    lines.push("");
    return lines.join("\n");
  }

  async saveAsPpm(path: string): Promise<void> {
    await Bun.write(path, this.toPpm());
  }
}
