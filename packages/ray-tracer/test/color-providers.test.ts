import { describe, expect, test } from "bun:test";
import { encode as encodePng } from "fast-png";
import { encode as encodeJpeg } from "jpeg-js";
import {
  CheckerPattern,
  Color,
  ComplexPattern,
  Coordinates,
  CubeMap,
  CylindricalMapping,
  GradientPattern,
  PlanarMapping,
  Point,
  RingPattern,
  Sphere,
  SphericalMapping,
  StripePattern,
  TextureMap,
  UvAlignCheck,
  UvCheckers,
  UvImage,
  aroundYAxis,
  cubeFaceCoordinates,
  cubeFaceOf,
  rotationY,
  scaling,
  translation,
  type CubeFace,
} from "../src/index.ts";

describe("3D Patterns", () => {
  test("StripePattern alternates along x and respects transforms", () => {
    const p = new StripePattern(Color.WHITE, Color.BLACK);
    expect(p.colorAt(new Point(0, 0, 0)).equals(Color.WHITE)).toBe(true);
    expect(p.colorAt(new Point(0.9, 0, 0)).equals(Color.WHITE)).toBe(true);
    expect(p.colorAt(new Point(1, 0, 0)).equals(Color.BLACK)).toBe(true);
    expect(p.colorAt(new Point(-0.1, 0, 0)).equals(Color.BLACK)).toBe(true);
    expect(p.colorAt(new Point(-1, 0, 0)).equals(Color.BLACK)).toBe(true);
    expect(p.colorAt(new Point(-1.1, 0, 0)).equals(Color.WHITE)).toBe(true);

    const sphere = new Sphere(undefined, scaling(2, 2, 2));
    const shifted = new StripePattern(Color.WHITE, Color.BLACK, translation(0.5, 0, 0));
    expect(shifted.colorAtShape(sphere, new Point(2.5, 0, 0)).equals(Color.WHITE)).toBe(true);
  });

  test("GradientPattern, RingPattern, CheckerPattern, and ComplexPattern", () => {
    const g = new GradientPattern(Color.WHITE, Color.BLACK);
    expect(g.colorAt(new Point(0.25, 0, 0)).coarseEquals(new Color(0.75, 0.75, 0.75))).toBe(true);
    expect(g.colorAt(new Point(0.5, 0, 0)).coarseEquals(new Color(0.5, 0.5, 0.5))).toBe(true);

    const r = new RingPattern(Color.WHITE, Color.BLACK);
    expect(r.colorAt(Point.ORIGIN).equals(Color.WHITE)).toBe(true);
    expect(r.colorAt(new Point(1, 0, 0)).equals(Color.BLACK)).toBe(true);
    expect(r.colorAt(new Point(0, 0, 1)).equals(Color.BLACK)).toBe(true);
    expect(r.colorAt(new Point(0.708, 0, 0.708)).equals(Color.BLACK)).toBe(true);

    const c = new CheckerPattern(Color.WHITE, Color.BLACK);
    expect(c.colorAt(new Point(0, 0, 0)).equals(Color.WHITE)).toBe(true);
    expect(c.colorAt(new Point(0.99, 0, 0)).equals(Color.WHITE)).toBe(true);
    expect(c.colorAt(new Point(1.01, 0, 0)).equals(Color.BLACK)).toBe(true);
    expect(c.colorAt(new Point(0, 1.01, 0)).equals(Color.BLACK)).toBe(true);
    expect(c.colorAt(new Point(0, 0, 1.01)).equals(Color.BLACK)).toBe(true);

    const nested = new ComplexPattern(
      new StripePattern(Color.RED, Color.GREEN, rotationY(Math.PI / 2)),
      new StripePattern(Color.BLUE, Color.WHITE),
    );
    expect(nested.colorAt(new Point(0.2, 0, 0.2)).equals(Color.GREEN)).toBe(true);
    expect(nested.colorAt(new Point(0.2, 0, -0.2)).equals(Color.RED)).toBe(true);
    expect(nested.colorAt(new Point(1.2, 0, 0.2)).equals(Color.WHITE)).toBe(true);
  });
});

describe("UV Mappings, CubeFace & Textures", () => {
  test("PlanarMapping, SphericalMapping, and CylindricalMapping", () => {
    expect(
      PlanarMapping.INSTANCE.map(new Point(0.25, 0, 0.5)).coarseEquals(new Coordinates(0.25, 0.5)),
    ).toBe(true);
    expect(
      PlanarMapping.INSTANCE.map(new Point(-0.25, 0, -0.5)).coarseEquals(
        new Coordinates(0.75, 0.5),
      ),
    ).toBe(true);

    expect(
      SphericalMapping.INSTANCE.map(new Point(0, 0, -1)).coarseEquals(new Coordinates(0.0, 0.5)),
    ).toBe(true);
    expect(
      SphericalMapping.INSTANCE.map(new Point(1, 0, 0)).coarseEquals(new Coordinates(0.25, 0.5)),
    ).toBe(true);
    expect(
      SphericalMapping.INSTANCE.map(new Point(0, 1, 0)).coarseEquals(new Coordinates(0.5, 1.0)),
    ).toBe(true);
    expect(
      SphericalMapping.INSTANCE.map(new Point(0, -1, 0)).coarseEquals(new Coordinates(0.5, 0.0)),
    ).toBe(true);

    expect(
      CylindricalMapping.INSTANCE.map(new Point(0, 0.5, -1)).coarseEquals(
        new Coordinates(0.0, 0.5),
      ),
    ).toBe(true);
    expect(
      CylindricalMapping.INSTANCE.map(new Point(0, -0.25, 1)).coarseEquals(
        new Coordinates(0.5, 0.75),
      ),
    ).toBe(true);

    // SphericalMapping at origin and extreme coordinates produces finite UVs
    const originUv = SphericalMapping.INSTANCE.map(Point.ORIGIN);
    expect(Number.isFinite(originUv.u)).toBe(true);
    expect(Number.isFinite(originUv.v)).toBe(true);
    const hugeUv = SphericalMapping.INSTANCE.map(new Point(1e200, 1e200, 1e200));
    expect(Number.isFinite(hugeUv.u)).toBe(true);
    expect(Number.isFinite(hugeUv.v)).toBe(true);

    // aroundYAxis wraps -0 cleanly into [0, 1)
    expect(Object.is(aroundYAxis(new Point(-0, 0, -1)), 0)).toBe(true);
  });

  test("CubeFace detection and UV coordinates", () => {
    const faceCases: readonly (readonly [Point, CubeFace])[] = [
      [new Point(-1, 0.5, -0.25), "left"],
      [new Point(1.1, -0.75, 0.8), "right"],
      [new Point(0.1, 0.6, 0.9), "front"],
      [new Point(-0.7, 0, -2), "back"],
      [new Point(0.5, 1, 0.9), "up"],
      [new Point(-0.2, -1.3, 1.1), "down"],
    ];
    for (const [pt, face] of faceCases) {
      expect(cubeFaceOf(pt)).toBe(face);
    }

    expect(
      cubeFaceCoordinates("front", new Point(-0.5, 0.5, 1)).coarseEquals(
        new Coordinates(0.25, 0.75),
      ),
    ).toBe(true);
    expect(
      cubeFaceCoordinates("left", new Point(-1, 0.5, -0.5)).coarseEquals(
        new Coordinates(0.25, 0.75),
      ),
    ).toBe(true);
    expect(
      cubeFaceCoordinates("up", new Point(-0.5, 1, -0.5)).coarseEquals(new Coordinates(0.25, 0.75)),
    ).toBe(true);
    expect(
      cubeFaceCoordinates("right", new Point(1, 0.5, 0.5)).coarseEquals(
        new Coordinates(0.25, 0.75),
      ),
    ).toBe(true);
    expect(
      cubeFaceCoordinates("back", new Point(0.5, 0.5, -1)).coarseEquals(
        new Coordinates(0.25, 0.75),
      ),
    ).toBe(true);
    expect(
      cubeFaceCoordinates("down", new Point(-0.5, -1, 0.5)).coarseEquals(
        new Coordinates(0.25, 0.75),
      ),
    ).toBe(true);
  });

  test("UvCheckers, UvAlignCheck, TextureMap, CubeMap, and UvImage (JPEG)", () => {
    const checkers = new UvCheckers(2, 2, Color.BLACK, Color.WHITE);
    expect(checkers.colorAt(new Coordinates(0, 0)).equals(Color.BLACK)).toBe(true);
    expect(checkers.colorAt(new Coordinates(0.5, 0)).equals(Color.WHITE)).toBe(true);
    expect(checkers.colorAt(new Coordinates(0.5, 0.5)).equals(Color.BLACK)).toBe(true);

    const align = new UvAlignCheck(Color.WHITE, Color.RED, Color.GREEN, Color.BLUE, Color.BLACK);
    expect(align.colorAt(new Coordinates(0.5, 0.5)).equals(Color.WHITE)).toBe(true);
    expect(align.colorAt(new Coordinates(0.1, 0.9)).equals(Color.RED)).toBe(true);
    expect(align.colorAt(new Coordinates(0.9, 0.9)).equals(Color.GREEN)).toBe(true);
    expect(align.colorAt(new Coordinates(0.1, 0.1)).equals(Color.BLUE)).toBe(true);
    expect(align.colorAt(new Coordinates(0.9, 0.1)).equals(Color.BLACK)).toBe(true);

    const tex = new TextureMap(checkers, SphericalMapping.INSTANCE);
    const sphere = new Sphere();
    expect(tex.colorAtShape(sphere, new Point(0, 0, -1)).equals(Color.WHITE)).toBe(true);

    const cubeMap = new CubeMap({
      left: align,
      front: align,
      right: align,
      back: align,
      up: align,
      down: align,
    });
    expect(cubeMap.colorAtShape(sphere, new Point(0, 0, 1)).equals(Color.WHITE)).toBe(true);

    // JPEG decoding into SharedArrayBuffer-backed UvImage
    const jpeg = encodeJpeg(
      {
        width: 2,
        height: 2,
        data: new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]),
      },
      100,
    );
    const uvImage = UvImage.fromBytes(new Uint8Array(jpeg.data));
    expect(uvImage.width).toBe(2);
    expect(uvImage.height).toBe(2);
    expect(uvImage.pixels.buffer).toBeInstanceOf(SharedArrayBuffer);
    expect(uvImage.colorAt(new Coordinates(0.5, 0.5)).red).toBeGreaterThan(0.9);

    // UvCheckers clamps u === 1 and v === 1 to last cell (no north-pole parity flip)
    expect(checkers.colorAt(new Coordinates(0.0, 1.0)).equals(Color.WHITE)).toBe(true);
    expect(checkers.colorAt(new Coordinates(1.0, 1.0)).equals(Color.BLACK)).toBe(true);
  });

  test("UvImage decodes sub-byte grayscale, sub-byte palette, grayscale+alpha, 16-bit PNGs, and rejects bad data", () => {
    // 1-bit grayscale 3x2: row 0 = [1, 0, 1] -> 0b10100000 = 0xa0; row 1 = [0, 1, 0] -> 0b01000000 = 0x40
    const gray1Png = encodePng({
      width: 3,
      height: 2,
      depth: 1,
      channels: 1,
      data: new Uint8Array([0xa0, 0x40]),
    });
    const gray1 = UvImage.fromBytes(gray1Png);
    expect(gray1.pixels[0]).toBe(0xffffff);
    expect(gray1.pixels[1]).toBe(0x000000);
    expect(gray1.pixels[2]).toBe(0xffffff);
    expect(gray1.pixels[3]).toBe(0x000000);
    expect(gray1.pixels[4]).toBe(0xffffff);
    expect(gray1.pixels[5]).toBe(0x000000);

    // 4-bit grayscale 2x1: [0x0, 0xf] -> 0x0f => black, white
    const gray4Png = encodePng({
      width: 2,
      height: 1,
      depth: 4,
      channels: 1,
      data: new Uint8Array([0x0f]),
    });
    const gray4 = UvImage.fromBytes(gray4Png);
    expect(gray4.pixels[0]).toBe(0x000000);
    expect(gray4.pixels[1]).toBe(0xffffff);

    // 1-bit palette 2x1: [0, 1] -> 0b01000000 = 0x40 with palette [red, blue]
    const pal1Png = encodePng({
      width: 2,
      height: 1,
      depth: 1,
      channels: 1,
      palette: [
        [255, 0, 0],
        [0, 0, 255],
      ],
      data: new Uint8Array([0x40]),
    });
    const pal1 = UvImage.fromBytes(pal1Png);
    expect(pal1.pixels[0]).toBe(0xff0000);
    expect(pal1.pixels[1]).toBe(0x0000ff);

    // 4-bit palette 2x1: [1, 2] -> 0x12 with palette [black, green, yellow]
    const pal4Png = encodePng({
      width: 2,
      height: 1,
      depth: 4,
      channels: 1,
      palette: [
        [0, 0, 0],
        [0, 255, 0],
        [255, 255, 0],
      ],
      data: new Uint8Array([0x12]),
    });
    const pal4 = UvImage.fromBytes(pal4Png);
    expect(pal4.pixels[0]).toBe(0x00ff00);
    expect(pal4.pixels[1]).toBe(0xffff00);

    // 8-bit grayscale + alpha 2x1
    const grayAlphaPng = encodePng({
      width: 2,
      height: 1,
      depth: 8,
      channels: 2,
      data: new Uint8Array([64, 255, 192, 128]),
    });
    const grayAlpha = UvImage.fromBytes(grayAlphaPng);
    expect(grayAlpha.pixels[0]).toBe(0x404040);
    expect(grayAlpha.pixels[1]).toBe(0xc0c0c0);

    // 16-bit RGB PNG rounding (0x0081 / 257 = 0.5019 -> 1, 0xffff / 257 = 255)
    const rgb16Png = encodePng({
      width: 1,
      height: 1,
      depth: 16,
      channels: 3,
      data: new Uint16Array([0x0081, 0x8080, 0xffff]),
    });
    const rgb16 = UvImage.fromBytes(rgb16Png);
    expect(rgb16.pixels[0]).toBe(0x0180ff);

    // NaN / out-of-range UVs clamp cleanly without NaN color channels
    const sampledNan = rgb16.colorAt(new Coordinates(Number.NaN, Number.NaN));
    expect(Number.isFinite(sampledNan.red)).toBe(true);
    expect(Number.isFinite(sampledNan.green)).toBe(true);
    expect(Number.isFinite(sampledNan.blue)).toBe(true);

    // Invalid image bytes throw
    expect(() => UvImage.fromBytes(new Uint8Array([1, 2, 3, 4]))).toThrow();
  });
});
