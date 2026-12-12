import { existsSync, statSync } from "node:fs";
import { extname } from "node:path";
import { parseArgs } from "node:util";
import { MAX_WORKERS } from "@bun-tracer/ray-tracer";
import pkg from "../package.json" with { type: "json" };
import { SceneError } from "./scene/SceneError.ts";
import { loadScene } from "./scene/SceneLoader.ts";

export type RenderingMode = "serial" | "parallel";
export type OutputFormat = "png" | "ppm";

export interface CliOptions {
  readonly scenePath: string;
  readonly imageOutputPath: string;
  readonly outputFormat: OutputFormat;
  readonly renderingMode: RenderingMode;
  readonly quiet: boolean;
  readonly workers?: number;
}

export type ParseCliResult =
  | { readonly kind: "run"; readonly options: CliOptions }
  | { readonly kind: "help"; readonly text: string }
  | { readonly kind: "version"; readonly text: string };

const CLI_VERSION: string = pkg.version;

const USAGE = `Usage: bun-tracer [OPTIONS] <SCENE_PATH> <IMAGE_OUTPUT_PATH>

Arguments:
  <SCENE_PATH>         YAML scene file to render
  <IMAGE_OUTPUT_PATH>  Where to write the rendered image (.png or .ppm)

Options:
  -r, --rendering-mode <MODE>  Rendering mode: serial or parallel [default: parallel]
  -w, --workers <N>            Worker count in parallel mode (1-${MAX_WORKERS})
  -q, --quiet                  Print nothing, including progress output
  -h, --help                   Show this help message and exit
  -V, --version                Print version and exit`;

const DECIMAL_INT_PATTERN = /^\d+$/;

function resolveOutputFormat(outputPath: string): OutputFormat {
  if (outputPath.endsWith("/") || outputPath.endsWith("\\")) {
    throw new Error(
      `Invalid output file path \`${outputPath}\`: expected a \`.png\` or \`.ppm\` file, not a directory path.`,
    );
  }
  const ext = extname(outputPath).toLowerCase();
  if (ext === ".png") {
    return "png";
  }
  if (ext === ".ppm") {
    return "ppm";
  }
  throw new Error(
    `Unsupported output format for \`${outputPath}\`. Expected a \`.png\` or \`.ppm\` file path.`,
  );
}

export function parseCliArgs(argv: readonly string[]): ParseCliResult {
  const parsed = parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      "rendering-mode": { type: "string", short: "r", default: "parallel" },
      workers: { type: "string", short: "w" },
      quiet: { type: "boolean", short: "q", default: false },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "V", default: false },
    },
  });

  if (parsed.values.help) {
    return { kind: "help", text: USAGE };
  }
  if (parsed.values.version) {
    return { kind: "version", text: `bun-tracer ${CLI_VERSION}` };
  }

  const positionals = parsed.positionals;
  if (positionals.length !== 2) {
    throw new Error(`Expected <SCENE_PATH> and <IMAGE_OUTPUT_PATH>.\n\n${USAGE}`);
  }

  const scenePath = positionals[0];
  const imageOutputPath = positionals[1];
  if (
    scenePath === undefined ||
    imageOutputPath === undefined ||
    scenePath.trim().length === 0 ||
    imageOutputPath.trim().length === 0
  ) {
    throw new Error(`Expected non-empty <SCENE_PATH> and <IMAGE_OUTPUT_PATH>.\n\n${USAGE}`);
  }

  const outputFormat = resolveOutputFormat(imageOutputPath);

  const modeRaw = parsed.values["rendering-mode"].toLowerCase();
  if (modeRaw !== "serial" && modeRaw !== "parallel") {
    throw new Error(
      `Invalid --rendering-mode \`${parsed.values["rendering-mode"]}\`. Expected \`serial\` or \`parallel\`.`,
    );
  }

  const workersRaw = parsed.values.workers;
  let workers: number | undefined;
  if (workersRaw !== undefined) {
    if (modeRaw === "serial") {
      throw new Error("`--workers` can only be used with `--rendering-mode parallel`.");
    }
    if (!DECIMAL_INT_PATTERN.test(workersRaw)) {
      throw new Error(
        `Invalid --workers \`${workersRaw}\`. Expected a positive decimal integer (1-${MAX_WORKERS}).`,
      );
    }
    const parsedWorkers = Number(workersRaw);
    if (!Number.isSafeInteger(parsedWorkers) || parsedWorkers < 1 || parsedWorkers > MAX_WORKERS) {
      throw new Error(
        `Invalid --workers \`${workersRaw}\`. Expected an integer between 1 and ${MAX_WORKERS}.`,
      );
    }
    workers = parsedWorkers;
  }

  const baseOptions: CliOptions = {
    scenePath,
    imageOutputPath,
    outputFormat,
    renderingMode: modeRaw,
    quiet: parsed.values.quiet,
    ...(workers !== undefined ? { workers } : {}),
  };

  return { kind: "run", options: baseOptions };
}

function renderProgressBar(completed: number, total: number): string {
  const width = 30;
  const fraction = total > 0 ? Math.min(1, completed / total) : 1;
  const filled = Math.round(fraction * width);
  const bar = "#".repeat(filled) + "-".repeat(width - filled);
  const percent = Math.round(fraction * 100);
  return `\r[${bar}] ${percent}% (${completed}/${total} rows)`;
}

export async function runCli(
  argv: readonly string[],
  io: {
    stdout?: (text: string) => void;
    stderr?: (text: string) => void;
    isTty?: boolean;
  } = {},
): Promise<number> {
  const writeOut = io.stdout ?? ((text: string) => process.stdout.write(text));
  const writeErr = io.stderr ?? ((text: string) => process.stderr.write(text));
  const isTty = io.isTty ?? Boolean(process.stdout.isTTY);

  let parsed: ParseCliResult;
  try {
    parsed = parseCliArgs(argv);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    writeErr(`error: ${msg}\n`);
    return 2;
  }

  if (parsed.kind === "help" || parsed.kind === "version") {
    writeOut(`${parsed.text}\n`);
    return 0;
  }

  const { scenePath, imageOutputPath, outputFormat, renderingMode, quiet, workers } =
    parsed.options;

  let progressPrinted = false;

  try {
    if (existsSync(imageOutputPath) && statSync(imageOutputPath).isDirectory()) {
      writeErr(`error: Output path \`${imageOutputPath}\` is a directory.\n`);
      return 1;
    }

    const { world, camera } = loadScene(scenePath);
    if (!quiet) {
      writeOut(
        `Rendering ${scenePath} (${camera.horizontalSize}x${camera.verticalSize}, ${renderingMode})\n`,
      );
    }

    let lastPercent = -1;
    const onProgress =
      quiet || !isTty
        ? undefined
        : (done: number, total: number) => {
            const pct = total > 0 ? Math.floor((done / total) * 100) : 100;
            if (pct !== lastPercent || done === total) {
              lastPercent = pct;
              progressPrinted = true;
              writeOut(renderProgressBar(done, total));
            }
          };

    const startNs = Bun.nanoseconds();
    const canvas =
      renderingMode === "parallel"
        ? await camera.renderParallel(world, {
            createWorker: () => new Worker(new URL("./render-worker.ts", import.meta.url)),
            ...(workers !== undefined ? { workers } : {}),
            ...(onProgress !== undefined ? { onProgress } : {}),
          })
        : camera.render(world, onProgress !== undefined ? { onProgress } : {});
    const elapsedSeconds = (Bun.nanoseconds() - startNs) / 1e9;

    if (!quiet) {
      if (progressPrinted) {
        writeOut("\n");
        progressPrinted = false;
      }
      writeOut(`Rendered image in ${elapsedSeconds.toFixed(3)}s\n`);
    }

    if (outputFormat === "ppm") {
      await canvas.saveAsPpm(imageOutputPath);
    } else {
      await canvas.saveAsPng(imageOutputPath);
    }
    return 0;
  } catch (err: unknown) {
    if (progressPrinted) {
      writeOut("\n");
    }
    if (err instanceof SceneError) {
      writeErr(`${err.message}\n`);
      return 1;
    }
    const msg = err instanceof Error ? err.message : String(err);
    writeErr(`error: ${msg}\n`);
    return 1;
  }
}
