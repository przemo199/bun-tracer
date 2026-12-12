import { Canvas } from "../composites/Canvas.ts";
import type { Camera, ParallelRenderOptions, World } from "../composites/index.ts";
import {
  CONTROL_COMPLETED_ROWS,
  CONTROL_INT32_LENGTH,
  CONTROL_NEXT_ROW,
  encodeScene,
  type WorkerResponseMessage,
  type WorkerTaskMessage,
} from "./sceneCodec.ts";

export const MAX_WORKERS = 256;

export function defaultWorkerCount(): number {
  const detected = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 4;
  return Math.max(
    1,
    Math.min(MAX_WORKERS, Number.isFinite(detected) && detected > 0 ? Math.floor(detected) : 4),
  );
}

function isWorkerResponse(value: unknown): value is WorkerResponseMessage {
  if (typeof value !== "object" || value === null || !("type" in value)) {
    return false;
  }
  const type = (value as { readonly type: unknown }).type;
  return type === "done" || type === "error";
}

export async function renderParallel(
  camera: Camera,
  world: World,
  options: ParallelRenderOptions = {},
): Promise<Canvas> {
  if (
    !Number.isInteger(camera.horizontalSize) ||
    !Number.isInteger(camera.verticalSize) ||
    camera.horizontalSize <= 0 ||
    camera.verticalSize <= 0
  ) {
    throw new RangeError(
      `Camera dimensions must be positive integers, got ${camera.horizontalSize}x${camera.verticalSize}`,
    );
  }

  let requested: number;
  if (options.workers !== undefined) {
    if (
      !Number.isFinite(options.workers) ||
      !Number.isInteger(options.workers) ||
      options.workers < 1
    ) {
      throw new RangeError(`Worker count must be a positive integer, got ${options.workers}`);
    }
    if (options.workers > MAX_WORKERS) {
      throw new RangeError(`Worker count exceeds maximum (${MAX_WORKERS}), got ${options.workers}`);
    }
    requested = options.workers;
  } else {
    requested = defaultWorkerCount();
  }

  const workerCount = Math.max(1, Math.min(requested, camera.verticalSize));

  if (workerCount <= 1 || camera.verticalSize <= 1) {
    return camera.render(world, options);
  }

  const totalFloats = camera.horizontalSize * camera.verticalSize * 3;
  const pixelBuffer = new SharedArrayBuffer(totalFloats * Float64Array.BYTES_PER_ELEMENT);
  const controlBuffer = new SharedArrayBuffer(CONTROL_INT32_LENGTH * Int32Array.BYTES_PER_ELEMENT);
  const control = new Int32Array(controlBuffer);
  Atomics.store(control, CONTROL_NEXT_ROW, 0);
  Atomics.store(control, CONTROL_COMPLETED_ROWS, 0);

  const onProgress = options.onProgress;
  const batchRows = camera.verticalSize >= workerCount * 16 ? 2 : 1;
  const encoded = encodeScene(camera, world);
  const task: WorkerTaskMessage = {
    sceneBytes: encoded.bytes,
    images: encoded.images,
    pixelBuffer,
    controlBuffer,
    batchRows,
    trackProgress: onProgress !== undefined,
  };

  const workers: Worker[] = [];
  let lastReported = 0;
  let progressTimer: ReturnType<typeof setInterval> | null = null;

  try {
    await new Promise<void>((resolveAll, rejectAll) => {
      let finished = false;
      let completedWorkers = 0;

      const fail = (error: Error): void => {
        if (finished) {
          return;
        }
        finished = true;
        rejectAll(error);
      };

      const succeedWorker = (): void => {
        if (finished) {
          return;
        }
        completedWorkers += 1;
        if (completedWorkers === workerCount) {
          finished = true;
          resolveAll();
        }
      };

      if (onProgress !== undefined) {
        progressTimer = setInterval(() => {
          if (finished) {
            return;
          }
          const done = Atomics.load(control, CONTROL_COMPLETED_ROWS);
          if (done > lastReported) {
            lastReported = done;
            try {
              onProgress(Math.min(done, camera.verticalSize), camera.verticalSize);
            } catch (err: unknown) {
              fail(err instanceof Error ? err : new Error(String(err)));
            }
          }
        }, 50);
      }

      const createWorker = options.createWorker;
      try {
        for (let i = 0; i < workerCount; i++) {
          const worker =
            createWorker !== undefined
              ? createWorker()
              : new Worker(new URL("./render-worker.ts", import.meta.url));
          workers.push(worker);

          let workerSettled = false;

          worker.addEventListener("message", (event: MessageEvent<unknown>) => {
            if (workerSettled) {
              return;
            }
            workerSettled = true;
            const msg = event.data;
            if (!isWorkerResponse(msg)) {
              fail(new Error("Render worker sent malformed response message"));
              return;
            }
            if (msg.type === "done") {
              succeedWorker();
            } else {
              fail(new Error(`Render worker failed: ${msg.message}`));
            }
          });

          worker.addEventListener("error", (event: ErrorEvent) => {
            if (workerSettled) {
              return;
            }
            workerSettled = true;
            const detail =
              typeof event.message === "string" && event.message.length > 0
                ? event.message
                : event.error instanceof Error
                  ? event.error.message
                  : "unknown worker error";
            fail(new Error(`Render worker error: ${detail}`));
          });

          worker.addEventListener("messageerror", () => {
            if (workerSettled) {
              return;
            }
            workerSettled = true;
            fail(new Error("Render worker message deserialization failed"));
          });

          worker.addEventListener("close", () => {
            if (workerSettled) {
              return;
            }
            workerSettled = true;
            fail(new Error("Render worker closed unexpectedly before completing render"));
          });

          worker.postMessage(task);
        }
      } catch (err: unknown) {
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });

    if (onProgress !== undefined && lastReported < camera.verticalSize) {
      onProgress(camera.verticalSize, camera.verticalSize);
    }
  } finally {
    if (progressTimer !== null) {
      clearInterval(progressTimer);
    }
    for (let i = 0; i < workers.length; i++) {
      workers[i]?.terminate();
    }
  }

  return new Canvas(camera.horizontalSize, camera.verticalSize, pixelBuffer);
}
