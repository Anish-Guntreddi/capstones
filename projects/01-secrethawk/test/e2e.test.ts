import { describe, it, expect, afterEach } from "vitest";
import { execa } from "execa";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { run } from "../src/run.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, "..");
const CLI_ENTRY = resolve(PROJECT_ROOT, "src/cli.ts");

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function makeDir(): string {
  const d = mkdtempSync(join(tmpdir(), "shawk-e2e-"));
  dirs.push(d);
  return d;
}

// The AWS-documented example key — obviously fake, safe to plant.
const PLANTED_KEY = "AKIA" + "IOSFODNN7EXAMPLE";

async function runCli(args: string[], cwd: string = PROJECT_ROOT) {
  // Run with the project root as cwd so Node can resolve the `tsx` loader from
  // this project's node_modules; scan paths and outputs are absolute, so this
  // does not affect scan behavior.
  return execa(
    "node",
    ["--import", "tsx", CLI_ENTRY, ...args],
    { cwd, reject: false, env: { ...process.env, NO_COLOR: "1" } },
  );
}

describe("end-to-end CLI", () => {
  it("exits 1 and reports the planted secret as JSON (dirty dir)", async () => {
    const dir = makeDir();
    writeFileSync(join(dir, "leak.js"), `const k = "${PLANTED_KEY}";\n`);

    const result = await runCli(["scan", dir, "--format", "json"]);
    expect(result.exitCode).toBe(1);

    const report = JSON.parse(result.stdout);
    expect(report.scannedFiles).toBeGreaterThanOrEqual(1);
    expect(report.findings.length).toBeGreaterThanOrEqual(1);
    const aws = report.findings.find(
      (f: { ruleId: string }) => f.ruleId === "aws-access-key-id",
    );
    expect(aws).toBeDefined();
    expect(aws.match).not.toContain(PLANTED_KEY);
    expect(JSON.stringify(report)).not.toContain(PLANTED_KEY);
  });

  it("exits 0 for a clean directory", async () => {
    const dir = makeDir();
    writeFileSync(
      join(dir, "ok.js"),
      "const port = process.env.PORT;\n",
    );
    const result = await runCli(["scan", dir]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("No secrets detected");
  });

  it("respects a baseline to downgrade known findings (exit 0)", async () => {
    const dir = makeDir();
    writeFileSync(join(dir, "leak.js"), `const k = "${PLANTED_KEY}";\n`);

    // Generate baseline, then re-scan with it.
    const baselineFile = join(dir, "baseline.json");
    const gen = await runCli(
      ["baseline", dir, "--output", baselineFile],
    );
    expect(gen.exitCode).toBe(0);

    const rescan = await runCli(
      ["scan", dir, "--baseline", baselineFile],
    );
    expect(rescan.exitCode).toBe(0);
  });

  it("emits valid SARIF via the CLI", async () => {
    const dir = makeDir();
    writeFileSync(join(dir, "leak.js"), `const k = "${PLANTED_KEY}";\n`);
    const result = await runCli(["scan", dir, "--format", "sarif"]);
    expect(result.exitCode).toBe(1);
    const sarif = JSON.parse(result.stdout);
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs[0].results.length).toBeGreaterThanOrEqual(1);
  });
});

describe("programmatic run()", () => {
  it("returns exit code 1 and findings for a planted secret", async () => {
    const dir = makeDir();
    mkdirSync(join(dir, "nested"), { recursive: true });
    writeFileSync(
      join(dir, "nested", "secret.env"),
      `AWS_KEY=${PLANTED_KEY}\n`,
    );
    const result = await run({ path: dir, format: "json" });
    expect(result.exitCode).toBe(1);
    expect(result.findings.length).toBeGreaterThanOrEqual(1);
  });

  it("returns exit code 0 for a clean tree", async () => {
    const dir = makeDir();
    writeFileSync(join(dir, "a.js"), "export const x = 1;\n");
    const result = await run({ path: dir, format: "json" });
    expect(result.exitCode).toBe(0);
    expect(result.findings).toHaveLength(0);
  });
});
