import { describe, it, expect } from "vitest";
import { detectLine } from "../src/detectors/index.js";
import { RULES } from "../src/detectors/rules.js";

function ruleIds(line: string): string[] {
  return detectLine(line, {
    enableEntropy: false,
    entropy: { threshold: 4.0, minLength: 20 },
    rules: RULES,
  }).map((m) => m.ruleId);
}

describe("regex detectors (positive cases)", () => {
  const cases: Array<[string, string]> = [
    ["aws-access-key-id", 'const k = "AKIAIOSFODNN7EXAMPLE";'],
    [
      "aws-secret-access-key",
      'aws_secret_access_key = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"',
    ],
    ["github-pat", 'token = "ghp_1234567890abcdefghijklmnopqrstuvwxyz"'],
    [
      "slack-token",
      'slack = "xoxb-000000000000-000000000000-EXAMPLEFAKESLACKTOKEN"',
    ],
    ["google-api-key", 'key = "AIzaSyA1234567890abcdefghijklmnopqrstuv"'],
    ["private-key-block", "-----BEGIN RSA PRIVATE KEY-----"],
    [
      "jwt",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123456ghiJKL",
    ],
    ["generic-password-assignment", 'password = "hunter2hunter2"'],
    ["generic-api-key-assignment", 'api_key = "sk_test_abcdefgh12345678"'],
  ];

  for (const [expectedRule, line] of cases) {
    it(`detects ${expectedRule}`, () => {
      expect(ruleIds(line)).toContain(expectedRule);
    });
  }
});

describe("regex detectors (negative cases)", () => {
  const negatives: string[] = [
    "const greeting = 'hello world';",
    "let count = 42;",
    "// just a comment about passwords in general",
    'const url = "https://example.com/path";',
    "function akiaLooksLikeButIsNot() {}",
  ];

  for (const line of negatives) {
    it(`does not flag: ${line}`, () => {
      expect(ruleIds(line)).toHaveLength(0);
    });
  }
});

describe("redaction in matches", () => {
  it("never returns the full raw secret in the redacted field", () => {
    const line = 'token = "ghp_1234567890abcdefghijklmnopqrstuvwxyz"';
    const matches = detectLine(line, {
      enableEntropy: false,
      entropy: { threshold: 4.0, minLength: 20 },
      rules: RULES,
    });
    const ghp = matches.find((m) => m.ruleId === "github-pat");
    expect(ghp).toBeDefined();
    expect(ghp!.match).not.toBe(ghp!.rawMatch);
    expect(ghp!.match).toContain("*");
  });
});

describe("entropy detector integration", () => {
  it("flags a high-entropy token not covered by a named rule", () => {
    const line = 'const blob = "Zx9Kq2Lp7Mn4Bv8Tw1Rj6Yh3Gd5Fa0Sc";';
    const matches = detectLine(line, {
      enableEntropy: true,
      entropy: { threshold: 4.0, minLength: 20 },
      rules: RULES,
    });
    expect(matches.some((m) => m.ruleId === "high-entropy-string")).toBe(true);
  });

  it("does not double-report a token already matched by a named rule", () => {
    const line = 'key = "AIzaSyA1234567890abcdefghijklmnopqrstuv"';
    const matches = detectLine(line, {
      enableEntropy: true,
      entropy: { threshold: 3.0, minLength: 20 },
      rules: RULES,
    });
    const google = matches.filter((m) => m.ruleId === "google-api-key");
    const entropy = matches.filter((m) => m.ruleId === "high-entropy-string");
    expect(google).toHaveLength(1);
    // The google key span should be claimed, so no overlapping entropy hit.
    expect(entropy).toHaveLength(0);
  });
});
