import { normalCDF, normalInvCDF } from './normal';
import { z } from 'zod';

export const TwoProportionInputSchema = z
  .object({
    controlConversions: z.number().int().nonnegative(),
    controlTotal: z.number().int().nonnegative(),
    treatmentConversions: z.number().int().nonnegative(),
    treatmentTotal: z.number().int().nonnegative(),
    alpha: z.number().min(0.001).max(0.5).default(0.05),
  })
  .refine(
    (d) =>
      d.controlConversions <= d.controlTotal &&
      d.treatmentConversions <= d.treatmentTotal,
    { message: 'conversions cannot exceed total for either arm' }
  );

export type TwoProportionInput = z.infer<typeof TwoProportionInputSchema>;

export interface TwoProportionResult {
  controlRate: number;
  treatmentRate: number;
  absoluteLift: number;
  /** null when the control rate is 0 (relative change is undefined, not 0). */
  relativeLift: number | null;
  zStatistic: number;
  pValue: number;
  ciLower: number;
  ciUpper: number;
  isSignificant: boolean;
  error?: string;
}

/**
 * Two-proportion z-test (two-sided).
 *
 * Formula: z = (p1 - p2) / sqrt(p_pool * (1-p_pool) * (1/n1 + 1/n2))
 * where p_pool = (x1 + x2) / (n1 + n2)
 *
 * Reference: Fleiss, Levin, Paik "Statistical Methods for Rates and Proportions"
 * 3rd ed., p. 30-31.
 *
 * CI on absolute lift: (p1 - p2) ± z_{alpha/2} * sqrt(p1*(1-p1)/n1 + p2*(1-p2)/n2)
 */
export function twoProportionZTest(input: TwoProportionInput): TwoProportionResult {
  // Enforce input validity (conversions <= total, alpha range). Throws ZodError
  // on impossible inputs rather than emitting NaN/garbage.
  const { controlConversions: x1, controlTotal: n1,
          treatmentConversions: x2, treatmentTotal: n2, alpha } =
    TwoProportionInputSchema.parse(input);

  // Guard: zero samples (valid input, but undefined rates)
  if (n1 === 0 || n2 === 0) {
    return {
      controlRate: 0, treatmentRate: 0, absoluteLift: 0, relativeLift: null,
      zStatistic: 0, pValue: 1, ciLower: 0, ciUpper: 0, isSignificant: false,
      error: 'Sample size must be > 0',
    };
  }

  const p1 = x1 / n1; // control rate
  const p2 = x2 / n2; // treatment rate

  const absoluteLift = p2 - p1;
  const relativeLift = p1 === 0 ? null : absoluteLift / p1;

  // Pooled proportion under H0
  const pPool = (x1 + x2) / (n1 + n2);

  // Guard: no variance (both rates are 0 or 1)
  const variance = pPool * (1 - pPool) * (1 / n1 + 1 / n2);
  if (variance === 0 || !isFinite(variance)) {
    return {
      controlRate: p1, treatmentRate: p2, absoluteLift,
      relativeLift, zStatistic: 0, pValue: 1,
      ciLower: absoluteLift, ciUpper: absoluteLift, isSignificant: false,
    };
  }

  const zStatistic = absoluteLift / Math.sqrt(variance);
  // Two-sided p-value
  const pValue = 2 * (1 - normalCDF(Math.abs(zStatistic)));

  // CI on absolute lift (unpooled variance)
  const seUnpooled = Math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2);
  const zCrit = normalInvCDF(1 - alpha / 2);
  const ciLower = absoluteLift - zCrit * seUnpooled;
  const ciUpper = absoluteLift + zCrit * seUnpooled;

  return {
    controlRate: p1,
    treatmentRate: p2,
    absoluteLift,
    relativeLift,
    zStatistic,
    pValue,
    ciLower,
    ciUpper,
    isSignificant: pValue < alpha,
  };
}

export const SampleSizeInputSchema = z
  .object({
    baselineRate: z.number().min(0.001).max(0.999),
    mde: z.number().min(0.0001).max(1),
    power: z.number().min(0.5).max(0.9999).default(0.8),
    alpha: z.number().min(0.001).max(0.5).default(0.05),
  })
  .refine((d) => d.baselineRate + d.mde <= 0.999, {
    message: 'baselineRate + mde must be <= 0.999 (treatment rate must stay within (0,1))',
  });

export type SampleSizeInput = z.infer<typeof SampleSizeInputSchema>;

export interface SampleSizeResult {
  nPerArm: number;
  totalN: number;
  treatmentRate: number;
}

/**
 * Sample size for two-proportion test.
 *
 * n = (z_{alpha/2} + z_{beta})^2 * (p1*(1-p1) + p2*(1-p2)) / (p2-p1)^2
 *
 * Reference: Fleiss, Levin & Paik (2003), Chapter 4, eq. 4.24
 * Standard formula used by G*Power and most online calculators.
 */
export function sampleSizeCalculator(input: SampleSizeInput): SampleSizeResult {
  // Enforce validity (treatment rate stays in (0,1)) so n is never negative.
  const { baselineRate: p1, mde, power, alpha } = SampleSizeInputSchema.parse(input);
  const p2 = p1 + mde;

  const zAlpha = normalInvCDF(1 - alpha / 2);
  const zBeta = normalInvCDF(power);

  const numerator = Math.pow(zAlpha + zBeta, 2) * (p1 * (1 - p1) + p2 * (1 - p2));
  const denominator = Math.pow(p2 - p1, 2);

  const nPerArm = Math.ceil(numerator / denominator);

  return {
    nPerArm,
    totalN: nPerArm * 2,
    treatmentRate: p2,
  };
}

export const MdeInputSchema = z.object({
  baselineRate: z.number().min(0.001).max(0.999),
  sampleSizePerArm: z.number().int().positive(),
  power: z.number().min(0.5).max(0.9999).default(0.8),
  alpha: z.number().min(0.001).max(0.5).default(0.05),
});

/**
 * Minimum Detectable Effect: solve sample size formula for MDE.
 * Uses binary search over MDE values.
 */
export function minimumDetectableEffect(input: z.infer<typeof MdeInputSchema>): number {
  const { baselineRate, sampleSizePerArm, power, alpha } = MdeInputSchema.parse(input);
  const zAlpha = normalInvCDF(1 - alpha / 2);
  const zBeta = normalInvCDF(power);

  // Binary search for MDE
  let lo = 0.0001;
  let hi = Math.min(1 - baselineRate, 0.9999);

  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const p2 = baselineRate + mid;
    const n = (zAlpha + zBeta) ** 2 * (baselineRate * (1 - baselineRate) + p2 * (1 - p2)) / mid ** 2;
    if (n > sampleSizePerArm) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
