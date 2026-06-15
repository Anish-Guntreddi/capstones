import { describe, it, expect } from 'vitest';
import { normalCDF, normalInvCDF } from '../normal';

describe('normalCDF', () => {
  it('Phi(0) = 0.5 exactly', () => {
    expect(normalCDF(0)).toBe(0.5);
  });

  it('Phi(1.96) ≈ 0.975 (Reference: standard normal table)', () => {
    expect(normalCDF(1.96)).toBeCloseTo(0.97500, 4);
  });

  it('Phi(-1) ≈ 0.15866 (Reference: standard normal table)', () => {
    expect(normalCDF(-1)).toBeCloseTo(0.15866, 4);
  });

  it('Phi(1.645) ≈ 0.95 (one-sided 95% critical value)', () => {
    expect(normalCDF(1.645)).toBeCloseTo(0.95, 3);
  });

  it('Phi(2.576) ≈ 0.995', () => {
    expect(normalCDF(2.576)).toBeCloseTo(0.995, 3);
  });

  it('symmetry: Phi(x) + Phi(-x) = 1', () => {
    for (const x of [0.5, 1.0, 2.0, 3.0]) {
      expect(normalCDF(x) + normalCDF(-x)).toBeCloseTo(1, 10);
    }
  });
});

describe('normalInvCDF', () => {
  it('invCDF(0.5) = 0', () => {
    expect(normalInvCDF(0.5)).toBe(0);
  });

  it('invCDF(0.975) ≈ 1.96 (Reference: z_{0.025} = 1.96)', () => {
    expect(normalInvCDF(0.975)).toBeCloseTo(1.96, 2);
  });

  it('invCDF(0.8) ≈ 0.8416 (power z-score for 80% power)', () => {
    expect(normalInvCDF(0.8)).toBeCloseTo(0.8416, 3);
  });

  it('invCDF(0.9) ≈ 1.2816', () => {
    expect(normalInvCDF(0.9)).toBeCloseTo(1.2816, 3);
  });

  it('round-trip: invCDF(CDF(x)) ≈ x', () => {
    for (const x of [-2, -1, 0, 1, 2]) {
      expect(normalInvCDF(normalCDF(x))).toBeCloseTo(x, 3);
    }
  });
});
