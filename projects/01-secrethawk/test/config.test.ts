import { describe, it, expect } from "vitest";
import {
  ConfigSchema,
  globToRegExp,
  isAllowlisted,
  fingerprint,
  DEFAULT_CONFIG,
} from "../src/config.js";
import type { Finding } from "../src/types.js";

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

describe("globToRegExp", () => {
  it("matches single-segment wildcards", () => {
    expect(globToRegExp("*.test.ts").test("foo.test.ts")).toBe(true);
    expect(globToRegExp("*.test.ts").test("a/foo.test.ts")).toBe(false);
  });

  it("matches deep wildcards", () => {
    expect(globToRegExp("**/fixtures/**").test("a/b/fixtures/c.js")).toBe(true);
    expect(globToRegExp("src/**").test("src/a/b.ts")).toBe(true);
  });
});

describe("ConfigSchema", () => {
  it("applies defaults for an empty object", () => {
    const c = ConfigSchema.parse({});
    expect(c.allowlist.paths).toEqual([]);
    expect(c.entropy.threshold).toBe(4.0);
  });

  it("rejects malformed config", () => {
    expect(() => ConfigSchema.parse({ entropy: { threshold: "x" } })).toThrow();
  });
});

describe("isAllowlisted", () => {
  it("suppresses by path glob", () => {
    const config = ConfigSchema.parse({
      allowlist: { paths: ["**/fixtures/**"], patterns: [] },
    });
    const f = makeFinding({ path: "test/fixtures/secret.js" });
    expect(isAllowlisted(f, config)).toBe(true);
  });

  it("suppresses by regex pattern on raw match", () => {
    const config = ConfigSchema.parse({
      allowlist: { paths: [], patterns: ["EXAMPLE"] },
    });
    const f = makeFinding({ rawMatch: "AKIAIOSFODNN7EXAMPLE" });
    expect(isAllowlisted(f, config)).toBe(true);
  });

  it("does not suppress unrelated findings", () => {
    const config = ConfigSchema.parse({
      allowlist: { paths: ["docs/**"], patterns: ["NOPE"] },
    });
    expect(isAllowlisted(makeFinding(), config)).toBe(false);
  });

  it("default config suppresses nothing", () => {
    expect(isAllowlisted(makeFinding(), DEFAULT_CONFIG)).toBe(false);
  });
});

describe("fingerprint", () => {
  it("is stable across line shifts", () => {
    const a = makeFinding({ line: 1 });
    const b = makeFinding({ line: 99, column: 50 });
    expect(fingerprint(a)).toBe(fingerprint(b));
  });

  it("differs for different secrets", () => {
    const a = makeFinding({ rawMatch: "secret-a" });
    const b = makeFinding({ rawMatch: "secret-b" });
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });
});
