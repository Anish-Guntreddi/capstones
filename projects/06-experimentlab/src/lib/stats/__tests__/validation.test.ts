/**
 * Regression tests for input-validation enforcement (Codex review).
 * The zod schemas must be ENFORCED at the function boundary so impossible
 * inputs throw rather than producing NaN / negative n / improper posteriors.
 */
import { describe, it, expect } from 'vitest';
import { twoProportionZTest, sampleSizeCalculator } from '../frequentist';
import { bayesianAnalysis } from '../bayesian';

describe('input validation is enforced', () => {
  it('twoProportionZTest throws when conversions exceed total (101/100)', () => {
    expect(() =>
      twoProportionZTest({
        controlConversions: 101,
        controlTotal: 100,
        treatmentConversions: 100,
        treatmentTotal: 100,
        alpha: 0.05,
      })
    ).toThrow();
  });

  it('sampleSizeCalculator throws when baselineRate + mde exceeds 1 (no negative n)', () => {
    expect(() =>
      sampleSizeCalculator({ baselineRate: 0.8, mde: 0.5, power: 0.8, alpha: 0.05 })
    ).toThrow();
  });

  it('sampleSizeCalculator still returns a positive n for a valid case', () => {
    const r = sampleSizeCalculator({ baselineRate: 0.1, mde: 0.02, power: 0.8, alpha: 0.05 });
    expect(r.nPerArm).toBeGreaterThan(0);
    expect(r.treatmentRate).toBeLessThanOrEqual(1);
  });

  it('bayesianAnalysis throws on conversions > total (would form an improper Beta)', () => {
    expect(() =>
      bayesianAnalysis({
        controlConversions: 2,
        controlTotal: 1,
        treatmentConversions: 1,
        treatmentTotal: 1,
      })
    ).toThrow();
  });

  it('twoProportionZTest reports relativeLift = null when control rate is 0', () => {
    const r = twoProportionZTest({
      controlConversions: 0,
      controlTotal: 100,
      treatmentConversions: 10,
      treatmentTotal: 100,
    });
    expect(r.relativeLift).toBeNull();
  });
});
