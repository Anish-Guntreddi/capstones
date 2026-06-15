import { describe, it, expect } from "vitest";
import { shannonEntropy, findHighEntropyTokens } from "../src/entropy.js";

describe("shannonEntropy", () => {
  it("returns 0 for empty string", () => {
    expect(shannonEntropy("")).toBe(0);
  });

  it("returns 0 for a single repeated character", () => {
    expect(shannonEntropy("aaaaaaaa")).toBe(0);
  });

  it("returns 1 bit for two equally likely symbols", () => {
    expect(shannonEntropy("abab")).toBeCloseTo(1, 5);
  });

  it("returns 2 bits for four equally likely symbols", () => {
    expect(shannonEntropy("abcd")).toBeCloseTo(2, 5);
  });

  it("scores random base64-like tokens above 4.0", () => {
    const token = "aGVsbG8gd29ybGQgdGhpcyBpcyByYW5kb20=";
    expect(shannonEntropy(token)).toBeGreaterThan(4.0);
  });

  it("scores low for low-entropy english words", () => {
    expect(shannonEntropy("password")).toBeLessThan(3.0);
  });
});

describe("findHighEntropyTokens", () => {
  it("flags a long high-entropy token", () => {
    const line = 'const k = "Zx9Kq2Lp7Mn4Bv8Tw1Rj6Yh3Gd5Fa0Sc";';
    const hits = findHighEntropyTokens(line);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]!.entropy).toBeGreaterThanOrEqual(4.0);
  });

  it("does not flag short tokens", () => {
    const line = "let x = abcdef;";
    expect(findHighEntropyTokens(line)).toHaveLength(0);
  });

  it("does not flag low-entropy long tokens", () => {
    const line = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    expect(findHighEntropyTokens(line)).toHaveLength(0);
  });

  it("respects a custom threshold", () => {
    const line = "Zx9Kq2Lp7Mn4Bv8Tw1Rj6Yh3Gd5Fa0Sc";
    expect(
      findHighEntropyTokens(line, { threshold: 6.0, minLength: 20 }),
    ).toHaveLength(0);
  });
});
