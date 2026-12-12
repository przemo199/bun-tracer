import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isMap, isNode, isPair, isScalar, isSeq, parseDocument, type Node } from "yaml";

const REPO_ROOT = resolve(import.meta.dir, "..");
const OUT_DIR = resolve(REPO_ROOT, "out/render-compare");

const USAGE = `Usage: bun run scripts/compare-renders.ts [OPTIONS]

Compare whole-scene render times across bun run (JIT), bun build --compile (JIT),
and bun compile (AOT) with alternating runs and byte-identical PNG verification.

Options:
  --scene <PATH>    YAML scene file [default: scenes/cover.yaml]
  --width <N>       Override camera width [default: 480]
  --height <N>      Override camera height [default: 480]
  --runs <N>        Alternating iterations per variant [default: 5]
  --mode <MODE>     Rendering mode: serial or parallel [default: serial]
  -h, --help        Show this help message and exit`;

interface Variant {
  readonly label: string;
  readonly command: (scenePath: string, outputPath: string, mode: string) => readonly string[];
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2.0;
}

function runSubprocess(cmd: readonly string[]): {
  stdout: string;
  stderr: string;
  exitCode: number;
} {
  const proc = Bun.spawnSync([...cmd], {
    cwd: REPO_ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
    exitCode: proc.exitCode,
  };
}

function parseRenderSeconds(stdout: string): number {
  const match = /Rendered image in ([0-9.]+)s/.exec(stdout);
  if (match?.[1] === undefined) {
    throw new Error(`Could not parse render duration from output:\n${stdout}`);
  }
  return Number(match[1]);
}

function parsePositiveIntOption(raw: string, name: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid --${name} \`${raw}\`. Expected a positive integer.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`Invalid --${name} \`${raw}\`. Expected a positive integer.`);
  }
  return value;
}

/**
 * Rewrites only the `add: camera` entry's `width`/`height` via the YAML AST and resolves any
 * relative `type: image` texture `file` paths against the original scene directory.
 */
function rewriteSceneYaml(
  yamlText: string,
  sceneDir: string,
  width: number,
  height: number,
): string {
  const doc = parseDocument(yamlText);
  if (doc.errors.length > 0) {
    throw new Error(`Invalid YAML scene: ${doc.errors[0]?.message ?? "parse error"}`);
  }
  const root = doc.contents;
  if (!isSeq(root)) {
    throw new Error("Expected scene YAML root to be a sequence");
  }

  let updatedCamera = false;
  const rewriteImagePaths = (node: Node | null): void => {
    if (node === null) {
      return;
    }
    if (isSeq(node)) {
      for (const item of node.items) {
        if (isNode(item)) {
          rewriteImagePaths(item);
        }
      }
      return;
    }
    if (isMap(node)) {
      let isImageNode = false;
      for (const pair of node.items) {
        if (
          isPair(pair) &&
          isScalar(pair.key) &&
          pair.key.value === "type" &&
          isScalar(pair.value) &&
          pair.value.value === "image"
        ) {
          isImageNode = true;
        }
      }
      for (const pair of node.items) {
        if (!isPair(pair)) {
          continue;
        }
        if (
          isImageNode &&
          isScalar(pair.key) &&
          pair.key.value === "file" &&
          isScalar(pair.value) &&
          typeof pair.value.value === "string" &&
          !isAbsolute(pair.value.value)
        ) {
          pair.value.value = resolve(sceneDir, pair.value.value);
        } else if (isNode(pair.value)) {
          rewriteImagePaths(pair.value);
        }
      }
    }
  };

  for (const item of root.items) {
    if (!isMap(item)) {
      continue;
    }
    let isCamera = false;
    let widthPair: (typeof item.items)[number] | null = null;
    let heightPair: (typeof item.items)[number] | null = null;
    for (const pair of item.items) {
      if (!isPair(pair) || !isScalar(pair.key)) {
        continue;
      }
      if (pair.key.value === "add" && isScalar(pair.value) && pair.value.value === "camera") {
        isCamera = true;
      } else if (pair.key.value === "width") {
        widthPair = pair;
      } else if (pair.key.value === "height") {
        heightPair = pair;
      }
    }
    if (isCamera) {
      if (widthPair !== null && isScalar(widthPair.value)) {
        widthPair.value.value = width;
      } else {
        item.add(doc.createPair("width", width));
      }
      if (heightPair !== null && isScalar(heightPair.value)) {
        heightPair.value.value = height;
      } else {
        item.add(doc.createPair("height", height));
      }
      updatedCamera = true;
    }
    rewriteImagePaths(item);
  }

  if (!updatedCamera) {
    throw new Error("Could not find an `add: camera` entry in scene YAML");
  }
  return doc.toString();
}

async function main(): Promise<void> {
  const parsed = parseArgs({
    args: Bun.argv.slice(2),
    strict: true,
    options: {
      scene: { type: "string", default: "scenes/cover.yaml" },
      width: { type: "string", default: "480" },
      height: { type: "string", default: "480" },
      runs: { type: "string", default: "5" },
      mode: { type: "string", default: "serial" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (parsed.values.help) {
    console.log(USAGE);
    return;
  }

  const sceneSource = resolve(process.cwd(), parsed.values.scene);
  if (!existsSync(sceneSource)) {
    throw new Error(`Scene file not found: ${sceneSource}`);
  }
  const width = parsePositiveIntOption(parsed.values.width, "width");
  const height = parsePositiveIntOption(parsed.values.height, "height");
  const runs = parsePositiveIntOption(parsed.values.runs, "runs");
  const mode = parsed.values.mode.toLowerCase();
  if (mode !== "serial" && mode !== "parallel") {
    throw new Error(
      `Invalid --mode \`${parsed.values.mode}\`. Expected \`serial\` or \`parallel\`.`,
    );
  }

  await mkdir(OUT_DIR, { recursive: true });

  const originalYaml = await Bun.file(sceneSource).text();
  const scaledYaml = rewriteSceneYaml(originalYaml, dirname(sceneSource), width, height);
  const sceneName = basename(sceneSource, ".yaml");
  const scaledScenePath = resolve(OUT_DIR, `${sceneName}-${width}x${height}.yaml`);
  await Bun.write(scaledScenePath, scaledYaml);

  const ext = process.platform === "win32" ? ".exe" : "";
  const aotBin = resolve(OUT_DIR, `bun-tracer-aot${ext}`);
  const jitBin = resolve(OUT_DIR, `bun-tracer-jit${ext}`);

  const workerEntry = "packages/cli/src/render-worker.ts";

  console.log("Building AOT binary (`bun compile`)...");
  const aotBuild = runSubprocess([
    "bun",
    "compile",
    `--outfile=${aotBin}`,
    "packages/cli/src/main.ts",
    workerEntry,
  ]);
  if (aotBuild.exitCode !== 0) {
    throw new Error(`AOT build failed:\n${aotBuild.stderr}\n${aotBuild.stdout}`);
  }

  console.log("Building JIT standalone binary (`bun build --compile`)...");
  const jitBuild = runSubprocess([
    "bun",
    "build",
    "--compile",
    `--outfile=${jitBin}`,
    "packages/cli/src/main.ts",
    workerEntry,
  ]);
  if (jitBuild.exitCode !== 0) {
    throw new Error(`JIT standalone build failed:\n${jitBuild.stderr}\n${jitBuild.stdout}`);
  }

  const variants: readonly Variant[] = [
    {
      label: "bun run (JIT)",
      command: (scene, out, m) => ["bun", "run", "packages/cli/src/main.ts", "-r", m, scene, out],
    },
    {
      label: "bun build --compile (JIT)",
      command: (scene, out, m) => [jitBin, "-r", m, scene, out],
    },
    {
      label: "bun compile (AOT)",
      command: (scene, out, m) => [aotBin, "-r", m, scene, out],
    },
  ];

  const renderTimes = new Map<string, number[]>();
  const wallTimes = new Map<string, number[]>();
  for (const v of variants) {
    renderTimes.set(v.label, []);
    wallTimes.set(v.label, []);
  }

  console.log(
    `\nRunning ${runs} alternating iterations on ${sceneName} (${width}x${height}, mode=${mode})...\n`,
  );

  for (let run = 0; run < runs; run++) {
    for (const v of variants) {
      const outPng = resolve(
        OUT_DIR,
        `${sceneName}-${v.label.replaceAll(/[^a-z0-9]+/gi, "_")}.png`,
      );
      const startNs = Bun.nanoseconds();
      const res = runSubprocess(v.command(scaledScenePath, outPng, mode));
      const wallSeconds = (Bun.nanoseconds() - startNs) / 1e9;
      if (res.exitCode !== 0) {
        throw new Error(`${v.label} failed:\n${res.stderr}\n${res.stdout}`);
      }
      const renderSeconds = parseRenderSeconds(res.stdout);
      renderTimes.get(v.label)?.push(renderSeconds);
      wallTimes.get(v.label)?.push(wallSeconds);
    }
  }

  // Verify all outputs are byte-identical
  const referenceOut = resolve(
    OUT_DIR,
    `${sceneName}-${variants[0]?.label.replaceAll(/[^a-z0-9]+/gi, "_")}.png`,
  );
  const referenceBytes = await Bun.file(referenceOut).bytes();
  for (let i = 1; i < variants.length; i++) {
    const v = variants[i];
    if (v === undefined) {
      continue;
    }
    const candidateOut = resolve(
      OUT_DIR,
      `${sceneName}-${v.label.replaceAll(/[^a-z0-9]+/gi, "_")}.png`,
    );
    const candidateBytes = await Bun.file(candidateOut).bytes();
    if (!Buffer.from(referenceBytes).equals(Buffer.from(candidateBytes))) {
      throw new Error(`PNG output mismatch between ${variants[0]?.label} and ${v.label}!`);
    }
  }

  const baselineRender = median(renderTimes.get(variants[0]?.label ?? "") ?? [1]);
  const baselineWall = median(wallTimes.get(variants[0]?.label ?? "") ?? [1]);

  console.log(
    `${"Variant".padEnd(28)} ${"Render Med (s)".padStart(15)} ${"Speedup".padStart(10)} ${"Wall Med (s)".padStart(14)} ${"Wall Speedup".padStart(13)}`,
  );
  console.log("-".repeat(84));
  for (const v of variants) {
    const rMed = median(renderTimes.get(v.label) ?? []);
    const wMed = median(wallTimes.get(v.label) ?? []);
    const rSpeedup = rMed > 0 ? baselineRender / rMed : 0;
    const wSpeedup = wMed > 0 ? baselineWall / wMed : 0;
    console.log(
      `${v.label.padEnd(28)} ${rMed.toFixed(3).padStart(15)} ${`${rSpeedup.toFixed(2)}x`.padStart(10)} ${wMed.toFixed(3).padStart(14)} ${`${wSpeedup.toFixed(2)}x`.padStart(13)}`,
    );
  }
  console.log("\nAll variant PNG outputs are byte-identical.");
}

await main();
