@echo off
rem Benchmarks pinned to physical cores at high priority on Windows.
rem Set BENCH_AFFINITY (hex mask, e.g. 0x50) to override default core affinity.
rem Usage:
rem   scripts\bench.cmd [benchmark args]
rem   scripts\bench.cmd --aot [benchmark args]     (builds and runs AOT binary out\bun-tracer-bench.exe)
rem   scripts\bench.cmd --jit [benchmark args]     (runs via bun run JIT)
rem Examples:
rem   scripts\bench.cmd --aot --save-baseline before
rem   scripts\bench.cmd --aot Intersect --baseline before

setlocal
pushd "%~dp0.."

set "MODE=aot"
if "%~1"=="--jit" (
    set "MODE=jit"
    shift
) else if "%~1"=="--aot" (
    set "MODE=aot"
    shift
)

set "BENCH_ARGS="
:collect_args
if "%~1"=="" goto :args_done
set "BENCH_ARGS=%BENCH_ARGS% %1"
shift
goto :collect_args
:args_done

set "AFFINITY_FLAG="
if defined BENCH_AFFINITY (
    set "AFFINITY_FLAG=/AFFINITY %BENCH_AFFINITY%"
) else if %NUMBER_OF_PROCESSORS% GEQ 8 (
    set "AFFINITY_FLAG=/AFFINITY 0x50"
)

if "%MODE%"=="aot" goto :run_aot

start "" /B /WAIT /HIGH %AFFINITY_FLAG% bun run benchmarks\src\main.ts%BENCH_ARGS%
set "BENCH_EXIT=%ERRORLEVEL%"
popd
exit /b %BENCH_EXIT%

:run_aot
if not exist out mkdir out
bun compile --outfile=out\bun-tracer-bench benchmarks\src\main.ts
set "COMPILE_EXIT=%ERRORLEVEL%"
if %COMPILE_EXIT% NEQ 0 (
    popd
    exit /b %COMPILE_EXIT%
)
start "" /B /WAIT /HIGH %AFFINITY_FLAG% out\bun-tracer-bench.exe%BENCH_ARGS%
set "BENCH_EXIT=%ERRORLEVEL%"
popd
exit /b %BENCH_EXIT%
