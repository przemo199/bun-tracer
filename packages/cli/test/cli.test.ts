import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { parseCliArgs, runCli } from "../src/index.ts";

const REPO_ROOT = resolve(import.meta.dir, "../../..");

describe("CLI end-to-end", () => {
  test("--help and --version succeed", async () => {
    let out = "";
    const helpCode = await runCli(["--help"], {
      stdout: (s) => {
        out += s;
      },
      isTty: false,
    });
    expect(helpCode).toBe(0);
    expect(out).toContain("Usage: bun-tracer");

    out = "";
    const verCode = await runCli(["-V"], {
      stdout: (s) => {
        out += s;
      },
      isTty: false,
    });
    expect(verCode).toBe(0);
    expect(out).toContain("bun-tracer 0.1.0");
  });

  test("invalid arguments and invalid YAML return non-zero with helpful stderr", async () => {
    let err = "";
    const badArgs = await runCli(["only-one-arg"], {
      stderr: (s) => {
        err += s;
      },
    });
    expect(badArgs).toBe(2);
    expect(err).toContain("Expected <SCENE_PATH> and <IMAGE_OUTPUT_PATH>");

    err = "";
    const missingScene = await runCli(["nonexistent-scene.yaml", "out/unused.png"], {
      stderr: (s) => {
        err += s;
      },
    });
    expect(missingScene).toBe(1);
    expect(err).toContain("nonexistent-scene.yaml");
  });

  test("renders a small scene in serial and parallel modes to byte-identical PNGs and supports --quiet", async () => {
    const outRoot = resolve(REPO_ROOT, "out");
    await mkdir(outRoot, { recursive: true });
    const tmpDir = await mkdtemp(resolve(outRoot, "test-cli-"));

    try {
      const scenePath = resolve(tmpDir, "mini.yaml");
      const serialOut = resolve(tmpDir, "serial.png");
      const parallelOut = resolve(tmpDir, "parallel.png");

      await Bun.write(
        scenePath,
        `
- add: camera
  width: 60
  height: 40
  field-of-view: 1.0
  from: [0, 1.5, -5]
  to: [0, 0.5, 0]
  up: [0, 1, 0]
- add: light
  at: [-6, 8, -8]
  intensity: [1, 1, 1]
- add: plane
  material:
    reflective: 0.2
    pattern:
      type: checkers
      colors: [[0.9, 0.9, 0.9], [0.2, 0.2, 0.2]]
- add: sphere
  transform:
    - [translate, 0, 1, 0]
  material:
    color: [0.2, 0.6, 0.9]
    specular: 0.8
`,
      );

      let quietOut = "";
      const serialCode = await runCli(["-r", "serial", "-q", scenePath, serialOut], {
        stdout: (s) => {
          quietOut += s;
        },
        isTty: false,
      });
      expect(serialCode).toBe(0);
      expect(quietOut).toBe("");

      let parallelOutLog = "";
      const parallelCode = await runCli(["-r", "parallel", "-w", "2", scenePath, parallelOut], {
        stdout: (s) => {
          parallelOutLog += s;
        },
        isTty: false,
      });
      expect(parallelCode).toBe(0);
      expect(parallelOutLog).toContain("Rendered image in");

      const serialBytes = await Bun.file(serialOut).bytes();
      const parallelBytes = await Bun.file(parallelOut).bytes();
      expect(parallelBytes).toEqual(serialBytes);

      // .ppm output writes valid ASCII P3 PPM (not PNG)
      const ppmOut = resolve(tmpDir, "out.ppm");
      let ttyLog = "";
      const ppmCode = await runCli(["-r", "serial", scenePath, ppmOut], {
        stdout: (s) => {
          ttyLog += s;
        },
        isTty: true,
      });
      expect(ppmCode).toBe(0);
      expect(ttyLog).toContain("[##############################] 100%");
      expect(ttyLog).toContain("Rendered image in");
      const ppmText = await Bun.file(ppmOut).text();
      expect(ppmText.startsWith("P3\n60 40\n255\n")).toBe(true);

      // Output path that is an existing directory fails before rendering
      let dirErr = "";
      const dirCode = await runCli(["-r", "serial", scenePath, tmpDir], {
        stderr: (s) => {
          dirErr += s;
        },
      });
      // Directory path without .png/.ppm fails format validation (exit 2)
      expect(dirCode).toBe(2);
      expect(dirErr).toContain("Unsupported output format");

      const pngDir = resolve(tmpDir, "fake.png");
      await mkdir(pngDir, { recursive: true });
      dirErr = "";
      const pngDirCode = await runCli(["-r", "serial", scenePath, pngDir], {
        stderr: (s) => {
          dirErr += s;
        },
      });
      expect(pngDirCode).toBe(1);
      expect(dirErr).toContain("is a directory");

      // Output path nested under an existing file fails cleanly with exit code 1 (not unhandled throw)
      let nestedErr = "";
      const nestedCode = await runCli(
        ["-r", "serial", scenePath, resolve(scenePath, "nested.png")],
        {
          stdout: () => {},
          stderr: (s) => {
            nestedErr += s;
          },
        },
      );
      expect(nestedCode).toBe(1);
      expect(nestedErr).toContain("error:");

      // Invalid YAML reports SceneError cleanly on stderr
      const badYaml = resolve(tmpDir, "bad.yaml");
      await Bun.write(badYaml, "- add: sphere\n");
      let yamlErr = "";
      const badYamlCode = await runCli([badYaml, resolve(tmpDir, "never.png")], {
        stderr: (s) => {
          yamlErr += s;
        },
      });
      expect(badYamlCode).toBe(1);
      expect(yamlErr).toContain("the scene has no camera");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  test("parseCliArgs validates formats, modes, worker bounds, and rejects invalid flags", () => {
    const okPng = parseCliArgs(["scene.yaml", "out.PNG"]);
    expect(okPng.kind).toBe("run");
    if (okPng.kind === "run") {
      expect(okPng.options.outputFormat).toBe("png");
      expect(okPng.options.renderingMode).toBe("parallel");
    }

    const okPpm = parseCliArgs(["-r", "serial", "scene.yaml", "out.ppm"]);
    expect(okPpm.kind).toBe("run");
    if (okPpm.kind === "run") {
      expect(okPpm.options.outputFormat).toBe("ppm");
      expect(okPpm.options.renderingMode).toBe("serial");
    }

    expect(() => parseCliArgs(["scene.yaml", "out.jpg"])).toThrow("Unsupported output format");
    expect(() => parseCliArgs(["scene.yaml", "out"])).toThrow("Unsupported output format");
    expect(() => parseCliArgs(["scene.yaml", "out/dir.png/"])).toThrow("Invalid output file path");
    expect(() => parseCliArgs(["scene.yaml", "out\\dir.png\\"])).toThrow(
      "Invalid output file path",
    );
    expect(() => parseCliArgs(["  ", "out.png"])).toThrow("Expected non-empty");
    expect(() => parseCliArgs(["-r", "serial", "-w", "2", "scene.yaml", "out.png"])).toThrow(
      "`--workers` can only be used with `--rendering-mode parallel`",
    );
    expect(() => parseCliArgs(["-r", "gpu", "scene.yaml", "out.png"])).toThrow(
      "Invalid --rendering-mode",
    );
    expect(() => parseCliArgs(["--unknown", "scene.yaml", "out.png"])).toThrow();

    for (const badWorkers of ["0", "-1", "2.5", "0x4", "1e2", "NaN", "999"]) {
      expect(() => parseCliArgs([`--workers=${badWorkers}`, "scene.yaml", "out.png"])).toThrow(
        "Invalid --workers",
      );
    }
    expect(() => parseCliArgs(["-w", "-1", "scene.yaml", "out.png"])).toThrow();
  });
});
