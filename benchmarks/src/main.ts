import { runBenchmarks } from "./harness.ts";
import { allBenchmarks } from "./suites.ts";

runBenchmarks(allBenchmarks(), Bun.argv.slice(2));
