import { readFileSync } from "node:fs";
import { decode as decodePng, hasPngSignature } from "fast-png";
import { decode as decodeJpeg } from "jpeg-js";
import { Color, type Coordinates } from "../../primitives/index.ts";
import type { UvPattern } from "./UvPattern.ts";

/**
 * Image texture backed by packed `0xRRGGBB` `Uint32Array` pixels (row 0 = top, `v = 0` = bottom).
 * When decoded from PNG/JPEG, pixels live in a `SharedArrayBuffer` so Web Workers can share
 * texture data zero-copy.
 */
export class UvImage {
  readonly kind = "image" as const;
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint32Array;

  constructor(width: number, height: number, pixels: Uint32Array) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(`Texture image must not be empty, got ${width}x${height}`);
    }
    if (pixels.length !== width * height) {
      throw new RangeError(`Expected ${width * height} pixels, got ${pixels.length}`);
    }
    this.width = width;
    this.height = height;
    this.pixels = pixels;
  }

  static loadSync(path: string): UvImage {
    const bytes = readFileSync(path);
    return UvImage.fromBytes(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  }

  static async load(path: string): Promise<UvImage> {
    const file = Bun.file(path);
    const bytes = await file.bytes();
    return UvImage.fromBytes(bytes);
  }

  static fromBytes(bytes: Uint8Array): UvImage {
    if (hasPngSignature(bytes)) {
      return UvImage.decodePngBytes(bytes);
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
      return UvImage.decodeJpegBytes(bytes);
    }
    throw new Error("Unsupported texture image format (expected PNG or JPEG)");
  }

  private static decodePngBytes(bytes: Uint8Array): UvImage {
    const decoded = decodePng(bytes);
    const width = Number(decoded.width);
    const height = Number(decoded.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(`Invalid PNG dimensions: ${width}x${height}`);
    }
    const count = width * height;
    const shared = new SharedArrayBuffer(count * 4);
    const pixels = new Uint32Array(shared);
    const data = decoded.data;
    const palette = decoded.palette;
    const channels = Number(decoded.channels);
    const depth = Number(decoded.depth);

    if (palette !== undefined && channels === 1) {
      if (depth < 8) {
        const bytesPerLine = Math.ceil((width * depth) / 8);
        const mask = (1 << depth) - 1;
        const pixelsPerByte = 8 / depth;
        for (let y = 0; y < height; y++) {
          const rowBase = y * bytesPerLine;
          const outRow = y * width;
          for (let x = 0; x < width; x++) {
            const packed = Number(data[rowBase + Math.floor(x / pixelsPerByte)] ?? 0);
            const shift = 8 - depth * ((x % pixelsPerByte) + 1);
            const idx = (packed >>> shift) & mask;
            const entry = palette[idx];
            const r = Number(entry?.[0] ?? 0) & 0xff;
            const g = Number(entry?.[1] ?? 0) & 0xff;
            const b = Number(entry?.[2] ?? 0) & 0xff;
            pixels[outRow + x] = (r << 16) | (g << 8) | b;
          }
        }
      } else {
        for (let i = 0; i < count; i++) {
          const idx = Number(data[i] ?? 0);
          const entry = palette[idx];
          const r = Number(entry?.[0] ?? 0) & 0xff;
          const g = Number(entry?.[1] ?? 0) & 0xff;
          const b = Number(entry?.[2] ?? 0) & 0xff;
          pixels[i] = (r << 16) | (g << 8) | b;
        }
      }
      return new UvImage(width, height, pixels);
    }

    if (depth < 8 && channels === 1) {
      const bytesPerLine = Math.ceil((width * depth) / 8);
      const mask = (1 << depth) - 1;
      const pixelsPerByte = 8 / depth;
      for (let y = 0; y < height; y++) {
        const rowBase = y * bytesPerLine;
        const outRow = y * width;
        for (let x = 0; x < width; x++) {
          const packed = Number(data[rowBase + Math.floor(x / pixelsPerByte)] ?? 0);
          const shift = 8 - depth * ((x % pixelsPerByte) + 1);
          const sample = (packed >>> shift) & mask;
          const gray = Math.round((sample * 255) / mask) & 0xff;
          pixels[outRow + x] = (gray << 16) | (gray << 8) | gray;
        }
      }
      return new UvImage(width, height, pixels);
    }

    const scaleChannel = (value: number): number => {
      if (depth === 8) {
        return value & 0xff;
      }
      if (depth === 16) {
        return Math.round(value / 257.0) & 0xff;
      }
      const maxVal = (1 << depth) - 1;
      return Math.round((value * 255) / maxVal) & 0xff;
    };

    for (let i = 0; i < count; i++) {
      const base = i * channels;
      let r: number;
      let g: number;
      let b: number;
      if (channels === 1 || channels === 2) {
        const gray = scaleChannel(Number(data[base] ?? 0));
        r = gray;
        g = gray;
        b = gray;
      } else {
        r = scaleChannel(Number(data[base] ?? 0));
        g = scaleChannel(Number(data[base + 1] ?? 0));
        b = scaleChannel(Number(data[base + 2] ?? 0));
      }
      pixels[i] = (r << 16) | (g << 8) | b;
    }

    return new UvImage(width, height, pixels);
  }

  private static decodeJpegBytes(bytes: Uint8Array): UvImage {
    const decoded = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: false });
    const width = Number(decoded.width);
    const height = Number(decoded.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError(`Invalid JPEG dimensions: ${width}x${height}`);
    }
    const count = width * height;
    const shared = new SharedArrayBuffer(count * 4);
    const pixels = new Uint32Array(shared);
    const data = decoded.data;

    for (let i = 0; i < count; i++) {
      const base = i * 3;
      const r = Number(data[base] ?? 0) & 0xff;
      const g = Number(data[base + 1] ?? 0) & 0xff;
      const b = Number(data[base + 2] ?? 0) & 0xff;
      pixels[i] = (r << 16) | (g << 8) | b;
    }

    return new UvImage(width, height, pixels);
  }

  colorAt(coordinates: Coordinates): Color {
    // Clamp into [0, 1] and turn NaN into 0 so degenerate mapping points stay valid.
    const rawU = coordinates.u;
    const rawV = coordinates.v;
    const u = rawU > 0.0 ? (rawU < 1.0 ? rawU : 1.0) : 0.0;
    const v = rawV > 0.0 ? (rawV < 1.0 ? rawV : 1.0) : 0.0;

    const x = Math.floor(u * (this.width - 1) + 0.5);
    const y = Math.floor((1.0 - v) * (this.height - 1) + 0.5);
    const rgb = this.pixels[y * this.width + x] ?? 0;
    return new Color(
      ((rgb >>> 16) & 0xff) / 255.0,
      ((rgb >>> 8) & 0xff) / 255.0,
      (rgb & 0xff) / 255.0,
    );
  }

  equals(other: UvPattern): boolean {
    if (this === other) {
      return true;
    }
    if (other.kind !== "image" || this.width !== other.width || this.height !== other.height) {
      return false;
    }
    const a = this.pixels;
    const b = other.pixels;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }

  coarseEquals(other: UvPattern, _epsilon?: number): boolean {
    return this.equals(other);
  }

  toString(): string {
    return `UvImage(width=${this.width}, height=${this.height})`;
  }
}
