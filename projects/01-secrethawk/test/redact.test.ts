import { describe, it, expect } from "vitest";
import { redact } from "../src/redact.js";

describe("redact", () => {
  it("masks the middle, keeping first 4 and last 2", () => {
    expect(redact("AKIAIOSFODNN7EXAMPLE")).toBe("AKIA**************LE");
  });

  it("fully masks short secrets", () => {
    expect(redact("abc")).toBe("***");
    expect(redact("abcdef")).toBe("******");
  });

  it("returns empty for empty input", () => {
    expect(redact("")).toBe("");
  });

  it("never contains the full original secret", () => {
    const secret = "ghp_1234567890abcdefghijklmnopqrstuvwxyz";
    const out = redact(secret);
    expect(out).not.toContain(secret);
    expect(out.length).toBe(secret.length);
  });
});
