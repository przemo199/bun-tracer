import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  Camera,
  CheckerPattern,
  Color,
  Cone,
  Cube,
  CubeMap,
  Cylinder,
  CylindricalMapping,
  GradientPattern,
  Light,
  Material,
  Matrix,
  Plane,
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
  Vector,
  World,
  rotationX,
  rotationY,
  rotationZ,
  scaling,
  shearing,
  translation,
  viewTransform,
  type ColorProvider,
  type Shape,
  type Transformation,
  type UvPattern,
} from "@bun-tracer/ray-tracer";
import {
  LineCounter,
  isAlias,
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  parseDocument,
  type Node,
  type Pair,
  type Scalar,
  type YAMLMap,
} from "yaml";
import { SceneError, type SourceLocation } from "./SceneError.ts";

export interface LoadedScene {
  readonly world: World;
  readonly camera: Camera;
}

type ShapeKind = "plane" | "sphere" | "cube" | "cylinder" | "cone";
type MappingKind = "planar" | "spherical" | "cylindrical" | "cube";

interface Triplet {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

type ColorRef =
  | { readonly kind: "named"; readonly name: string; readonly location: SourceLocation }
  | { readonly kind: "inline"; readonly color: Triplet };

interface StepDef {
  readonly name: string | null;
  readonly matrix: Transformation | null;
  readonly location: SourceLocation;
}

type MaterialRef =
  | { readonly kind: "named"; readonly name: string; readonly location: SourceLocation }
  | { readonly kind: "inline"; readonly material: MaterialDef };

interface ColorPairDef {
  readonly first: ColorRef;
  readonly second: ColorRef;
}

type UvPatternDef =
  | {
      readonly kind: "checkers";
      readonly width: number;
      readonly widthLocation: SourceLocation;
      readonly height: number;
      readonly heightLocation: SourceLocation;
      readonly colors: ColorPairDef;
      readonly location: SourceLocation;
    }
  | {
      readonly kind: "align_check";
      readonly main: ColorRef;
      readonly ul: ColorRef;
      readonly ur: ColorRef;
      readonly bl: ColorRef;
      readonly br: ColorRef;
      readonly location: SourceLocation;
    }
  | {
      readonly kind: "image";
      readonly file: string;
      readonly fileLocation: SourceLocation;
      readonly location: SourceLocation;
    };

type PatternDef =
  | {
      readonly kind: "stripes" | "gradient" | "rings" | "checkers";
      readonly colors: ColorPairDef;
      readonly transform: readonly StepDef[];
      readonly transformLocation: SourceLocation;
      readonly location: SourceLocation;
    }
  | {
      readonly kind: "map";
      readonly mapping: MappingKind;
      readonly uvPattern: UvPatternDef | null;
      readonly uvPatternLocation: SourceLocation | null;
      readonly left: UvPatternDef | null;
      readonly front: UvPatternDef | null;
      readonly right: UvPatternDef | null;
      readonly back: UvPatternDef | null;
      readonly up: UvPatternDef | null;
      readonly down: UvPatternDef | null;
      readonly firstFaceLocation: SourceLocation | null;
      readonly transform: readonly StepDef[];
      readonly transformLocation: SourceLocation;
      readonly location: SourceLocation;
    };

interface MaterialDef {
  readonly extend: string | null;
  readonly extendLocation: SourceLocation | null;
  readonly color: ColorRef | null;
  readonly pattern: PatternDef | null;
  readonly ambient: number | null;
  readonly diffuse: number | null;
  readonly specular: number | null;
  readonly shininess: number | null;
  readonly reflective: number | null;
  readonly transparency: number | null;
  readonly refractiveIndex: number | null;
  readonly castsShadow: boolean | null;
}

type DefineValue =
  | { readonly kind: "material"; readonly material: MaterialDef }
  | { readonly kind: "transform"; readonly steps: readonly StepDef[] }
  | { readonly kind: "color"; readonly color: Triplet };

interface DefineEntry {
  readonly define: string;
  readonly nameLocation: SourceLocation;
  readonly extend: string | null;
  readonly extendLocation: SourceLocation | null;
  readonly value: DefineValue;
  readonly valueLocation: SourceLocation;
  readonly location: SourceLocation;
}

interface CameraEntry {
  readonly width: number;
  readonly widthLocation: SourceLocation;
  readonly height: number;
  readonly heightLocation: SourceLocation;
  readonly fieldOfView: number;
  readonly fovLocation: SourceLocation;
  readonly from: Triplet;
  readonly to: Triplet;
  readonly up: Triplet;
  readonly location: SourceLocation;
}

interface LightEntry {
  readonly at: Triplet;
  readonly intensity: Triplet;
  readonly location: SourceLocation;
}

interface ShapeEntry {
  readonly shapeKind: ShapeKind;
  readonly material: MaterialRef | null;
  readonly transform: readonly StepDef[];
  readonly transformLocation: SourceLocation;
  readonly shadow: boolean | null;
  readonly min: number | null;
  readonly minLocation: SourceLocation | null;
  readonly max: number | null;
  readonly maxLocation: SourceLocation | null;
  readonly closed: boolean | null;
  readonly closedLocation: SourceLocation | null;
  readonly location: SourceLocation;
}

const ENTRY_DEFINE = 0;
const ENTRY_CAMERA = 1;
const ENTRY_LIGHT = 2;
const ENTRY_SHAPE = 3;

interface ParsedSceneDocument {
  readonly entryKinds: readonly number[];
  readonly entryIndices: readonly number[];
  readonly defines: readonly DefineEntry[];
  readonly cameras: readonly CameraEntry[];
  readonly lights: readonly LightEntry[];
  readonly shapes: readonly ShapeEntry[];
}

const ADD_KINDS = new Set(["camera", "light", "plane", "sphere", "cube", "cylinder", "cone"]);
const SHAPE_KINDS = new Set<string>(["plane", "sphere", "cube", "cylinder", "cone"]);
const MAPPING_KINDS = new Set<string>(["planar", "spherical", "cylindrical", "cube"]);

const DEFINE_KEYS = new Set(["define", "extend", "value"]);
const CAMERA_KEYS = new Set(["add", "width", "height", "field-of-view", "from", "to", "up"]);
const LIGHT_KEYS = new Set(["add", "at", "intensity"]);
const SHAPE_KEYS = new Set(["add", "material", "transform", "shadow", "min", "max", "closed"]);
const MATERIAL_KEYS = new Set([
  "extend",
  "color",
  "pattern",
  "ambient",
  "diffuse",
  "specular",
  "shininess",
  "reflective",
  "transparency",
  "refractive-index",
  "casts-shadow",
]);
const COLOR_PATTERN_KEYS = new Set(["type", "colors", "transform"]);
const MAP_PATTERN_KEYS = new Set([
  "type",
  "mapping",
  "uv_pattern",
  "left",
  "front",
  "right",
  "back",
  "up",
  "down",
  "transform",
]);
const UV_CHECKERS_KEYS = new Set(["type", "width", "height", "colors"]);
const UV_ALIGN_CHECK_KEYS = new Set(["type", "colors"]);
const UV_ALIGN_COLORS_KEYS = new Set(["main", "ul", "ur", "bl", "br"]);
const UV_IMAGE_KEYS = new Set(["type", "file"]);

class YamlParser {
  private readonly source: string;
  private readonly lineCounter: LineCounter;

  constructor(source: string, lineCounter: LineCounter) {
    this.source = source;
    this.lineCounter = lineCounter;
  }

  loc(node: Node | null | undefined): SourceLocation {
    if (node !== null && node !== undefined && node.range !== null && node.range !== undefined) {
      const pos = this.lineCounter.linePos(node.range[0]);
      return { line: pos.line, column: pos.col };
    }
    return { line: 1, column: 1 };
  }

  fail(node: Node | null | undefined, message: string): never {
    throw new SceneError(this.source, message, this.loc(node));
  }

  parseDocumentEntries(root: Node | null): ParsedSceneDocument {
    if (root === null || !isSeq(root)) {
      this.fail(root, "A scene file must be a YAML list of `add` or `define` entries.");
    }
    const entryKinds: number[] = [];
    const entryIndices: number[] = [];
    const defines: DefineEntry[] = [];
    const cameras: CameraEntry[] = [];
    const lights: LightEntry[] = [];
    const shapes: ShapeEntry[] = [];
    for (const item of root.items) {
      if (!isNode(item)) {
        this.fail(root, "A scene entry must be a mapping with `add` or `define`.");
      }
      this.parseEntryInto(item, entryKinds, entryIndices, defines, cameras, lights, shapes);
    }
    return { entryKinds, entryIndices, defines, cameras, lights, shapes };
  }

  private mapEntries(
    map: YAMLMap,
    allowedKeys: ReadonlySet<string>,
  ): Map<string, Pair<Node, Node | null>> {
    const result = new Map<string, Pair<Node, Node | null>>();
    for (const pair of map.items) {
      if (!isPair(pair) || !isScalar(pair.key)) {
        this.fail(map, "Expected string keys in mapping.");
      }
      const keyName = String(pair.key.value);
      if (!allowedKeys.has(keyName)) {
        this.fail(pair.key, `Unknown key \`${keyName}\`.`);
      }
      if (result.has(keyName)) {
        this.fail(pair.key, `Duplicate key \`${keyName}\`.`);
      }
      result.set(keyName, pair as Pair<Node, Node | null>);
    }
    return result;
  }

  private getMapKey(map: YAMLMap, key: string): Pair<Node, Node | null> | undefined {
    for (const pair of map.items) {
      if (isPair(pair) && isScalar(pair.key) && String(pair.key.value) === key) {
        return pair as Pair<Node, Node | null>;
      }
    }
    return undefined;
  }

  private checkNotAlias(node: Node): void {
    if (isAlias(node)) {
      this.fail(
        node,
        "YAML aliases (`*anchor`) are not supported; use `define` and named references instead.",
      );
    }
  }

  private requireField(
    fields: Map<string, Pair<Node, Node | null>>,
    key: string,
    owner: Node,
  ): Node {
    const pair = fields.get(key);
    if (pair === undefined || pair.value === null || !isNode(pair.value)) {
      this.fail(owner, `Missing required key \`${key}\`.`);
    }
    this.checkNotAlias(pair.value);
    if (isScalar(pair.value) && pair.value.value === null) {
      this.fail(pair.value, `Missing required value for key \`${key}\`.`);
    }
    return pair.value;
  }

  private optionalField(fields: Map<string, Pair<Node, Node | null>>, key: string): Node | null {
    const pair = fields.get(key);
    if (pair === undefined || pair.value === null || !isNode(pair.value)) {
      return null;
    }
    this.checkNotAlias(pair.value);
    if (isScalar(pair.value) && pair.value.value === null) {
      return null;
    }
    return pair.value;
  }

  private readString(node: Node, description: string): string {
    this.checkNotAlias(node);
    if (!isScalar(node) || typeof node.value !== "string") {
      this.fail(node, `Expected ${description}.`);
    }
    return String(node.value);
  }

  private readNumber(node: Node, description: string): number {
    this.checkNotAlias(node);
    if (!isScalar(node) || typeof node.value !== "number" || !Number.isFinite(node.value)) {
      this.fail(node, `Expected a number for ${description}.`);
    }
    return Number(node.value);
  }

  private readNonNegativeNumber(node: Node, description: string): number {
    const value = this.readNumber(node, description);
    if (value < 0.0) {
      this.fail(node, `Expected a non-negative number for ${description}.`);
    }
    return value;
  }

  private readPositiveNumber(node: Node, description: string): number {
    const value = this.readNumber(node, description);
    if (value <= 0.0) {
      this.fail(node, `Expected a positive number for ${description}.`);
    }
    return value;
  }

  private readInt(node: Node, description: string): number {
    const value = this.readNumber(node, description);
    if (!Number.isInteger(value) || value < -0x80000000 || value > 0x7fffffff) {
      this.fail(node, `Expected a 32-bit integer for ${description}.`);
    }
    return Math.trunc(value);
  }

  private readBoolean(node: Node, description: string): boolean {
    this.checkNotAlias(node);
    if (!isScalar(node) || typeof node.value !== "boolean") {
      this.fail(node, `Expected a boolean for ${description}.`);
    }
    return Boolean(node.value);
  }

  private readTriplet(node: Node): Triplet {
    this.checkNotAlias(node);
    if (!isSeq(node) || node.items.length !== 3) {
      this.fail(node, "Expected [x, y, z].");
    }
    const items = node.items;
    const xNode = items[0];
    const yNode = items[1];
    const zNode = items[2];
    if (!isNode(xNode) || !isNode(yNode) || !isNode(zNode)) {
      this.fail(node, "Expected [x, y, z].");
    }
    return {
      x: this.readNumber(xNode, "[x, y, z]"),
      y: this.readNumber(yNode, "[x, y, z]"),
      z: this.readNumber(zNode, "[x, y, z]"),
    };
  }

  private readColorRef(node: Node): ColorRef {
    if (isScalar(node)) {
      if (typeof node.value !== "string") {
        this.fail(node, "Expected a defined color name or [r, g, b].");
      }
      return { kind: "named", name: String(node.value), location: this.loc(node) };
    }
    return { kind: "inline", color: this.readTriplet(node) };
  }

  private readColorPair(node: Node): ColorPairDef {
    if (!isSeq(node) || node.items.length !== 2) {
      this.fail(node, "Expected two colors, each a defined name or [r, g, b].");
    }
    const first = node.items[0];
    const second = node.items[1];
    if (!isNode(first) || !isNode(second)) {
      this.fail(node, "Expected two colors, each a defined name or [r, g, b].");
    }
    return {
      first: this.readColorRef(first),
      second: this.readColorRef(second),
    };
  }

  private readTransformSteps(node: Node): readonly StepDef[] {
    if (!isSeq(node)) {
      this.fail(node, "Expected a list of transform steps.");
    }
    const steps: StepDef[] = [];
    for (const item of node.items) {
      if (!isNode(item)) {
        this.fail(node, "Expected a transform step.");
      }
      steps.push(this.readStep(item));
    }
    return steps;
  }

  private readStep(node: Node): StepDef {
    if (isScalar(node)) {
      if (typeof node.value !== "string") {
        this.fail(node, "Expected a defined transform name or transform operation.");
      }
      return { name: String(node.value), matrix: null, location: this.loc(node) };
    }
    return { name: null, matrix: this.readOperation(node), location: this.loc(node) };
  }

  private readOperation(node: Node): Transformation {
    const usage =
      "[scale|translate, x, y, z], [rotate-x|rotate-y|rotate-z, radians], or [shear, xy, xz, yx, yz, zx, zy]";
    this.checkNotAlias(node);
    if (!isSeq(node) || node.items.length === 0) {
      this.fail(node, `Expected a transform operation: ${usage}.`);
    }
    const head = node.items[0];
    if (!isNode(head) || !isScalar(head) || typeof head.value !== "string") {
      this.fail(node, `Expected a transform operation: ${usage}.`);
    }
    const name = head.value;
    let matrix: Transformation;
    if (name === "scale" || name === "translate") {
      if (node.items.length !== 4) {
        this.fail(node, `Expected [${name}, x, y, z].`);
      }
      const n1 = node.items[1];
      const n2 = node.items[2];
      const n3 = node.items[3];
      if (!isNode(n1) || !isNode(n2) || !isNode(n3)) {
        this.fail(node, `Expected [${name}, x, y, z].`);
      }
      const x = this.readNumber(n1, `[${name}, x, y, z]`);
      const y = this.readNumber(n2, `[${name}, x, y, z]`);
      const z = this.readNumber(n3, `[${name}, x, y, z]`);
      matrix = name === "scale" ? scaling(x, y, z) : translation(x, y, z);
    } else if (name === "rotate-x" || name === "rotate-y" || name === "rotate-z") {
      if (node.items.length !== 2) {
        this.fail(node, `Expected [${name}, radians].`);
      }
      const angleNode = node.items[1];
      if (!isNode(angleNode)) {
        this.fail(node, `Expected [${name}, radians].`);
      }
      const radians = this.readNumber(angleNode, `[${name}, radians]`);
      matrix =
        name === "rotate-x"
          ? rotationX(radians)
          : name === "rotate-y"
            ? rotationY(radians)
            : rotationZ(radians);
    } else if (name === "shear") {
      if (node.items.length !== 7) {
        this.fail(node, "Expected [shear, xy, xz, yx, yz, zx, zy].");
      }
      const s1 = node.items[1];
      const s2 = node.items[2];
      const s3 = node.items[3];
      const s4 = node.items[4];
      const s5 = node.items[5];
      const s6 = node.items[6];
      if (!isNode(s1) || !isNode(s2) || !isNode(s3) || !isNode(s4) || !isNode(s5) || !isNode(s6)) {
        this.fail(node, "Expected [shear, xy, xz, yx, yz, zx, zy].");
      }
      matrix = shearing(
        this.readNumber(s1, "[shear, xy, xz, yx, yz, zx, zy]"),
        this.readNumber(s2, "[shear, xy, xz, yx, yz, zx, zy]"),
        this.readNumber(s3, "[shear, xy, xz, yx, yz, zx, zy]"),
        this.readNumber(s4, "[shear, xy, xz, yx, yz, zx, zy]"),
        this.readNumber(s5, "[shear, xy, xz, yx, yz, zx, zy]"),
        this.readNumber(s6, "[shear, xy, xz, yx, yz, zx, zy]"),
      );
    } else {
      this.fail(head, `Unknown transform operation \`${name}\`; expected ${usage}.`);
    }

    if (!matrix.isInvertible()) {
      this.fail(node, `Transform \`${name}\` is not invertible (is something scaled by 0?).`);
    }
    return matrix;
  }

  private parseEntryInto(
    node: Node,
    entryKinds: number[],
    entryIndices: number[],
    defines: DefineEntry[],
    cameras: CameraEntry[],
    lights: LightEntry[],
    shapes: ShapeEntry[],
  ): void {
    this.checkNotAlias(node);
    if (!isMap(node)) {
      this.fail(node, "A scene entry must be a mapping with `add` or `define`.");
    }
    const definePair = this.getMapKey(node, "define");
    if (definePair !== undefined) {
      entryKinds.push(ENTRY_DEFINE);
      entryIndices.push(defines.length);
      defines.push(this.parseDefineEntry(node));
      return;
    }
    const addPair = this.getMapKey(node, "add");
    if (addPair === undefined) {
      this.fail(node, "A scene entry needs an `add` or a `define` key.");
    }
    const kindNode = addPair.value;
    if (kindNode !== null && isNode(kindNode)) {
      this.checkNotAlias(kindNode);
    }
    if (kindNode === null || !isScalar(kindNode) || typeof kindNode.value !== "string") {
      this.fail(kindNode ?? addPair.key, "Expected a string kind for `add`.");
    }
    const kind = String(kindNode.value);
    if (!ADD_KINDS.has(kind)) {
      this.fail(
        kindNode,
        `Unknown \`add: ${kind}\`. Known kinds are: ${Array.from(ADD_KINDS).join(", ")}`,
      );
    }
    if (kind === "camera") {
      entryKinds.push(ENTRY_CAMERA);
      entryIndices.push(cameras.length);
      cameras.push(this.parseCameraEntry(node));
      return;
    }
    if (kind === "light") {
      entryKinds.push(ENTRY_LIGHT);
      entryIndices.push(lights.length);
      lights.push(this.parseLightEntry(node));
      return;
    }
    entryKinds.push(ENTRY_SHAPE);
    entryIndices.push(shapes.length);
    shapes.push(this.parseShapeEntry(node, kind as ShapeKind));
  }

  private parseDefineEntry(map: YAMLMap): DefineEntry {
    const fields = this.mapEntries(map, DEFINE_KEYS);
    const nameNode = this.requireField(fields, "define", map);
    const name = this.readString(nameNode, "a definition name");
    const extendNode = this.optionalField(fields, "extend");
    const extend = extendNode !== null ? this.readString(extendNode, "a material name") : null;
    const extendLocation = extendNode !== null ? this.loc(extendNode) : null;
    const valueNode = this.requireField(fields, "value", map);
    const value = this.parseDefineValue(valueNode);

    return {
      define: name,
      nameLocation: this.loc(nameNode),
      extend,
      extendLocation,
      value,
      valueLocation: this.loc(valueNode),
      location: this.loc(map),
    };
  }

  private isNumericScalar(item: unknown): item is Scalar<number> {
    return isNode(item) && isScalar(item) && typeof item.value === "number";
  }

  private parseDefineValue(node: Node): DefineValue {
    this.checkNotAlias(node);
    if (isMap(node)) {
      return { kind: "material", material: this.parseMaterialDef(node) };
    }
    if (isSeq(node)) {
      const items = node.items;
      for (const item of items) {
        if (isNode(item)) {
          this.checkNotAlias(item);
        }
      }
      if (items.length > 0 && items.every((item) => this.isNumericScalar(item))) {
        return { kind: "color", color: this.readTriplet(node) };
      }
      if (items.every((item) => !this.isNumericScalar(item))) {
        return { kind: "transform", steps: this.readTransformSteps(node) };
      }
    }
    this.fail(
      node,
      "Expected a material (a mapping), a transform (a list of steps) or a color [r, g, b].",
    );
  }

  private parseCameraEntry(map: YAMLMap): CameraEntry {
    const fields = this.mapEntries(map, CAMERA_KEYS);
    const widthNode = this.requireField(fields, "width", map);
    const heightNode = this.requireField(fields, "height", map);
    const fovNode = this.requireField(fields, "field-of-view", map);
    return {
      width: this.readInt(widthNode, "`width`"),
      widthLocation: this.loc(widthNode),
      height: this.readInt(heightNode, "`height`"),
      heightLocation: this.loc(heightNode),
      fieldOfView: this.readNumber(fovNode, "`field-of-view`"),
      fovLocation: this.loc(fovNode),
      from: this.readTriplet(this.requireField(fields, "from", map)),
      to: this.readTriplet(this.requireField(fields, "to", map)),
      up: this.readTriplet(this.requireField(fields, "up", map)),
      location: this.loc(map),
    };
  }

  private parseLightEntry(map: YAMLMap): LightEntry {
    const fields = this.mapEntries(map, LIGHT_KEYS);
    return {
      at: this.readTriplet(this.requireField(fields, "at", map)),
      intensity: this.readTriplet(this.requireField(fields, "intensity", map)),
      location: this.loc(map),
    };
  }

  private parseShapeEntry(map: YAMLMap, shapeKind: ShapeKind): ShapeEntry {
    if (!SHAPE_KINDS.has(shapeKind)) {
      this.fail(map, `Unknown shape kind \`${shapeKind}\`.`);
    }
    const fields = this.mapEntries(map, SHAPE_KEYS);
    const materialNode = this.optionalField(fields, "material");
    let material: MaterialRef | null = null;
    if (materialNode !== null) {
      if (isScalar(materialNode)) {
        material = {
          kind: "named",
          name: this.readString(materialNode, "a material name"),
          location: this.loc(materialNode),
        };
      } else if (isMap(materialNode)) {
        material = { kind: "inline", material: this.parseMaterialDef(materialNode) };
      } else {
        this.fail(materialNode, "Expected a material name or mapping.");
      }
    }

    const transformNode = this.optionalField(fields, "transform");
    const transform = transformNode !== null ? this.readTransformSteps(transformNode) : [];
    const shadowNode = this.optionalField(fields, "shadow");
    const minNode = this.optionalField(fields, "min");
    const maxNode = this.optionalField(fields, "max");
    const closedNode = this.optionalField(fields, "closed");

    return {
      shapeKind,
      material,
      transform,
      transformLocation: transformNode !== null ? this.loc(transformNode) : this.loc(map),
      shadow: shadowNode !== null ? this.readBoolean(shadowNode, "`shadow`") : null,
      min: minNode !== null ? this.readNumber(minNode, "`min`") : null,
      minLocation: minNode !== null ? this.loc(minNode) : null,
      max: maxNode !== null ? this.readNumber(maxNode, "`max`") : null,
      maxLocation: maxNode !== null ? this.loc(maxNode) : null,
      closed: closedNode !== null ? this.readBoolean(closedNode, "`closed`") : null,
      closedLocation: closedNode !== null ? this.loc(closedNode) : null,
      location: this.loc(map),
    };
  }

  private parseMaterialDef(map: YAMLMap): MaterialDef {
    const fields = this.mapEntries(map, MATERIAL_KEYS);
    const extendNode = this.optionalField(fields, "extend");
    const colorNode = this.optionalField(fields, "color");
    const patternNode = this.optionalField(fields, "pattern");
    const ambientNode = this.optionalField(fields, "ambient");
    const diffuseNode = this.optionalField(fields, "diffuse");
    const specularNode = this.optionalField(fields, "specular");
    const shininessNode = this.optionalField(fields, "shininess");
    const reflectiveNode = this.optionalField(fields, "reflective");
    const transparencyNode = this.optionalField(fields, "transparency");
    const refractiveNode = this.optionalField(fields, "refractive-index");
    const castsShadowNode = this.optionalField(fields, "casts-shadow");

    return {
      extend: extendNode !== null ? this.readString(extendNode, "a material name") : null,
      extendLocation: extendNode !== null ? this.loc(extendNode) : null,
      color: colorNode !== null ? this.readColorRef(colorNode) : null,
      pattern: patternNode !== null ? this.parsePatternDef(patternNode) : null,
      ambient: ambientNode !== null ? this.readNonNegativeNumber(ambientNode, "`ambient`") : null,
      diffuse: diffuseNode !== null ? this.readNonNegativeNumber(diffuseNode, "`diffuse`") : null,
      specular:
        specularNode !== null ? this.readNonNegativeNumber(specularNode, "`specular`") : null,
      shininess:
        shininessNode !== null ? this.readNonNegativeNumber(shininessNode, "`shininess`") : null,
      reflective:
        reflectiveNode !== null ? this.readNonNegativeNumber(reflectiveNode, "`reflective`") : null,
      transparency:
        transparencyNode !== null
          ? this.readNonNegativeNumber(transparencyNode, "`transparency`")
          : null,
      refractiveIndex:
        refractiveNode !== null
          ? this.readPositiveNumber(refractiveNode, "`refractive-index`")
          : null,
      castsShadow:
        castsShadowNode !== null ? this.readBoolean(castsShadowNode, "`casts-shadow`") : null,
    };
  }

  private parsePatternDef(node: Node): PatternDef {
    this.checkNotAlias(node);
    if (!isMap(node)) {
      this.fail(node, "Expected a pattern mapping with `type`.");
    }
    const typePair = this.getMapKey(node, "type");
    if (typePair === undefined || typePair.value === null || !isNode(typePair.value)) {
      this.fail(node, "A pattern requires a `type` key.");
    }
    const type = this.readString(typePair.value, "pattern `type`");

    if (type === "stripes" || type === "gradient" || type === "rings" || type === "checkers") {
      const fields = this.mapEntries(node, COLOR_PATTERN_KEYS);
      const colors = this.readColorPair(this.requireField(fields, "colors", node));
      const transformNode = this.optionalField(fields, "transform");
      const transform = transformNode !== null ? this.readTransformSteps(transformNode) : [];
      return {
        kind: type,
        colors,
        transform,
        transformLocation: transformNode !== null ? this.loc(transformNode) : this.loc(node),
        location: this.loc(node),
      };
    }

    if (type === "map") {
      const fields = this.mapEntries(node, MAP_PATTERN_KEYS);
      const mappingNode = this.requireField(fields, "mapping", node);
      const mappingStr = this.readString(mappingNode, "texture `mapping`");
      if (!MAPPING_KINDS.has(mappingStr)) {
        this.fail(
          mappingNode,
          `Unknown mapping \`${mappingStr}\`. Expected one of: planar, spherical, cylindrical, cube.`,
        );
      }
      const uvNode = this.optionalField(fields, "uv_pattern");
      const leftNode = this.optionalField(fields, "left");
      const frontNode = this.optionalField(fields, "front");
      const rightNode = this.optionalField(fields, "right");
      const backNode = this.optionalField(fields, "back");
      const upNode = this.optionalField(fields, "up");
      const downNode = this.optionalField(fields, "down");
      const transformNode = this.optionalField(fields, "transform");
      const firstFaceNode = leftNode ?? frontNode ?? rightNode ?? backNode ?? upNode ?? downNode;
      return {
        kind: "map",
        mapping: mappingStr as MappingKind,
        uvPattern: uvNode !== null ? this.parseUvPatternDef(uvNode) : null,
        uvPatternLocation: uvNode !== null ? this.loc(uvNode) : null,
        left: leftNode !== null ? this.parseUvPatternDef(leftNode) : null,
        front: frontNode !== null ? this.parseUvPatternDef(frontNode) : null,
        right: rightNode !== null ? this.parseUvPatternDef(rightNode) : null,
        back: backNode !== null ? this.parseUvPatternDef(backNode) : null,
        up: upNode !== null ? this.parseUvPatternDef(upNode) : null,
        down: downNode !== null ? this.parseUvPatternDef(downNode) : null,
        firstFaceLocation: firstFaceNode !== null ? this.loc(firstFaceNode) : null,
        transform: transformNode !== null ? this.readTransformSteps(transformNode) : [],
        transformLocation: transformNode !== null ? this.loc(transformNode) : this.loc(node),
        location: this.loc(node),
      };
    }

    this.fail(
      typePair.value,
      `Unknown pattern type \`${type}\`. Expected stripes, gradient, rings, checkers, or map.`,
    );
  }

  private parseUvPatternDef(node: Node): UvPatternDef {
    this.checkNotAlias(node);
    if (!isMap(node)) {
      this.fail(node, "Expected a UV pattern mapping with `type`.");
    }
    const typePair = this.getMapKey(node, "type");
    if (typePair === undefined || typePair.value === null || !isNode(typePair.value)) {
      this.fail(node, "A UV pattern requires a `type` key.");
    }
    const type = this.readString(typePair.value, "UV pattern `type`");

    if (type === "checkers") {
      const fields = this.mapEntries(node, UV_CHECKERS_KEYS);
      const widthNode = this.requireField(fields, "width", node);
      const heightNode = this.requireField(fields, "height", node);
      return {
        kind: "checkers",
        width: this.readInt(widthNode, "`width`"),
        widthLocation: this.loc(widthNode),
        height: this.readInt(heightNode, "`height`"),
        heightLocation: this.loc(heightNode),
        colors: this.readColorPair(this.requireField(fields, "colors", node)),
        location: this.loc(node),
      };
    }

    if (type === "align_check") {
      const fields = this.mapEntries(node, UV_ALIGN_CHECK_KEYS);
      const colorsNode = this.requireField(fields, "colors", node);
      if (!isMap(colorsNode)) {
        this.fail(colorsNode, "Expected a mapping with keys `main`, `ul`, `ur`, `bl`, `br`.");
      }
      const colorFields = this.mapEntries(colorsNode, UV_ALIGN_COLORS_KEYS);
      return {
        kind: "align_check",
        main: this.readColorRef(this.requireField(colorFields, "main", colorsNode)),
        ul: this.readColorRef(this.requireField(colorFields, "ul", colorsNode)),
        ur: this.readColorRef(this.requireField(colorFields, "ur", colorsNode)),
        bl: this.readColorRef(this.requireField(colorFields, "bl", colorsNode)),
        br: this.readColorRef(this.requireField(colorFields, "br", colorsNode)),
        location: this.loc(node),
      };
    }

    if (type === "image") {
      const fields = this.mapEntries(node, UV_IMAGE_KEYS);
      const fileNode = this.requireField(fields, "file", node);
      return {
        kind: "image",
        file: this.readString(fileNode, "a texture image file path"),
        fileLocation: this.loc(fileNode),
        location: this.loc(node),
      };
    }

    this.fail(
      typePair.value,
      `Unknown UV pattern type \`${type}\`. Expected checkers, align_check, or image.`,
    );
  }
}

function layerMaterial(overlay: MaterialDef, base: MaterialDef): MaterialDef {
  return {
    extend: null,
    extendLocation: null,
    color: overlay.color ?? base.color,
    pattern: overlay.pattern ?? base.pattern,
    ambient: overlay.ambient ?? base.ambient,
    diffuse: overlay.diffuse ?? base.diffuse,
    specular: overlay.specular ?? base.specular,
    shininess: overlay.shininess ?? base.shininess,
    reflective: overlay.reflective ?? base.reflective,
    transparency: overlay.transparency ?? base.transparency,
    refractiveIndex: overlay.refractiveIndex ?? base.refractiveIndex,
    castsShadow: overlay.castsShadow ?? base.castsShadow,
  };
}

class SceneResolver {
  private readonly source: string;
  private readonly baseDirectory: string;
  private readonly definedNames = new Set<string>();
  private readonly colors = new Map<string, Color>();
  private readonly materials = new Map<string, MaterialDef>();
  private readonly resolvedMaterials = new Map<string, Material>();
  private readonly transforms = new Map<string, Transformation>();
  private readonly images = new Map<string, UvImage>();

  constructor(source: string, baseDirectory: string) {
    this.source = source;
    this.baseDirectory = baseDirectory;
  }

  build(doc: ParsedSceneDocument): LoadedScene {
    let camera: Camera | null = null;
    const lights: Light[] = [];
    const shapes: Shape[] = [];
    const totalEntries = doc.entryKinds.length;

    for (let i = 0; i < totalEntries; i++) {
      const kind = doc.entryKinds[i];
      const idx = doc.entryIndices[i] ?? 0;
      if (kind === ENTRY_DEFINE) {
        const entry = doc.defines[idx];
        if (entry !== undefined) {
          this.define(entry);
        }
      } else if (kind === ENTRY_CAMERA) {
        const camEntry = doc.cameras[idx];
        if (camEntry !== undefined) {
          if (camera !== null) {
            this.fail(camEntry.location, "the scene has more than one camera");
          }
          camera = this.resolveCamera(camEntry);
        }
      } else if (kind === ENTRY_LIGHT) {
        const lightEntry = doc.lights[idx];
        if (lightEntry !== undefined) {
          lights.push(
            new Light(
              new Point(Number(lightEntry.at.x), Number(lightEntry.at.y), Number(lightEntry.at.z)),
              new Color(
                Number(lightEntry.intensity.x),
                Number(lightEntry.intensity.y),
                Number(lightEntry.intensity.z),
              ),
            ),
          );
        }
      } else if (kind === ENTRY_SHAPE) {
        const shapeEntry = doc.shapes[idx];
        if (shapeEntry !== undefined) {
          shapes.push(this.resolveShape(shapeEntry));
        }
      }
    }

    if (camera === null) {
      throw new SceneError(this.source, "the scene has no camera");
    }

    return {
      world: new World(lights, shapes),
      camera,
    };
  }

  private define(entry: DefineEntry): void {
    const { define: name, value } = entry;
    if (this.definedNames.has(name)) {
      this.fail(entry.nameLocation, `duplicate definition \`${name}\``);
    }
    if (entry.extend !== null && value.kind !== "material") {
      this.fail(
        entry.extendLocation ?? entry.location,
        `\`${name}\`: only materials can use \`extend\``,
      );
    }

    switch (value.kind) {
      case "material": {
        if (entry.extend !== null && value.material.extend !== null) {
          this.fail(
            value.material.extendLocation ?? entry.extendLocation ?? entry.location,
            `\`${name}\`: specify \`extend\` either on \`define\` or inside \`value\`, not both`,
          );
        }
        const extendName = value.material.extend ?? entry.extend;
        const extendLoc = value.material.extendLocation ?? entry.extendLocation ?? entry.location;
        if (extendName === name) {
          this.fail(extendLoc, `\`${name}\`: a material cannot extend itself`);
        }
        const withExtend: MaterialDef = {
          ...value.material,
          extend: extendName,
          extendLocation: extendLoc,
        };
        const flattened = this.flattenMaterial(withExtend, entry.location);
        const resolved = this.buildMaterial(flattened);
        this.materials.set(name, flattened);
        this.resolvedMaterials.set(name, resolved);
        break;
      }
      case "transform":
        this.transforms.set(name, this.resolveTransform(value.steps, entry.valueLocation));
        break;
      case "color":
        this.colors.set(
          name,
          new Color(Number(value.color.x), Number(value.color.y), Number(value.color.z)),
        );
        break;
    }
    this.definedNames.add(name);
  }

  private resolveCamera(entry: CameraEntry): Camera {
    const width = Number(entry.width);
    const height = Number(entry.height);
    const fieldOfView = Number(entry.fieldOfView);
    if (width <= 0) {
      this.fail(entry.widthLocation, "camera: `width` must be positive");
    }
    if (height <= 0) {
      this.fail(entry.heightLocation, "camera: `height` must be positive");
    }
    if (fieldOfView <= 0.0 || fieldOfView >= Math.PI) {
      this.fail(entry.fovLocation, "camera: `field-of-view` must be between 0 and π radians");
    }
    const view = viewTransform(
      new Point(Number(entry.from.x), Number(entry.from.y), Number(entry.from.z)),
      new Point(Number(entry.to.x), Number(entry.to.y), Number(entry.to.z)),
      new Vector(Number(entry.up.x), Number(entry.up.y), Number(entry.up.z)),
    );
    if (!view.isInvertible()) {
      this.fail(
        entry.location,
        "camera: `from` must differ from `to`, and `up` must not point along the view direction",
      );
    }
    return new Camera(width, height, fieldOfView, view);
  }

  private resolveShape(entry: ShapeEntry): Shape {
    let material =
      entry.material !== null
        ? this.resolveMaterialRef(entry.material, entry.location)
        : Material.DEFAULT;
    if (entry.shadow !== null) {
      material = material.with({ castsShadow: Boolean(entry.shadow) });
    }
    const transform = this.resolveTransform(entry.transform, entry.transformLocation);
    const isCapped = entry.shapeKind === "cylinder" || entry.shapeKind === "cone";
    if (!isCapped) {
      const badLoc = entry.minLocation ?? entry.maxLocation ?? entry.closedLocation;
      if (badLoc !== null) {
        this.fail(badLoc, "`min`, `max` and `closed` only apply to cylinders and cones");
      }
    } else {
      if (entry.min !== null && entry.max !== null && Number(entry.min) > Number(entry.max)) {
        this.fail(
          entry.maxLocation ?? entry.minLocation ?? entry.location,
          `\`min\` (${entry.min}) must be <= \`max\` (${entry.max})`,
        );
      }
      if (entry.closed === true && entry.min === null && entry.max === null) {
        this.fail(
          entry.closedLocation ?? entry.location,
          "`closed: true` requires finite `min` and/or `max` bounds",
        );
      }
    }

    switch (entry.shapeKind) {
      case "plane":
        return new Plane(material, transform);
      case "sphere":
        return new Sphere(material, transform);
      case "cube":
        return new Cube(material, transform);
      case "cylinder":
        return new Cylinder({
          material,
          transformation: transform,
          min: entry.min !== null ? Number(entry.min) : Number.NEGATIVE_INFINITY,
          max: entry.max !== null ? Number(entry.max) : Number.POSITIVE_INFINITY,
          closed: entry.closed === true,
        });
      case "cone":
        return new Cone({
          material,
          transformation: transform,
          min: entry.min !== null ? Number(entry.min) : Number.NEGATIVE_INFINITY,
          max: entry.max !== null ? Number(entry.max) : Number.POSITIVE_INFINITY,
          closed: entry.closed === true,
        });
    }
  }

  private flattenMaterial(definition: MaterialDef, fallbackLoc: SourceLocation): MaterialDef {
    if (definition.extend === null) {
      return definition;
    }
    const base = this.materials.get(definition.extend);
    if (base === undefined) {
      this.fail(
        definition.extendLocation ?? fallbackLoc,
        `undefined material \`${definition.extend}\``,
      );
    }
    return layerMaterial(definition, base);
  }

  private buildMaterial(def: MaterialDef): Material {
    const base = Material.DEFAULT;
    return new Material({
      color: def.color !== null ? this.resolveColor(def.color) : base.color,
      ambient: def.ambient !== null ? Number(def.ambient) : base.ambient,
      diffuse: def.diffuse !== null ? Number(def.diffuse) : base.diffuse,
      specular: def.specular !== null ? Number(def.specular) : base.specular,
      shininess: def.shininess !== null ? Number(def.shininess) : base.shininess,
      reflectiveness: def.reflective !== null ? Number(def.reflective) : base.reflectiveness,
      refractiveIndex:
        def.refractiveIndex !== null ? Number(def.refractiveIndex) : base.refractiveIndex,
      transparency: def.transparency !== null ? Number(def.transparency) : base.transparency,
      castsShadow: def.castsShadow !== null ? Boolean(def.castsShadow) : base.castsShadow,
      colorProvider: def.pattern !== null ? this.resolvePattern(def.pattern) : null,
    });
  }

  private resolveMaterialRef(reference: MaterialRef, fallbackLoc: SourceLocation): Material {
    if (reference.kind === "named") {
      const found = this.resolvedMaterials.get(reference.name);
      if (found === undefined) {
        this.fail(reference.location, `undefined material \`${reference.name}\``);
      }
      return found;
    }
    const def = this.flattenMaterial(reference.material, fallbackLoc);
    return this.buildMaterial(def);
  }

  private resolvePattern(def: PatternDef): ColorProvider {
    const transform = this.resolveTransform(def.transform, def.transformLocation);
    switch (def.kind) {
      case "stripes":
        return new StripePattern(
          this.resolveColor(def.colors.first),
          this.resolveColor(def.colors.second),
          transform,
        );
      case "gradient":
        return new GradientPattern(
          this.resolveColor(def.colors.first),
          this.resolveColor(def.colors.second),
          transform,
        );
      case "rings":
        return new RingPattern(
          this.resolveColor(def.colors.first),
          this.resolveColor(def.colors.second),
          transform,
        );
      case "checkers":
        return new CheckerPattern(
          this.resolveColor(def.colors.first),
          this.resolveColor(def.colors.second),
          transform,
        );
      case "map": {
        if (def.mapping === "cube") {
          if (def.uvPattern !== null) {
            this.fail(
              def.uvPatternLocation ?? def.location,
              "a cube map takes one pattern per face (`left`, `front`, `right`, `back`, `up`, `down`) instead of `uv_pattern`",
            );
          }
          const resolveFace = (name: string, face: UvPatternDef | null): UvPattern => {
            if (face === null) {
              this.fail(def.location, `cube map: missing the \`${name}\` face`);
            }
            return this.resolveUvPattern(face);
          };
          return new CubeMap(
            {
              left: resolveFace("left", def.left),
              front: resolveFace("front", def.front),
              right: resolveFace("right", def.right),
              back: resolveFace("back", def.back),
              up: resolveFace("up", def.up),
              down: resolveFace("down", def.down),
            },
            transform,
          );
        }

        if (def.firstFaceLocation !== null) {
          this.fail(
            def.firstFaceLocation,
            "`left`, `front`, `right`, `back`, `up` and `down` only apply to `mapping: cube`",
          );
        }
        if (def.uvPattern === null) {
          this.fail(def.location, "a texture map needs a `uv_pattern`");
        }
        const mapping =
          def.mapping === "planar"
            ? PlanarMapping.INSTANCE
            : def.mapping === "spherical"
              ? SphericalMapping.INSTANCE
              : CylindricalMapping.INSTANCE;
        return new TextureMap(this.resolveUvPattern(def.uvPattern), mapping, transform);
      }
    }
  }

  private resolveUvPattern(def: UvPatternDef): UvPattern {
    switch (def.kind) {
      case "checkers": {
        const width = Number(def.width);
        const height = Number(def.height);
        if (width <= 0) {
          this.fail(def.widthLocation, "checkers need a positive `width`");
        }
        if (height <= 0) {
          this.fail(def.heightLocation, "checkers need a positive `height`");
        }
        return new UvCheckers(
          width,
          height,
          this.resolveColor(def.colors.first),
          this.resolveColor(def.colors.second),
        );
      }
      case "align_check":
        return new UvAlignCheck(
          this.resolveColor(def.main),
          this.resolveColor(def.ul),
          this.resolveColor(def.ur),
          this.resolveColor(def.bl),
          this.resolveColor(def.br),
        );
      case "image":
        return this.loadImage(def.file, def.fileLocation);
    }
  }

  private loadImage(relativePath: string, location: SourceLocation): UvImage {
    const resolvedPath = resolve(this.baseDirectory, relativePath);
    const cached = this.images.get(resolvedPath);
    if (cached !== undefined) {
      return cached;
    }

    if (!existsSync(resolvedPath)) {
      this.fail(location, `cannot load texture ${resolvedPath}: no such file`);
    }

    try {
      const image = UvImage.loadSync(resolvedPath);
      this.images.set(resolvedPath, image);
      return image;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.fail(location, `cannot load texture ${resolvedPath}: ${msg}`);
    }
  }

  private resolveColor(ref: ColorRef): Color {
    if (ref.kind === "named") {
      const found = this.colors.get(ref.name);
      if (found === undefined) {
        this.fail(ref.location, `undefined color \`${ref.name}\``);
      }
      return found;
    }
    return new Color(Number(ref.color.x), Number(ref.color.y), Number(ref.color.z));
  }

  private resolveTransform(steps: readonly StepDef[], location: SourceLocation): Transformation {
    let result = Matrix.IDENTITY;
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (step === undefined) {
        continue;
      }
      let matrix: Transformation;
      if (step.name !== null) {
        const found = this.transforms.get(step.name);
        if (found === undefined) {
          this.fail(step.location, `undefined transform \`${step.name}\``);
        }
        matrix = found;
      } else if (step.matrix !== null) {
        matrix = step.matrix;
      } else {
        continue;
      }
      result = matrix.mul(result);
    }
    if (!result.isInvertible()) {
      this.fail(location, "composed transform is not invertible");
    }
    return result;
  }

  private fail(location: SourceLocation, message: string): never {
    throw new SceneError(this.source, message, location);
  }
}

export function parseScene(yamlText: string, source: string, baseDirectory: string): LoadedScene {
  const lineCounter = new LineCounter();
  const doc = parseDocument(yamlText, { lineCounter, prettyErrors: false });

  if (doc.errors.length > 0) {
    const first = doc.errors[0];
    if (first !== undefined) {
      const rawOffset = first.pos[0];
      const pos = rawOffset >= 0 ? lineCounter.linePos(rawOffset) : undefined;
      const loc =
        pos !== undefined && pos.line > 0
          ? { line: pos.line, column: pos.col }
          : { line: 1, column: 1 };
      throw new SceneError(source, first.message, loc);
    }
  }

  const parser = new YamlParser(source, lineCounter);
  const parsedDoc = parser.parseDocumentEntries(doc.contents);
  const resolver = new SceneResolver(source, baseDirectory);
  return resolver.build(parsedDoc);
}

export function loadScene(scenePath: string): LoadedScene {
  let text: string;
  try {
    text = readFileSync(scenePath, "utf8");
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { readonly code: unknown }).code)
        : "";
    if (code === "ENOENT") {
      throw new SceneError(scenePath, "no such scene file");
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new SceneError(scenePath, `cannot read scene file: ${msg}`);
  }
  return parseScene(text, scenePath, dirname(resolve(scenePath)));
}
