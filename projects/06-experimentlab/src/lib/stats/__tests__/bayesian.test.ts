import { describe, it, expect } from 'vitest';
import { bayesianAnalysis } from '../bayesian';

describe('Beta posterior statistics', () => {
  it('Beta(8,4) mean = 8/12 = 0.6667 (closed-form)', () => {
    /**
     * Reference: Beta distribution mean = alpha/(alpha+beta)
     * Beta(8, 4): mean = 8/(8+4) = 8/12 = 0.66667
     * variance = 8*4 / (12^2 * 13) = 32 / 1872 = 0.01709...
     */
    const result = bayesianAnalysis({
      controlConversions: 7,
      controlTotal: 10,
      treatmentConversions: 7,
      treatmentTotal: 10,
      prior: { alpha0: 1, beta0: 1 },
      mcSamples: 100000,
      seed: 42,
    });
    expect(result.control.alpha).toBe(8);
    expect(result.control.beta).toBe(4);
    expect(result.control.mean).toBeCloseTo(8 / 12, 6);
    expect(result.control.variance).toBeCloseTo(32 / 1872, 6);
  });

  it('identical arms → P(treatment > control) ≈ 0.5', () => {
    const result = bayesianAnalysis({
      controlConversions: 50,
      controlTotal: 100,
      treatmentConversions: 50,
      treatmentTotal: 100,
      prior: { alpha0: 1, beta0: 1 },
      mcSamples: 200000,
      seed: 42,
    });
    expect(result.probTreatmentBetter).toBeCloseTo(0.5, 1);
  });

  it('clearly better treatment → P(treatment > control) > 0.95', () => {
    const result = bayesianAnalysis({
      controlConversions: 10,
      controlTotal: 100,
      treatmentConversions: 40,
      treatmentTotal: 100,
      prior: { alpha0: 1, beta0: 1 },
      mcSamples: 100000,
      seed: 42,
    });
    expect(result.probTreatmentBetter).toBeGreaterThan(0.999);
    expect(result.recommendation).toBe('treatment');
  });

  it('fixed seed produces reproducible results', () => {
    const params = {
      controlConversions: 30,
      controlTotal: 100,
      treatmentConversions: 40,
      treatmentTotal: 100,
      prior: { alpha0: 1, beta0: 1 },
      mcSamples: 10000,
      seed: 12345,
    };
    const result1 = bayesianAnalysis(params);
    const result2 = bayesianAnalysis(params);
    expect(result1.probTreatmentBetter).toBeCloseTo(result2.probTreatmentBetter, 6);
  });

  it('credible interval contains the mean', () => {
    const result = bayesianAnalysis({
      controlConversions: 30,
      controlTotal: 100,
      treatmentConversions: 40,
      treatmentTotal: 100,
      prior: { alpha0: 1, beta0: 1 },
      mcSamples: 50000,
      seed: 42,
    });
    expect(result.treatment.credibleIntervalLower).toBeLessThan(result.treatment.mean);
    expect(result.treatment.credibleIntervalUpper).toBeGreaterThan(result.treatment.mean);
    expect(result.control.credibleIntervalLower).toBeLessThan(result.control.mean);
    expect(result.control.credibleIntervalUpper).toBeGreaterThan(result.control.mean);
  });
});
