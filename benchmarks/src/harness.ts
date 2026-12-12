import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { blackhole, readBlackhole } from "./common.ts";

export interface BenchmarkCase {
  readonly name: string;
  readonly opsPerInvocation: number;
  readonly setup?: () => void;
  readonly beforeSample?: () => void;
  readonly run: (probeIndex: number) => number;
}

export interface BenchmarkResult {
  readonly name: string;
  readonly medianNs: number;
  readonly meanNs: number;
  readonly stddevNs: number;
  readonly ci95Ns: number;
  readonly minNs: number;
  readonly maxNs: number;
  readonly samples: number;
}

interface BaselineRow {
  readonly medianNs: number;
  readonly meanNs: number;
  readonly stddevNs: number;
  readonly ci95Ns: number;
  readonly samples: number;
}

const NOISE_THRESHOLD_PCT = 5.0;
const BASELINE_NAME_PATTERN = /^[a-zA-Z0-9._-]+$/;

/** Two-tailed Student's t critical values at alpha = 0.05 (95% CI) for df = 1..30. */
const T_CRIT_95: readonly number[] = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145,
  2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048,
  2.045, 2.042,
];

function studentTCrit95(df: number): number {
  if (df < 1) {
    return 12.706;
  }
  const rounded = Math.max(1, Math.floor(df));
  if (rounded <= T_CRIT_95.length) {
    return T_CRIT_95[rounded - 1] ?? 1.96;
  }
  const z = 1.959964;
  return z + (z * z * z + z) / (4.0 * df);
}

const USAGE = `Usage: bun-tracer-bench [OPTIONS] [REGEX_FILTER...]

Options:
  -l, --list               List matching benchmark names and exit
  --smoke                  Fast 1-sample smoke run (cannot combine with --save-baseline)
  --warmup <ms>            Warmup duration per benchmark in ms [default: 150]
  --measure <ms>           Target measurement duration per sample in ms [default: 120]
  --samples <n>            Number of timed samples per benchmark [default: 9]
  --save-baseline <name>   Save results under .benchmarks/baselines/<name>.csv
  --baseline <name>        Compare against saved baseline using Welch's t-test
  -h, --help               Show this help message and exit`;

function median(sorted: readonly number[]): number {
  const n = sorted.length;
  if (n === 0) {
    return 0;
  }
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2.0;
}

function measureCase(
  bench: BenchmarkCase,
  warmupMs: number,
  sampleMs: number,
  samples: number,
  isSmoke: boolean,
): BenchmarkResult {
  bench.setup?.();

  const warmupNs = warmupMs * 1e6;
  const sampleNs = sampleMs * 1e6;

  let itersPerSample: number;
  if (isSmoke) {
    bench.beforeSample?.();
    itersPerSample = 1;
  } else if (bench.beforeSample !== undefined) {
    const calStart = Bun.nanoseconds();
    let w = 0;
    do {
      bench.beforeSample();
      blackhole(bench.run(w & 1023));
      w++;
    } while (Bun.nanoseconds() - calStart < warmupNs);
    itersPerSample = 1;
  } else {
    const calStart = Bun.nanoseconds();
    let warmupIters = 0;
    do {
      blackhole(bench.run(warmupIters & 1023));
      warmupIters++;
    } while (Bun.nanoseconds() - calStart < warmupNs);
    const elapsedWarmup = Math.max(1, Bun.nanoseconds() - calStart);
    const nsPerIter = elapsedWarmup / warmupIters;
    itersPerSample = Math.max(1, Math.round(sampleNs / nsPerIter));
  }

  const perOpSamples: number[] = [];
  for (let s = 0; s < samples; s++) {
    bench.beforeSample?.();
    const start = Bun.nanoseconds();
    for (let i = 0; i < itersPerSample; i++) {
      blackhole(bench.run((s + i) & 1023));
    }
    const elapsed = Bun.nanoseconds() - start;
    perOpSamples.push(elapsed / (itersPerSample * bench.opsPerInvocation));
  }

  const sorted = perOpSamples.toSorted((a, b) => a - b);
  const med = median(sorted);
  let sum = 0;
  for (const val of perOpSamples) {
    sum += val;
  }
  const n = perOpSamples.length;
  const mean = sum / n;
  let varianceSum = 0;
  for (const val of perOpSamples) {
    const d = val - mean;
    varianceSum += d * d;
  }
  const stddev = n > 1 ? Math.sqrt(varianceSum / (n - 1)) : 0;
  const ci95 = n > 1 ? (studentTCrit95(n - 1) * stddev) / Math.sqrt(n) : 0;

  return {
    name: bench.name,
    medianNs: med,
    meanNs: mean,
    stddevNs: stddev,
    ci95Ns: ci95,
    minNs: sorted[0] ?? med,
    maxNs: sorted[sorted.length - 1] ?? med,
    samples: n,
  };
}

function validateBaselineName(name: string): string {
  if (!BASELINE_NAME_PATTERN.test(name) || name === "." || name === "..") {
    throw new Error(
      `Invalid baseline name \`${name}\`. Only letters, digits, '.', '_', and '-' are allowed.`,
    );
  }
  return name;
}

function baselinePath(name: string): string {
  return resolve(process.cwd(), ".benchmarks/baselines", `${validateBaselineName(name)}.csv`);
}

function loadBaseline(name: string): Map<string, BaselineRow> {
  const path = baselinePath(name);
  if (!existsSync(path)) {
    throw new Error(`Baseline '${name}' not found at ${path}`);
  }
  const text = readFileSync(path, "utf8");
  const rows = new Map<string, BaselineRow>();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("name,")) {
      continue;
    }
    const parts = trimmed.split(",");
    const benchName = parts[0];
    const medianVal = Number(parts[1]);
    const meanVal = Number(parts[2]);
    const ciVal = Number(parts[3]);
    const stddevVal = parts[6] !== undefined ? Number(parts[6]) : ciVal / 1.96;
    const samplesVal = parts[7] !== undefined ? Number(parts[7]) : 9;
    if (
      benchName !== undefined &&
      Number.isFinite(medianVal) &&
      Number.isFinite(meanVal) &&
      Number.isFinite(ciVal)
    ) {
      rows.set(benchName, {
        medianNs: medianVal,
        meanNs: meanVal,
        stddevNs: Number.isFinite(stddevVal) ? stddevVal : 0,
        ci95Ns: ciVal,
        samples: Number.isInteger(samplesVal) && samplesVal >= 1 ? samplesVal : 9,
      });
    }
  }
  return rows;
}

function saveBaseline(name: string, results: readonly BenchmarkResult[]): void {
  const path = baselinePath(name);
  mkdirSync(resolve(process.cwd(), ".benchmarks/baselines"), { recursive: true });

  // Merge with existing baseline rows so filtered runs preserve unmeasured benchmarks
  const existing = new Map<string, string>();
  if (existsSync(path)) {
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length > 0 && !trimmed.startsWith("name,")) {
        const key = trimmed.split(",")[0];
        if (key !== undefined) {
          existing.set(key, trimmed);
        }
      }
    }
  }

  for (const r of results) {
    existing.set(
      r.name,
      `${r.name},${r.medianNs.toFixed(4)},${r.meanNs.toFixed(4)},${r.ci95Ns.toFixed(4)},${r.minNs.toFixed(4)},${r.maxNs.toFixed(4)},${r.stddevNs.toFixed(4)},${r.samples}`,
    );
  }

  const sortedKeys: string[] = [];
  for (const key of existing.keys()) {
    sortedKeys.push(key);
  }
  const orderedKeys = sortedKeys.toSorted();
  const lines: string[] = ["name,median_ns,mean_ns,ci95_ns,min_ns,max_ns,stddev_ns,samples"];
  for (const key of orderedKeys) {
    lines.push(existing.get(key) ?? "");
  }
  writeFileSync(path, `${lines.join("\n")}\n`, "utf8");
  console.log(`\nSaved baseline '${name}' to ${path}`);
}

/**
 * Compares two benchmark results using a practical 5% effect threshold plus Welch's two-sample
 * t-test at alpha = 0.05 (using Student's t critical values and Welch-Satterthwaite df).
 */
function verdict(current: BenchmarkResult, base: BaselineRow): string {
  if (!(base.meanNs > 0.0) || !(current.meanNs >= 0.0)) {
    return "n/a";
  }
  const deltaPct = ((current.meanNs - base.meanNs) / base.meanNs) * 100.0;
  if (Math.abs(deltaPct) < NOISE_THRESHOLD_PCT) {
    return "no change";
  }
  const seCurSq = current.samples > 1 ? (current.stddevNs * current.stddevNs) / current.samples : 0;
  const seBaseSq = base.samples > 1 ? (base.stddevNs * base.stddevNs) / base.samples : 0;
  const seCombined = Math.sqrt(seCurSq + seBaseSq);
  if (seCombined === 0.0) {
    return deltaPct < 0 ? "improved" : "REGRESSED";
  }
  const tStat = Math.abs(current.meanNs - base.meanNs) / seCombined;
  const dfNum = (seCurSq + seBaseSq) * (seCurSq + seBaseSq);
  const dfDen =
    (current.samples > 1 ? (seCurSq * seCurSq) / (current.samples - 1) : 0) +
    (base.samples > 1 ? (seBaseSq * seBaseSq) / (base.samples - 1) : 0);
  const df = dfDen > 0.0 ? dfNum / dfDen : 1;
  if (tStat < studentTCrit95(df)) {
    return "within noise";
  }
  return deltaPct < 0 ? "improved" : "REGRESSED";
}

function parseNonNegativeNumber(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid --${name} \`${raw}\`. Expected a non-negative number.`);
  }
  return value;
}

function parsePositiveNumber(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid --${name} \`${raw}\`. Expected a positive number.`);
  }
  return value;
}

function parsePositiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid --${name} \`${raw}\`. Expected a positive integer.`);
  }
  return value;
}

export function runBenchmarks(cases: readonly BenchmarkCase[], argv: readonly string[]): void {
  const parsed = parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      list: { type: "boolean", short: "l", default: false },
      smoke: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
      warmup: { type: "string" },
      measure: { type: "string" },
      samples: { type: "string" },
      "save-baseline": { type: "string" },
      baseline: { type: "string" },
    },
  });

  if (parsed.values.help) {
    console.log(USAGE);
    return;
  }

  const isSmoke = parsed.values.smoke;
  const saveName = parsed.values["save-baseline"];
  if (isSmoke && saveName !== undefined) {
    throw new Error("Cannot combine `--smoke` with `--save-baseline`.");
  }

  const filters: RegExp[] = [];
  for (const pattern of parsed.positionals) {
    filters.push(new RegExp(pattern));
  }
  const selected: BenchmarkCase[] = [];
  if (filters.length === 0) {
    for (const c of cases) {
      selected.push(c);
    }
  } else {
    for (const c of cases) {
      let matched = false;
      for (const regex of filters) {
        if (regex.test(c.name)) {
          matched = true;
          break;
        }
      }
      if (matched) {
        selected.push(c);
      }
    }
  }

  if (selected.length === 0) {
    console.error("No benchmarks matched the provided filter(s).");
    process.exitCode = 1;
    return;
  }

  if (parsed.values.list) {
    for (const c of selected) {
      console.log(c.name);
    }
    return;
  }

  const warmupMs = isSmoke ? 0 : parseNonNegativeNumber(parsed.values.warmup, 150, "warmup");
  const sampleMs = isSmoke ? 1 : parsePositiveNumber(parsed.values.measure, 120, "measure");
  const samples = isSmoke ? 1 : parsePositiveInt(parsed.values.samples, 9, "samples");

  const baseName = parsed.values.baseline;
  const baseMap = baseName !== undefined ? loadBaseline(baseName) : null;

  const header =
    baseMap !== null
      ? `${"Benchmark".padEnd(42)} ${"Mean (ns)".padStart(12)} ${"±CI95".padStart(10)} ${"Base (ns)".padStart(12)} ${"Delta".padStart(9)}  Verdict`
      : `${"Benchmark".padEnd(42)} ${"Mean (ns)".padStart(12)} ${"±CI95".padStart(10)} ${"Median (ns)".padStart(12)} ${"Min (ns)".padStart(12)}`;
  console.log(header);
  console.log("-".repeat(header.length));

  const results: BenchmarkResult[] = [];
  for (const bench of selected) {
    const result = measureCase(bench, warmupMs, sampleMs, samples, isSmoke);
    results.push(result);

    if (baseMap !== null) {
      const base = baseMap.get(bench.name);
      if (base !== undefined) {
        const deltaStr =
          base.meanNs > 0.0
            ? `${(((result.meanNs - base.meanNs) / base.meanNs) * 100.0 >= 0 ? "+" : "") + (((result.meanNs - base.meanNs) / base.meanNs) * 100.0).toFixed(1)}%`
            : "n/a";
        console.log(
          `${result.name.padEnd(42)} ${result.meanNs.toFixed(2).padStart(12)} ${result.ci95Ns.toFixed(2).padStart(10)} ${base.meanNs.toFixed(2).padStart(12)} ${deltaStr.padStart(9)}  ${verdict(result, base)}`,
        );
      } else {
        console.log(
          `${result.name.padEnd(42)} ${result.meanNs.toFixed(2).padStart(12)} ${result.ci95Ns.toFixed(2).padStart(10)} ${"n/a".padStart(12)} ${"n/a".padStart(9)}  new`,
        );
      }
    } else {
      console.log(
        `${result.name.padEnd(42)} ${result.meanNs.toFixed(2).padStart(12)} ${result.ci95Ns.toFixed(2).padStart(10)} ${result.medianNs.toFixed(2).padStart(12)} ${result.minNs.toFixed(2).padStart(12)}`,
      );
    }
  }

  if (saveName !== undefined) {
    saveBaseline(saveName, results);
  }

  // Live-out read of blackhole sink to prevent whole-program dead-store elimination under AOT
  if (readBlackhole() === Number.NEGATIVE_INFINITY) {
    console.log("");
  }
}
