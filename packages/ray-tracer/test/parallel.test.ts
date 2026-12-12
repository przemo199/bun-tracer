import { describe, expect, test } from "bun:test";
import {
  Camera,
  CheckerPattern,
  Color,
  ComplexPattern,
  Cone,
  ConstructiveSolidGeometry,
  Cube,
  CubeMap,
  Cylinder,
  CylindricalMapping,
  GradientPattern,
  Group,
  Light,
  MAX_WORKERS,
  Material,
  PlanarMapping,
  Plane,
  Point,
  RingPattern,
  Sphere,
  SphericalMapping,
  StripePattern,
  TextureMap,
  Triangle,
  UvAlignCheck,
  UvCheckers,
  UvImage,
  Vector,
  World,
  decodeScene,
  encodeScene,
  rotationY,
  scaling,
  translation,
  viewTransform,
} from "../src/index.ts";

function makeFakeWorker(behavior: "error-msg" | "error-event" | "close" | "done"): Worker {
  const target = new EventTarget();
  let terminated = false;
  const fake = {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    postMessage: () => {
      queueMicrotask(() => {
        if (terminated) {
          return;
        }
        if (behavior === "error-msg") {
          target.dispatchEvent(
            new MessageEvent("message", { data: { type: "error", message: "boom" } }),
          );
        } else if (behavior === "error-event") {
          target.dispatchEvent(new Event("error"));
        } else if (behavior === "close") {
          target.dispatchEvent(new Event("close"));
        } else {
          target.dispatchEvent(new MessageEvent("message", { data: { type: "done" } }));
        }
      });
    },
    terminate: () => {
      terminated = true;
    },
  };
  return fake as unknown as Worker;
}

describe("Parallel Worker rendering", () => {
  test("renderParallel produces byte-identical PNG to serial render across all shapes and textures", async () => {
    const sharedTex = new SharedArrayBuffer(4 * 4);
    const texPixels = new Uint32Array(sharedTex);
    texPixels[0] = 0xff0000;
    texPixels[1] = 0x00ff00;
    texPixels[2] = 0x0000ff;
    texPixels[3] = 0xffff00;
    const uvImage = new UvImage(2, 2, texPixels);

    const floor = new Plane(
      new Material({
        reflectiveness: 0.25,
        colorProvider: new CheckerPattern(new Color(0.9, 0.9, 0.9), new Color(0.2, 0.2, 0.2)),
      }),
    );

    const texturedSphere = new Sphere(
      new Material({
        colorProvider: new TextureMap(uvImage, SphericalMapping.INSTANCE),
      }),
      translation(-1.6, 1.0, 0.5),
    );

    const csg = new ConstructiveSolidGeometry(
      "difference",
      new Cube(
        new Material({
          colorProvider: new CubeMap({
            left: new UvCheckers(4, 4, Color.WHITE, Color.BLUE),
            front: new UvAlignCheck(Color.WHITE, Color.RED, Color.GREEN, Color.BLUE, Color.BLACK),
            right: new UvCheckers(4, 4, Color.WHITE, Color.RED),
            back: new UvCheckers(4, 4, Color.WHITE, Color.GREEN),
            up: new UvCheckers(4, 4, Color.WHITE, Color.BLACK),
            down: new UvCheckers(4, 4, Color.WHITE, Color.BLACK),
          }),
        }),
      ),
      new Sphere(new Material({ color: Color.RED }), scaling(1.2, 1.2, 1.2)),
      Material.DEFAULT,
      translation(0.2, 1.0, 0.0).mul(rotationY(0.5)),
    );

    const group = new Group(Material.DEFAULT, translation(1.8, 0.0, 0.4));
    group.add(
      new Cylinder({
        min: 0,
        max: 1.5,
        closed: true,
        material: new Material({
          colorProvider: new ComplexPattern(
            new StripePattern(Color.RED, Color.WHITE, scaling(0.25, 0.25, 0.25)),
            new GradientPattern(Color.BLUE, Color.GREEN),
          ),
        }),
        transformation: scaling(0.5, 1.0, 0.5),
      }),
    );
    group.add(
      new Cone({
        min: -1,
        max: 0,
        closed: true,
        material: new Material({
          colorProvider: new RingPattern(Color.WHITE, Color.RED, scaling(0.2, 0.2, 0.2)),
        }),
        transformation: translation(0, 2.5, 0).mul(scaling(0.6, 1.0, 0.6)),
      }),
    );

    const tri = new Triangle(
      new Point(-0.5, 0.0, -1.5),
      new Point(0.5, 0.0, -1.5),
      new Point(0.0, 1.0, -1.5),
      new Material({ color: new Color(0.9, 0.7, 0.2) }),
    );

    const world = new World(
      [new Light(new Point(-5, 8, -6), Color.WHITE)],
      [floor, texturedSphere, csg, group, tri],
    );

    const camera = new Camera(
      80,
      50,
      Math.PI / 3,
      viewTransform(new Point(0, 2.2, -5.5), new Point(0, 0.8, 0), Vector.UP),
    );

    const serialCanvas = camera.render(world);
    let lastProgress = 0;
    const parallelCanvas = await camera.renderParallel(world, {
      workers: 4,
      onProgress: (done) => {
        lastProgress = done;
      },
    });

    expect(lastProgress).toBe(50);
    expect(parallelCanvas.toPngBytes()).toEqual(serialCanvas.toPngBytes());
  });

  test("sceneCodec round-trips all mappings, BVH groups, CSG ops, and sliced/non-shared UvImages, and rejects corrupt bytes", () => {
    // Non-SharedArrayBuffer UvImage
    const plainImg = new UvImage(2, 1, new Uint32Array([0x112233, 0x445566]));
    // Subarray-sliced SharedArrayBuffer UvImage (non-zero byteOffset, smaller length than backing buffer)
    const bigSab = new SharedArrayBuffer(16 * 4);
    const fullView = new Uint32Array(bigSab);
    fullView[4] = 0xaabbcc;
    fullView[5] = 0xddeeff;
    const slicedView = new Uint32Array(bigSab, 4 * 4, 2);
    const slicedImg = new UvImage(2, 1, slicedView);

    const bvh = new Group();
    bvh.addAll([
      new Sphere(
        new Material({ colorProvider: new TextureMap(plainImg, PlanarMapping.INSTANCE) }),
        translation(-2, 0, 0),
      ),
      new Sphere(
        new Material({ colorProvider: new TextureMap(slicedImg, CylindricalMapping.INSTANCE) }),
        translation(2, 0, 0),
      ),
      new ConstructiveSolidGeometry("union", new Sphere(), new Cube()),
      new ConstructiveSolidGeometry(
        "intersection",
        new Sphere(undefined, translation(0, 2, 0)),
        new Cube(undefined, translation(0, 2.5, 0)),
      ),
    ]);
    bvh.divide(1);

    const world = new World([Light.DEFAULT], [bvh]);
    const camera = new Camera(16, 16, Math.PI / 3);
    const encoded = encodeScene(camera, world);
    expect(encoded.bytes.buffer).toBeInstanceOf(SharedArrayBuffer);

    const decoded = decodeScene(encoded.bytes, encoded.images);
    expect(decoded.camera.render(decoded.world).toPngBytes()).toEqual(
      camera.render(world).toPngBytes(),
    );

    // Truncated buffer throws
    expect(() => decodeScene(encoded.bytes.subarray(0, 10), encoded.images)).toThrow();
    // Trailing junk bytes throw
    const withTrailing = new Uint8Array(encoded.bytes.length + 1);
    withTrailing.set(encoded.bytes);
    expect(() => decodeScene(withTrailing, encoded.images)).toThrow("Unexpected trailing data");
    // Corrupted shape tag throws with explicit invalid shape tag error before decoding material
    const badTag = new Uint8Array(encoded.bytes);
    // Camera/world header is 4+4+8+128+4+48+4 = 200 bytes; corrupt first shape tag byte
    badTag[200] = 250;
    expect(() => decodeScene(badTag, encoded.images)).toThrow("Invalid encoded shape tag: 250");
  });

  test("renderParallel validates worker counts, handles edge sizes, and propagates worker/callback failures cleanly", async () => {
    const world = World.default();
    const camera = new Camera(
      12,
      8,
      Math.PI / 2,
      viewTransform(new Point(0, 0, -5), Point.ORIGIN, Vector.UP),
    );

    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_WORKERS + 1]) {
      await expect(camera.renderParallel(world, { workers: invalid })).rejects.toThrow(RangeError);
    }

    // workers: 1 falls back cleanly to serial
    const w1 = await camera.renderParallel(world, { workers: 1 });
    expect(w1.toPngBytes()).toEqual(camera.render(world).toPngBytes());

    // height: 1 falls back cleanly to serial
    const cam1Row = new Camera(
      8,
      1,
      Math.PI / 2,
      viewTransform(new Point(0, 0, -5), Point.ORIGIN, Vector.UP),
    );
    const r1 = await cam1Row.renderParallel(world, { workers: 4 });
    expect(r1.toPngBytes()).toEqual(cam1Row.render(world).toPngBytes());

    // height >= workers * 16 exercises batchRows = 2
    const tallCam = new Camera(
      8,
      40,
      Math.PI / 2,
      viewTransform(new Point(0, 0, -5), Point.ORIGIN, Vector.UP),
    );
    const tallPar = await tallCam.renderParallel(world, { workers: 2 });
    expect(tallPar.toPngBytes()).toEqual(tallCam.render(world).toPngBytes());

    // Worker error message, unexpected close, and throwing onProgress all reject cleanly and terminate workers
    await expect(
      camera.renderParallel(world, {
        workers: 2,
        createWorker: () => makeFakeWorker("error-msg"),
      }),
    ).rejects.toThrow("Render worker failed: boom");

    await expect(
      camera.renderParallel(world, {
        workers: 2,
        createWorker: () => makeFakeWorker("error-event"),
      }),
    ).rejects.toThrow("Render worker error: unknown worker error");

    await expect(
      camera.renderParallel(world, {
        workers: 2,
        createWorker: () => makeFakeWorker("close"),
      }),
    ).rejects.toThrow("closed unexpectedly");

    await expect(
      camera.renderParallel(world, {
        workers: 2,
        createWorker: () => makeFakeWorker("done"),
        onProgress: () => {
          throw new Error("progress callback failed");
        },
      }),
    ).rejects.toThrow("progress callback failed");
  });
});
