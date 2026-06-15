import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  writeBaseline,
  loadBaseline,
  applyBaseline,
} from "../src/baseline.js";
import { fingerprint } from "../src/config.js";
import type { Finding } from "../src/types.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "shawk-baseline-"));
  dirs.push(d);
  return d;
}

function makeFinding(over: Partial<Finding> = {}): Finding {
  return {
    ruleId: "github-pat",
    severity: "critical",
    path: "src/index.ts",
    line: 1,
    column: 1,
    match: "ghp_****",
    rawMatch: "ghp_1234567890abcdefghijklmnopqrstuvwxyz",
    ...over,
  };
}

describe("baseline", () => {
  it("writes and loads a baseline round-trip", async () => {
    const dir = tmp();
    const file = join(dir, "baseline.json");
    const findings = [makeFinding(), makeFinding({ rawMatch: "another" })];
    const written = await writeBaseline(file, findings, "1.0.0");
    expect(written.fingerprints).toHaveLength(2);

    const loaded = await loadBaseline(file);
    expect(loaded).not.toBeNull();
    expect(loaded!.fingerprints.sort()).toEqual(written.fingerprints.sort());
  });

  it("returns null for a missing baseline file", async () => {
    expect(await loadBaseline(join(tmp(), "missing.json"))).toBeNull();
  });

  it("filters out findings present in the baseline", () => {
    const known = makeFinding();
    const novel = makeFinding({ rawMatch: "novel-secret" });
    const baseline = {
      version: "1.0.0",
      generatedAt: new Date().toISOString(),
      fingerprints: [fingerprint(known)],
    };
    const result = applyBaseline([known, novel], baseline);
    expect(result).toHaveLength(1);
    expect(result[0]!.rawMatch).toBe("novel-secret");
  });

  it("is a no-op with a null baseline", () => {
    const findings = [makeFinding()];
    expect(applyBaseline(findings, null)).toEqual(findings);
  });

  it("dedupes identical findings into one fingerprint", async () => {
    const file = join(tmp(), "baseline.json");
    const written = await writeBaseline(
      file,
      [makeFinding(), makeFinding()],
      "1.0.0",
    );
    expect(written.fingerprints).toHaveLength(1);
  });
});
