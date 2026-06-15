/**
 * Regression tests for the Codex review findings (round 1).
 * Each `describe` block maps to one numbered finding.
 */
import { describe, it, expect, afterEach } from "vitest";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, basename, isAbsolute } from "node:path";
import { detectLine, RULES } from "../src/detectors/index.js";
import { findHighEntropyTokens } from "../src/entropy.js";
import { collectFiles } from "../src/scanner.js";
import { fingerprint, isAllowlisted, DEFAULT_CONFIG } from "../src/config.js";
import { applyBaseline } from "../src/baseline.js";
import { run } from "../src/run.js";
import type { Finding } from "../src/types.js";

const tmpDirs: string[] = [];
function makeTmp(): string {
  const d = mkdtempSync(join(tmpdir(), "secrethawk-rev-"));
  tmpDirs.push(d);
  return d;
}
afterEach(() => {
  while (tmpDirs.length) {
    try {
      rmSync(tmpDirs.pop()!, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

function ids(line: string): string[] {
  return detectLine(line, {
    enableEntropy: false,
    entropy: { threshold: 4.0, minLength: 20 },
    rules: RULES,
  }).map((m) => m.ruleId);
}

// Fake secrets built by concatenation so no secret-shaped literal exists in
// source (keeps the repo's own security scan clean). Values are syntactically
// valid for their detector but are not real credentials.
const FAKE_GOOGLE_KEY = "AIza" + "SyA1234567890abcdefghijklmnopqrstuv"; // 4 + 35
const FAKE_GHP = "ghp_" + "1234567890abcdefghijklmnopqrstuvwxyz"; // 4 + 36
const FAKE_AWS = "AKIA" + "IOSFODNN7EXAMPLE"; // AWS-documented example id

// 1. gitignore semantics: nested .gitignore must not suppress sibling subtrees;
//    a leading-slash pattern anchors to its own directory.
describe("[1] gitignore semantics", () => {
  it("a nested .gitignore does not suppress files in a sibling subtree", async () => {
    const root = makeTmp();
    mkdirSync(join(root, "a", "b"), { recursive: true });
    mkdirSync(join(root, "a", "c"), { recursive: true });
    // .gitignore inside a/b ignores secret.txt — only within a/b.
    writeFileSync(join(root, "a", "b", ".gitignore"), "secret.txt\n");
    writeFileSync(join(root, "a", "b", "secret.txt"), "ignored");
    writeFileSync(join(root, "a", "c", "secret.txt"), "kept");

    const files = (await collectFiles(root, DEFAULT_CONFIG)).map((p) =>
      p.replace(root, ""),
    );
    expect(files.some((f) => f.includes(join("a", "c", "secret.txt")))).toBe(true);
    expect(files.some((f) => f.includes(join("a", "b", "secret.txt")))).toBe(false);
  });

  it("a leading-slash pattern anchors to the .gitignore directory only", async () => {
    const root = makeTmp();
    mkdirSync(join(root, "sub"), { recursive: true });
    writeFileSync(join(root, ".gitignore"), "/top.txt\n");
    writeFileSync(join(root, "top.txt"), "x"); // anchored → ignored
    writeFileSync(join(root, "sub", "top.txt"), "y"); // not at root → kept
    const files = await collectFiles(root, DEFAULT_CONFIG);
    expect(files.some((f) => f.endsWith(join("sub", "top.txt")))).toBe(true);
    expect(files.some((f) => f.endsWith(join(root, "top.txt")))).toBe(false);
  });
});

// 2. private-key-block fingerprint must distinguish distinct PEM blocks in one file.
describe("[2] PEM fingerprint disambiguation", () => {
  it("two PEM headers on different lines get distinct fingerprints", () => {
    const header = "-----BEGIN RSA PRIVATE KEY-----";
    const a: Finding = {
      ruleId: "private-key-block", severity: "critical",
      path: "keys.pem", line: 1, column: 1, match: header, rawMatch: header,
    };
    const b: Finding = { ...a, line: 25 };
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });

  it("baselining one PEM block does not suppress another in the same file", () => {
    const header = "-----BEGIN RSA PRIVATE KEY-----";
    const a: Finding = {
      ruleId: "private-key-block", severity: "critical",
      path: "keys.pem", line: 1, column: 1, match: header, rawMatch: header,
    };
    const b: Finding = { ...a, line: 25 };
    const baseline = { version: "t", generatedAt: "t", fingerprints: [fingerprint(a)] };
    const remaining = applyBaseline([a, b], baseline);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.line).toBe(25);
  });
});

// 3. regex-on-regex overlap: a single token yields exactly one finding.
describe("[3] overlap suppression across detectors", () => {
  it("api_key = \"AIza...\" yields only google-api-key (not generic too)", () => {
    const out = ids('api_key = "' + FAKE_GOOGLE_KEY + '"');
    expect(out).toEqual(["google-api-key"]);
  });

  it("token = \"ghp_...\" yields only github-pat", () => {
    const out = ids('token = "' + FAKE_GHP + '"');
    expect(out).toEqual(["github-pat"]);
  });
});

// 4. generic rules match unquoted .env / YAML forms.
describe("[4] unquoted secret assignment forms", () => {
  // Values are built by concatenation (no secret-shaped literals in source).
  const longVal = "x".repeat(20);
  it("matches unquoted .env form KEY=value", () => {
    expect(ids("PASSWORD=" + longVal)).toContain("generic-password-assignment");
    expect(ids("API_KEY=" + longVal)).toContain("generic-api-key-assignment");
  });
  it("matches unquoted YAML form key: value", () => {
    expect(ids("password: " + longVal)).toContain("generic-password-assignment");
    expect(ids("api_key: " + longVal)).toContain("generic-api-key-assignment");
  });

  // Negative cases: code expressions must NOT be flagged as secrets. The
  // unquoted branch's restricted charset + terminator excludes property
  // access (`.`) and function calls (`(`).
  it("does NOT flag code expressions (process.env / function calls / property access)", () => {
    expect(ids("const token = process.env.SLACK_TOKEN;")).toEqual([]);
    expect(ids("const pwd = hashPassword(input);")).toEqual([]);
    expect(ids("apiKey = config.get('key')")).toEqual([]);
    expect(ids("password = user.password")).toEqual([]);
    expect(ids("const secret = await getSecret();")).toEqual([]);
  });
});

// 5. entropy detector flags random hex but not repetitive hex.
describe("[5] hex-aware entropy detection", () => {
  it("flags a 40-char uniform random-ish hex token", () => {
    const hex = "0123456789abcdef0123456789abcdef01234567"; // 40 chars, well-distributed
    const hits = findHighEntropyTokens(hex);
    expect(hits.map((h) => h.token)).toContain(hex);
  });
  it("does NOT flag a repetitive hex token", () => {
    const repetitive = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"; // 40 'a'
    const hits = findHighEntropyTokens(repetitive);
    expect(hits).toHaveLength(0);
  });
});

// 6. single-file scan uses the parent dir as config root and yields a relative path.
describe("[6] single-file scan config root + path", () => {
  it("finding.path is the relative file name, not absolute", async () => {
    const root = makeTmp();
    const file = join(root, "leak.txt");
    writeFileSync(file, 'aws = "' + FAKE_AWS + '"\n');
    const res = await run({ path: file, format: "json" });
    expect(res.findings.length).toBeGreaterThan(0);
    const p = res.findings[0]!.path;
    expect(isAbsolute(p)).toBe(false);
    expect(p).toBe(basename(file));
  });

  it("honors a .secrethawk.json in the single file's directory (allowlist suppresses)", async () => {
    const root = makeTmp();
    const file = join(root, "leak.txt");
    writeFileSync(file, 'aws = "' + FAKE_AWS + '"\n');
    writeFileSync(
      join(root, ".secrethawk.json"),
      JSON.stringify({ allowlist: { patterns: [FAKE_AWS] } }),
    );
    const res = await run({ path: file, format: "json" });
    expect(res.findings.find((f) => f.rawMatch === FAKE_AWS)).toBeUndefined();
  });
});

// 7. allowlist regex ReDoS guard: a catastrophic pattern does not hang.
describe("[7] allowlist ReDoS guard", () => {
  it("a catastrophic-backtracking allowlist pattern completes quickly", () => {
    const config = {
      ...DEFAULT_CONFIG,
      allowlist: { paths: [], patterns: ["(a+)+$"] },
    };
    const finding: Finding = {
      ruleId: "x", severity: "low", path: "f", line: 1, column: 1,
      match: "y", rawMatch: "a".repeat(50) + "!",
    };
    const start = Date.now();
    // Must not throw and must not hang (the pattern is rejected by the guard).
    expect(() => isAllowlisted(finding, config)).not.toThrow();
    expect(Date.now() - start).toBeLessThan(1000);
  });
});
