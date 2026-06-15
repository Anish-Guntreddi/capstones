import { describe, it, expect } from "vitest";
import { buildSarif } from "../src/report/sarif.js";
import type { Finding } from "../src/types.js";

const finding: Finding = {
  ruleId: "aws-access-key-id",
  severity: "high",
  path: "src/config.js",
  line: 4,
  column: 23,
  match: "AKIA**************LE",
  rawMatch: "AKIAIOSFODNN7EXAMPLE",
};

describe("buildSarif", () => {
  const sarif = buildSarif([finding], "1.0.0");

  it("has the SARIF 2.1.0 top-level shape", () => {
    expect(sarif.version).toBe("2.1.0");
    expect(typeof sarif.$schema).toBe("string");
    expect(Array.isArray(sarif.runs)).toBe(true);
    expect(sarif.runs).toHaveLength(1);
  });

  it("includes a tool driver with name and rules", () => {
    const driver = sarif.runs[0]!.tool.driver;
    expect(driver.name).toBe("SecretHawk");
    expect(driver.rules.length).toBeGreaterThan(0);
    for (const rule of driver.rules) {
      expect(rule.id).toBeTruthy();
      expect(rule.shortDescription.text).toBeTruthy();
      expect(["none", "note", "warning", "error"]).toContain(
        rule.defaultConfiguration.level,
      );
    }
  });

  it("emits a result with required location fields", () => {
    const results = sarif.runs[0]!.results;
    expect(results).toHaveLength(1);
    const r = results[0]!;
    expect(r.ruleId).toBe("aws-access-key-id");
    expect(r.level).toBe("error");
    expect(r.message.text).toContain("aws-access-key-id");
    const loc = r.locations[0]!.physicalLocation;
    expect(loc.artifactLocation.uri).toBe("src/config.js");
    expect(loc.region.startLine).toBe(4);
    expect(loc.region.startColumn).toBe(23);
  });

  it("never leaks the raw secret in the message", () => {
    const text = sarif.runs[0]!.results[0]!.message.text;
    expect(text).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });
});
