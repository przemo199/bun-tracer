import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { Camera } from "@bun-tracer/ray-tracer";
import { decode as decodePng } from "fast-png";
import { loadScene } from "../src/index.ts";

const REPO_ROOT = resolve(import.meta.dir, "../../..");
const SCENES_DIR = resolve(REPO_ROOT, "scenes");
const GOLDEN_DIR = resolve(import.meta.dir, "golden");
const FAILURES_DIR = resolve(REPO_ROOT, "out/golden-failures");

const GOLDEN_WIDTH = 240;
/** Per-channel difference (out of 255) tolerated across platforms/implementations. */
const CHANNEL_TOLERANCE = 2;
/** Hard upper bound on any single channel difference even for permitted outlier pixels. */
const MAX_OUTLIER_DIFF = 16;
/** Maximum allowed mean absolute channel error across the entire image (prevents global bias). */
const MAX_MEAN_ABS_ERROR = 0.25;

const sceneFiles = readdirSync(SCENES_DIR)
  .filter((name) => name.endsWith(".yaml"))
  .toSorted();

describe("Golden image parity", () => {
  for (const sceneFile of sceneFiles) {
    const sceneName = basename(sceneFile, ".yaml");

    test(`renders ${sceneName} matching golden reference`, async () => {
      const scenePath = resolve(SCENES_DIR, sceneFile);
      const { world, camera: sceneCamera } = loadScene(scenePath);
      const height = Math.round(
        (GOLDEN_WIDTH * sceneCamera.verticalSize) / sceneCamera.horizontalSize,
      );
      const camera = new Camera(
        GOLDEN_WIDTH,
        height,
        sceneCamera.fieldOfView,
        sceneCamera.transformation,
      );

      const canvas = await camera.renderParallel(world);
      const actualPng = canvas.toPngBytes();
      const goldenPath = resolve(GOLDEN_DIR, `${sceneName}.png`);

      if (process.env["UPDATE_GOLDEN"] === "1") {
        await mkdir(GOLDEN_DIR, { recursive: true });
        await Bun.write(goldenPath, actualPng);
        return;
      }

      const goldenFile = Bun.file(goldenPath);
      expect(await goldenFile.exists()).toBe(true);
      const expectedBytes = await goldenFile.bytes();

      // Decode directly with fast-png (independent of UvImage) and verify PNG structure
      const expected = decodePng(expectedBytes);
      const actual = decodePng(actualPng);

      expect(actual.width).toBe(expected.width);
      expect(actual.height).toBe(expected.height);
      expect(actual.channels).toBe(3);
      expect(actual.depth).toBe(8);
      expect(expected.depth).toBe(8);
      expect(expected.channels === 3 || expected.channels === 4).toBe(true);

      const pixelCount = expected.width * expected.height;
      const expStride = expected.channels;
      let outliers = 0;
      let maxDiff = 0;
      let totalChannelDiff = 0;

      for (let i = 0; i < pixelCount; i++) {
        const eb = i * expStride;
        const ab = i * 3;
        const dr = Math.abs((expected.data[eb] ?? 0) - (actual.data[ab] ?? 0));
        const dg = Math.abs((expected.data[eb + 1] ?? 0) - (actual.data[ab + 1] ?? 0));
        const db = Math.abs((expected.data[eb + 2] ?? 0) - (actual.data[ab + 2] ?? 0));
        totalChannelDiff += dr + dg + db;
        const diff = Math.max(dr, dg, db);
        if (diff > maxDiff) {
          maxDiff = diff;
        }
        if (diff > CHANNEL_TOLERANCE) {
          outliers++;
        }
      }

      const allowedOutliers = Math.max(1, Math.floor(pixelCount / 1000));
      const mae = totalChannelDiff / (pixelCount * 3);
      if (outliers > allowedOutliers || maxDiff > MAX_OUTLIER_DIFF || mae > MAX_MEAN_ABS_ERROR) {
        await mkdir(FAILURES_DIR, { recursive: true });
        const actualPath = resolve(FAILURES_DIR, `${sceneName}-actual.png`);
        await Bun.write(actualPath, actualPng);
        throw new Error(
          `${sceneName}: ${outliers} pixels differ by >${CHANNEL_TOLERANCE} ` +
            `(allowed ${allowedOutliers}), maxDiff=${maxDiff} (allowed ${MAX_OUTLIER_DIFF}), ` +
            `MAE=${mae.toFixed(4)} (allowed ${MAX_MEAN_ABS_ERROR}). Saved render: ${actualPath}`,
        );
      }
    }, 30_000);
  }
});
