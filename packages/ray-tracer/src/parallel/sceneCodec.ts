import {
  CheckerPattern,
  ComplexPattern,
  CubeMap,
  CylindricalMapping,
  GradientPattern,
  PlanarMapping,
  RingPattern,
  SphericalMapping,
  StripePattern,
  TextureMap,
  UvAlignCheck,
  UvCheckers,
  UvImage,
  type ColorProvider,
  type Mapping,
  type Pattern,
  type UvPattern,
} from "../color-providers/index.ts";
import { Camera } from "../composites/Camera.ts";
import { Material } from "../composites/Material.ts";
import { World } from "../composites/World.ts";
import { Color, Light, Matrix, Point } from "../primitives/index.ts";
import {
  Cone,
  ConstructiveSolidGeometry,
  Cube,
  Cylinder,
  Group,
  Plane,
  Sphere,
  Triangle,
  type CsgOperand,
  type Shape,
} from "../shapes/index.ts";

export interface EncodedImageMeta {
  readonly width: number;
  readonly height: number;
  readonly pixelsBuffer: SharedArrayBuffer;
}

export interface EncodedScene {
  readonly bytes: Uint8Array;
  readonly images: readonly EncodedImageMeta[];
}

/** Int32 index for atomic next-row cursor (cache line 0). */
export const CONTROL_NEXT_ROW = 0;
/** Int32 index for atomic completed-row count (cache line 1, 64-byte padded to prevent false sharing). */
export const CONTROL_COMPLETED_ROWS = 16;
/** Total Int32 elements in the shared control buffer (128 bytes = 2 cache lines). */
export const CONTROL_INT32_LENGTH = 32;

export interface WorkerTaskMessage {
  readonly sceneBytes: Uint8Array;
  readonly images: readonly EncodedImageMeta[];
  readonly pixelBuffer: SharedArrayBuffer;
  readonly controlBuffer: SharedArrayBuffer;
  readonly batchRows: number;
  readonly trackProgress: boolean;
}

export type WorkerResponseMessage =
  { readonly type: "done" } | { readonly type: "error"; readonly message: string };

const SHAPE_SPHERE = 0;
const SHAPE_PLANE = 1;
const SHAPE_CUBE = 2;
const SHAPE_CYLINDER = 3;
const SHAPE_CONE = 4;
const SHAPE_TRIANGLE = 5;
const SHAPE_GROUP = 6;
const SHAPE_CSG = 7;

const CSG_UNION = 0;
const CSG_INTERSECTION = 1;
const CSG_DIFFERENCE = 2;

const PROVIDER_NONE = 0;
const PROVIDER_STRIPE = 1;
const PROVIDER_GRADIENT = 2;
const PROVIDER_RING = 3;
const PROVIDER_CHECKER = 4;
const PROVIDER_COMPLEX = 5;
const PROVIDER_TEXTURE_MAP = 6;
const PROVIDER_CUBE_MAP = 7;

const MAPPING_PLANAR = 0;
const MAPPING_SPHERICAL = 1;
const MAPPING_CYLINDRICAL = 2;

const UV_CHECKERS = 0;
const UV_ALIGN_CHECK = 1;
const UV_IMAGE = 2;

const MAX_U32 = 0xffffffff;
const MAX_PATTERN_DEPTH = 128;
const MAX_SHAPE_DEPTH = 256;

class BinaryWriter {
  private buffer: ArrayBuffer;
  private view: DataView;
  private offset = 0;

  constructor(initialCapacity: number = 4096) {
    this.buffer = new ArrayBuffer(initialCapacity);
    this.view = new DataView(this.buffer);
  }

  private ensure(extra: number): void {
    const needed = this.offset + extra;
    if (needed <= this.buffer.byteLength) {
      return;
    }
    let nextSize = this.buffer.byteLength * 2;
    while (nextSize < needed) {
      nextSize *= 2;
    }
    const nextBuf = new ArrayBuffer(nextSize);
    new Uint8Array(nextBuf).set(new Uint8Array(this.buffer, 0, this.offset));
    this.buffer = nextBuf;
    this.view = new DataView(nextBuf);
  }

  writeU8(value: number): void {
    this.ensure(1);
    this.view.setUint8(this.offset, value);
    this.offset += 1;
  }

  writeU32(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > MAX_U32) {
      throw new RangeError(`Expected unsigned 32-bit integer for scene encoding, got ${value}`);
    }
    this.ensure(4);
    this.view.setUint32(this.offset, value, true);
    this.offset += 4;
  }

  writeF64(value: number): void {
    this.ensure(8);
    this.view.setFloat64(this.offset, value, true);
    this.offset += 8;
  }

  writeColor(c: Color): void {
    this.writeF64(c.red);
    this.writeF64(c.green);
    this.writeF64(c.blue);
  }

  writePoint(p: Point): void {
    this.writeF64(p.x);
    this.writeF64(p.y);
    this.writeF64(p.z);
  }

  writeMatrix(m: Matrix): void {
    this.ensure(16 * 8);
    this.view.setFloat64(this.offset, m.m00, true);
    this.view.setFloat64(this.offset + 8, m.m01, true);
    this.view.setFloat64(this.offset + 16, m.m02, true);
    this.view.setFloat64(this.offset + 24, m.m03, true);
    this.view.setFloat64(this.offset + 32, m.m10, true);
    this.view.setFloat64(this.offset + 40, m.m11, true);
    this.view.setFloat64(this.offset + 48, m.m12, true);
    this.view.setFloat64(this.offset + 56, m.m13, true);
    this.view.setFloat64(this.offset + 64, m.m20, true);
    this.view.setFloat64(this.offset + 72, m.m21, true);
    this.view.setFloat64(this.offset + 80, m.m22, true);
    this.view.setFloat64(this.offset + 88, m.m23, true);
    this.view.setFloat64(this.offset + 96, m.m30, true);
    this.view.setFloat64(this.offset + 104, m.m31, true);
    this.view.setFloat64(this.offset + 112, m.m32, true);
    this.view.setFloat64(this.offset + 120, m.m33, true);
    this.offset += 128;
  }

  finish(): Uint8Array {
    // Copy exact written payload into a SharedArrayBuffer so all workers share it zero-copy
    const shared = new SharedArrayBuffer(this.offset);
    const out = new Uint8Array(shared);
    out.set(new Uint8Array(this.buffer, 0, this.offset));
    return out;
  }
}

class BinaryReader {
  private readonly view: DataView;
  private readonly byteLength: number;
  private offset = 0;

  constructor(bytes: Uint8Array) {
    this.byteLength = bytes.byteLength;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.byteLength - this.offset;
  }

  private checkAvailable(needed: number): void {
    if (this.offset + needed > this.byteLength) {
      throw new RangeError(
        `Unexpected end of encoded scene stream at offset ${this.offset} (needed ${needed} bytes, have ${this.remaining})`,
      );
    }
  }

  readU8(): number {
    this.checkAvailable(1);
    const val = Number(this.view.getUint8(this.offset));
    this.offset += 1;
    return val;
  }

  readU32(): number {
    this.checkAvailable(4);
    const val = Number(this.view.getUint32(this.offset, true));
    this.offset += 4;
    return val;
  }

  readF64(): number {
    this.checkAvailable(8);
    const val = Number(this.view.getFloat64(this.offset, true));
    this.offset += 8;
    return val;
  }

  readColor(): Color {
    return new Color(this.readF64(), this.readF64(), this.readF64());
  }

  readPoint(): Point {
    return new Point(this.readF64(), this.readF64(), this.readF64());
  }

  readMatrix(): Matrix {
    return new Matrix(
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
      this.readF64(),
    );
  }
}

class ImageTable {
  private readonly items: UvImage[] = [];
  readonly meta: EncodedImageMeta[] = [];

  register(image: UvImage): number {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i] === image) {
        return i;
      }
    }
    let pixelsBuffer: SharedArrayBuffer;
    if (
      image.pixels.buffer instanceof SharedArrayBuffer &&
      image.pixels.byteOffset === 0 &&
      image.pixels.byteLength === image.pixels.buffer.byteLength
    ) {
      pixelsBuffer = image.pixels.buffer;
    } else {
      pixelsBuffer = new SharedArrayBuffer(image.pixels.byteLength);
      new Uint32Array(pixelsBuffer).set(image.pixels);
    }
    const index = this.items.length;
    this.items.push(image);
    this.meta.push({ width: image.width, height: image.height, pixelsBuffer });
    return index;
  }
}

function encodeUvPattern(w: BinaryWriter, uv: UvPattern, images: ImageTable): void {
  if (uv instanceof UvCheckers) {
    w.writeU8(UV_CHECKERS);
    w.writeU32(uv.width);
    w.writeU32(uv.height);
    w.writeColor(uv.colorA);
    w.writeColor(uv.colorB);
  } else if (uv instanceof UvAlignCheck) {
    w.writeU8(UV_ALIGN_CHECK);
    w.writeColor(uv.main);
    w.writeColor(uv.upperLeft);
    w.writeColor(uv.upperRight);
    w.writeColor(uv.bottomLeft);
    w.writeColor(uv.bottomRight);
  } else {
    w.writeU8(UV_IMAGE);
    w.writeU32(images.register(uv));
  }
}

function decodeUvPattern(r: BinaryReader, images: readonly UvImage[]): UvPattern {
  const tag = r.readU8();
  if (tag === UV_CHECKERS) {
    const width = r.readU32();
    const height = r.readU32();
    return new UvCheckers(width, height, r.readColor(), r.readColor());
  }
  if (tag === UV_ALIGN_CHECK) {
    return new UvAlignCheck(
      r.readColor(),
      r.readColor(),
      r.readColor(),
      r.readColor(),
      r.readColor(),
    );
  }
  if (tag === UV_IMAGE) {
    const index = r.readU32();
    const image = images[index];
    if (image === undefined) {
      throw new RangeError(`Missing encoded UvImage at index ${index}`);
    }
    return image;
  }
  throw new Error(`Invalid encoded UV pattern tag: ${tag}`);
}

function encodePattern(w: BinaryWriter, pattern: Pattern): void {
  if (pattern instanceof StripePattern) {
    w.writeU8(PROVIDER_STRIPE);
    w.writeColor(pattern.colorA);
    w.writeColor(pattern.colorB);
    w.writeMatrix(pattern.transformation);
  } else if (pattern instanceof GradientPattern) {
    w.writeU8(PROVIDER_GRADIENT);
    w.writeColor(pattern.colorA);
    w.writeColor(pattern.colorB);
    w.writeMatrix(pattern.transformation);
  } else if (pattern instanceof RingPattern) {
    w.writeU8(PROVIDER_RING);
    w.writeColor(pattern.colorA);
    w.writeColor(pattern.colorB);
    w.writeMatrix(pattern.transformation);
  } else if (pattern instanceof CheckerPattern) {
    w.writeU8(PROVIDER_CHECKER);
    w.writeColor(pattern.colorA);
    w.writeColor(pattern.colorB);
    w.writeMatrix(pattern.transformation);
  } else {
    w.writeU8(PROVIDER_COMPLEX);
    encodePattern(w, pattern.patternA);
    encodePattern(w, pattern.patternB);
    w.writeMatrix(pattern.transformation);
  }
}

function decodePattern(r: BinaryReader, tag: number, depth: number): Pattern {
  if (depth > MAX_PATTERN_DEPTH) {
    throw new RangeError(`Encoded pattern nesting exceeds maximum depth (${MAX_PATTERN_DEPTH})`);
  }
  if (tag === PROVIDER_STRIPE) {
    return new StripePattern(r.readColor(), r.readColor(), r.readMatrix());
  }
  if (tag === PROVIDER_GRADIENT) {
    return new GradientPattern(r.readColor(), r.readColor(), r.readMatrix());
  }
  if (tag === PROVIDER_RING) {
    return new RingPattern(r.readColor(), r.readColor(), r.readMatrix());
  }
  if (tag === PROVIDER_CHECKER) {
    return new CheckerPattern(r.readColor(), r.readColor(), r.readMatrix());
  }
  if (tag === PROVIDER_COMPLEX) {
    const tagA = r.readU8();
    const patternA = decodePattern(r, tagA, depth + 1);
    const tagB = r.readU8();
    const patternB = decodePattern(r, tagB, depth + 1);
    return new ComplexPattern(patternA, patternB, r.readMatrix());
  }
  throw new Error(`Invalid encoded pattern tag: ${tag}`);
}

function encodeColorProvider(
  w: BinaryWriter,
  provider: ColorProvider | null,
  images: ImageTable,
): void {
  if (provider === null) {
    w.writeU8(PROVIDER_NONE);
    return;
  }
  if (provider instanceof TextureMap) {
    w.writeU8(PROVIDER_TEXTURE_MAP);
    const mappingTag =
      provider.mapping instanceof PlanarMapping
        ? MAPPING_PLANAR
        : provider.mapping instanceof SphericalMapping
          ? MAPPING_SPHERICAL
          : MAPPING_CYLINDRICAL;
    w.writeU8(mappingTag);
    encodeUvPattern(w, provider.uvPattern, images);
    w.writeMatrix(provider.transformation);
  } else if (provider instanceof CubeMap) {
    w.writeU8(PROVIDER_CUBE_MAP);
    encodeUvPattern(w, provider.left, images);
    encodeUvPattern(w, provider.front, images);
    encodeUvPattern(w, provider.right, images);
    encodeUvPattern(w, provider.back, images);
    encodeUvPattern(w, provider.up, images);
    encodeUvPattern(w, provider.down, images);
    w.writeMatrix(provider.transformation);
  } else {
    encodePattern(w, provider);
  }
}

function decodeColorProvider(r: BinaryReader, images: readonly UvImage[]): ColorProvider | null {
  const tag = r.readU8();
  if (tag === PROVIDER_NONE) {
    return null;
  }
  if (tag === PROVIDER_TEXTURE_MAP) {
    const mappingTag = r.readU8();
    let mapping: Mapping;
    if (mappingTag === MAPPING_PLANAR) {
      mapping = PlanarMapping.INSTANCE;
    } else if (mappingTag === MAPPING_SPHERICAL) {
      mapping = SphericalMapping.INSTANCE;
    } else if (mappingTag === MAPPING_CYLINDRICAL) {
      mapping = CylindricalMapping.INSTANCE;
    } else {
      throw new Error(`Invalid encoded UV mapping tag: ${mappingTag}`);
    }
    const uvPattern = decodeUvPattern(r, images);
    return new TextureMap(uvPattern, mapping, r.readMatrix());
  }
  if (tag === PROVIDER_CUBE_MAP) {
    const left = decodeUvPattern(r, images);
    const front = decodeUvPattern(r, images);
    const right = decodeUvPattern(r, images);
    const back = decodeUvPattern(r, images);
    const up = decodeUvPattern(r, images);
    const down = decodeUvPattern(r, images);
    return new CubeMap({ left, front, right, back, up, down }, r.readMatrix());
  }
  return decodePattern(r, tag, 0);
}

function encodeMaterial(w: BinaryWriter, material: Material, images: ImageTable): void {
  w.writeColor(material.color);
  w.writeF64(material.ambient);
  w.writeF64(material.diffuse);
  w.writeF64(material.specular);
  w.writeF64(material.shininess);
  w.writeF64(material.reflectiveness);
  w.writeF64(material.refractiveIndex);
  w.writeF64(material.transparency);
  w.writeU8(material.castsShadow ? 1 : 0);
  encodeColorProvider(w, material.colorProvider, images);
}

function decodeMaterial(r: BinaryReader, images: readonly UvImage[]): Material {
  const color = r.readColor();
  const ambient = r.readF64();
  const diffuse = r.readF64();
  const specular = r.readF64();
  const shininess = r.readF64();
  const reflectiveness = r.readF64();
  const refractiveIndex = r.readF64();
  const transparency = r.readF64();
  const castsShadow = r.readU8() !== 0;
  const colorProvider = decodeColorProvider(r, images);
  return new Material({
    color,
    ambient,
    diffuse,
    specular,
    shininess,
    reflectiveness,
    refractiveIndex,
    transparency,
    castsShadow,
    colorProvider,
  });
}

function encodeShape(w: BinaryWriter, shape: Shape, images: ImageTable): void {
  if (shape instanceof Sphere) {
    w.writeU8(SHAPE_SPHERE);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
  } else if (shape instanceof Plane) {
    w.writeU8(SHAPE_PLANE);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
  } else if (shape instanceof Cube) {
    w.writeU8(SHAPE_CUBE);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
  } else if (shape instanceof Cylinder) {
    w.writeU8(SHAPE_CYLINDER);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
    w.writeF64(shape.min);
    w.writeF64(shape.max);
    w.writeU8(shape.closed ? 1 : 0);
  } else if (shape instanceof Cone) {
    w.writeU8(SHAPE_CONE);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
    w.writeF64(shape.min);
    w.writeF64(shape.max);
    w.writeU8(shape.closed ? 1 : 0);
  } else if (shape instanceof Triangle) {
    w.writeU8(SHAPE_TRIANGLE);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
    w.writePoint(shape.vertex1);
    w.writePoint(shape.vertex2);
    w.writePoint(shape.vertex3);
  } else if (shape instanceof Group) {
    w.writeU8(SHAPE_GROUP);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
    w.writeU32(shape.children.length);
    for (let i = 0; i < shape.children.length; i++) {
      const child = shape.children[i];
      if (child === undefined) {
        throw new TypeError(`Sparse child array encountered in Group at index ${i}`);
      }
      encodeShape(w, child, images);
    }
  } else {
    w.writeU8(SHAPE_CSG);
    encodeMaterial(w, shape.material, images);
    w.writeMatrix(shape.transformation);
    w.writeU8(
      shape.operand === "union"
        ? CSG_UNION
        : shape.operand === "intersection"
          ? CSG_INTERSECTION
          : CSG_DIFFERENCE,
    );
    encodeShape(w, shape.left, images);
    encodeShape(w, shape.right, images);
  }
}

function decodeShape(r: BinaryReader, images: readonly UvImage[], depth: number): Shape {
  if (depth > MAX_SHAPE_DEPTH) {
    throw new RangeError(`Encoded shape hierarchy exceeds maximum depth (${MAX_SHAPE_DEPTH})`);
  }
  const tag = r.readU8();
  if (tag > SHAPE_CSG) {
    throw new Error(`Invalid encoded shape tag: ${tag}`);
  }
  const material = decodeMaterial(r, images);
  const transform = r.readMatrix();

  if (tag === SHAPE_SPHERE) {
    return new Sphere(material, transform);
  }
  if (tag === SHAPE_PLANE) {
    return new Plane(material, transform);
  }
  if (tag === SHAPE_CUBE) {
    return new Cube(material, transform);
  }
  if (tag === SHAPE_CYLINDER) {
    return new Cylinder({
      min: r.readF64(),
      max: r.readF64(),
      closed: r.readU8() !== 0,
      material,
      transformation: transform,
    });
  }
  if (tag === SHAPE_CONE) {
    return new Cone({
      min: r.readF64(),
      max: r.readF64(),
      closed: r.readU8() !== 0,
      material,
      transformation: transform,
    });
  }
  if (tag === SHAPE_TRIANGLE) {
    return new Triangle(r.readPoint(), r.readPoint(), r.readPoint(), material, transform);
  }
  if (tag === SHAPE_GROUP) {
    const group = new Group(material, transform);
    const count = r.readU32();
    for (let i = 0; i < count; i++) {
      group.add(decodeShape(r, images, depth + 1));
    }
    return group;
  }
  if (tag === SHAPE_CSG) {
    const opTag = r.readU8();
    let operand: CsgOperand;
    if (opTag === CSG_UNION) {
      operand = "union";
    } else if (opTag === CSG_INTERSECTION) {
      operand = "intersection";
    } else if (opTag === CSG_DIFFERENCE) {
      operand = "difference";
    } else {
      throw new Error(`Invalid encoded CSG operand tag: ${opTag}`);
    }
    const left = decodeShape(r, images, depth + 1);
    const right = decodeShape(r, images, depth + 1);
    return new ConstructiveSolidGeometry(operand, left, right, material, transform);
  }
  throw new Error(`Invalid encoded shape tag: ${tag}`);
}

export function encodeScene(camera: Camera, world: World): EncodedScene {
  const writer = new BinaryWriter();
  const images = new ImageTable();

  writer.writeU32(camera.horizontalSize);
  writer.writeU32(camera.verticalSize);
  writer.writeF64(camera.fieldOfView);
  writer.writeMatrix(camera.transformation);

  writer.writeU32(world.lights.length);
  for (let i = 0; i < world.lights.length; i++) {
    const light = world.lights[i];
    if (light === undefined) {
      throw new TypeError(`Sparse lights array encountered in World at index ${i}`);
    }
    writer.writePoint(light.position);
    writer.writeColor(light.intensity);
  }

  writer.writeU32(world.shapes.length);
  for (let i = 0; i < world.shapes.length; i++) {
    const shape = world.shapes[i];
    if (shape === undefined) {
      throw new TypeError(`Sparse shapes array encountered in World at index ${i}`);
    }
    encodeShape(writer, shape, images);
  }

  return {
    bytes: writer.finish(),
    images: images.meta,
  };
}

export function decodeScene(
  bytes: Uint8Array,
  imageMeta: readonly EncodedImageMeta[],
): { readonly camera: Camera; readonly world: World } {
  const images: UvImage[] = [];
  for (let i = 0; i < imageMeta.length; i++) {
    const asset = imageMeta[i];
    if (asset === undefined) {
      throw new TypeError(`Sparse encoded image metadata array at index ${i}`);
    }
    images.push(
      new UvImage(Number(asset.width), Number(asset.height), new Uint32Array(asset.pixelsBuffer)),
    );
  }

  const reader = new BinaryReader(bytes);
  const horizontalSize = reader.readU32();
  const verticalSize = reader.readU32();
  const fieldOfView = reader.readF64();
  const camTransform = reader.readMatrix();
  const camera = new Camera(horizontalSize, verticalSize, fieldOfView, camTransform);

  const lightCount = reader.readU32();
  const lights: Light[] = [];
  for (let i = 0; i < lightCount; i++) {
    lights.push(new Light(reader.readPoint(), reader.readColor()));
  }

  const shapeCount = reader.readU32();
  const shapes: Shape[] = [];
  for (let i = 0; i < shapeCount; i++) {
    shapes.push(decodeShape(reader, images, 0));
  }

  if (reader.remaining !== 0) {
    throw new Error(
      `Unexpected trailing data in encoded scene stream (${reader.remaining} unread bytes)`,
    );
  }

  return {
    camera,
    world: new World(lights, shapes),
  };
}
