import { describe, it, expect } from "vitest";
import { scanText, parseIgnorePatterns } from "../src/scanner.js";
import { DEFAULT_DETECT_OPTIONS } from "../src/detectors/index.js";
import { DEFAULT_CONFIG } from "../src/config.js";

const detect = DEFAULT_DETECT_OPTIONS;

describe("scanText", () => {
  it("reports findings with correct line and column", () => {
    const text = ['line one', 'const k = "AKIAIOSFODNN7EXAMPLE";'].join("\n");
    const findings = scanText(text, "f.js", detect, DEFAULT_CONFIG);
    const aws = findings.find((f) => f.ruleId === "aws-access-key-id");
    expect(aws).toBeDefined();
    expect(aws!.line).toBe(2);
    expect(aws!.column).toBe(12);
  });

  it("honors inline secrethawk:allow comments", () => {
    const text = 'const k = "AKIAIOSFODNN7EXAMPLE"; // secrethawk:allow';
    const findings = scanText(text, "f.js", detect, DEFAULT_CONFIG);
    expect(findings).toHaveLength(0);
  });

  it("honors config allowlist patterns", () => {
    const config = {
      ...DEFAULT_CONFIG,
      allowlist: { paths: [], patterns: ["EXAMPLE"] },
    };
    const text = 'const k = "AKIAIOSFODNN7EXAMPLE";';
    expect(scanText(text, "f.js", detect, config)).toHaveLength(0);
  });
});

describe("parseIgnorePatterns", () => {
  it("ignores comments and blanks", () => {
    const patterns = parseIgnorePatterns("# comment\n\n  \ndist\n");
    expect(patterns.some((re) => re.test("dist"))).toBe(true);
  });

  it("matches nested paths", () => {
    const patterns = parseIgnorePatterns("secrets.txt\n");
    expect(patterns.some((re) => re.test("a/b/secrets.txt"))).toBe(true);
  });
});
