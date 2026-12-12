import { Canvas } from "../composites/Canvas.ts";
import { Intersections } from "../composites/Intersections.ts";
import {
  CONTROL_COMPLETED_ROWS,
  CONTROL_NEXT_ROW,
  decodeScene,
  type WorkerResponseMessage,
  type WorkerTaskMessage,
} from "./sceneCodec.ts";

declare const self: Worker;

self.addEventListener("message", (event: MessageEvent<unknown>) => {
  try {
    const raw = event.data as WorkerTaskMessage;
    const { camera, world } = decodeScene(raw.sceneBytes, raw.images);
    const canvas = new Canvas(camera.horizontalSize, camera.verticalSize, raw.pixelBuffer);
    const control = new Int32Array(raw.controlBuffer);
    const intersections = new Intersections();
    const height = camera.verticalSize;
    const rawBatch = Number(raw.batchRows);
    const batchRows = Number.isFinite(rawBatch) && rawBatch >= 1 ? Math.trunc(rawBatch) : 1;
    const trackProgress = Boolean(raw.trackProgress);

    while (true) {
      const startRow = Atomics.add(control, CONTROL_NEXT_ROW, batchRows);
      if (startRow >= height) {
        break;
      }
      const endRow = Math.min(startRow + batchRows, height);
      for (let y = startRow; y < endRow; y++) {
        camera.renderRow(world, y, canvas, intersections);
        if (trackProgress) {
          Atomics.add(control, CONTROL_COMPLETED_ROWS, 1);
        }
      }
    }

    const done: WorkerResponseMessage = { type: "done" };
    self.postMessage(done);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const response: WorkerResponseMessage = { type: "error", message };
    self.postMessage(response);
  }
});
