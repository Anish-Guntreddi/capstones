import { createPRNG } from './prng';
import { z } from 'zod';

export const BetaPriorSchema = z.object({
  alpha0: z.number().positive().default(1),
  beta0: z.number().positive().default(1),
});

export const BayesianInputSchema = z
  .object({
    controlConversions: z.number().int().nonnegative(),
    controlTotal: z.number().int().nonnegative(),
    treatmentConversions: z.number().int().nonnegative(),
    treatmentTotal: z.number().int().nonnegative(),
    prior: BetaPriorSchema.default({ alpha0: 1, beta0: 1 }),
    mcSamples: z.number().int().min(1000).max(1000000).default(100000),
    seed: z.number().int().default(42),
  })
  .refine(
    (d) =>
      d.controlConversions <= d.controlTotal &&
      d.treatmentConversions <= d.treatmentTotal,
    { message: 'conversions cannot exceed total (would form an improper Beta posterior)' }
  );

export type BayesianInput = z.infer<typeof BayesianInputSchema>;

export interface BetaPosterior {
  alpha: number;  // alpha0 + conversions
  beta: number;   // beta0 + (total - conversions)
  mean: number;   // alpha / (alpha + beta)
  variance: number; // alpha*beta / ((alpha+beta)^2 * (alpha+beta+1))
  credibleIntervalLower: number; // 2.5th percentile
  credibleIntervalUpper: number; // 97.5th percentile
}

export interface BayesianResult {
  control: BetaPosterior;
  treatment: BetaPosterior;
  probTreatmentBetter: number;  // P(treatment > control)
  expectedLossControl: number;   // Expected loss if we pick control
  expectedLossTreatment: number; // Expected loss if we pick treatment
  recommendation: 'treatment' | 'control' | 'inconclusive';
}

/**
 * Sample from Beta(a, b) using gamma sampling.
 * Beta = Gamma(a) / (Gamma(a) + Gamma(b))
 */
function sampleBeta(a: number, b: number, rand: () => number): number {
  const ga = sampleGamma(a, rand);
  const gb = sampleGamma(b, rand);
  return ga / (ga + gb);
}

/**
 * Sample from Gamma(shape, 1) using Marsaglia-Tsang method.
 * Reference: Marsaglia & Tsang (2000) "A Simple Method for Generating Gamma Variables"
 */
function sampleGamma(shape: number, rand: () => number): number {
  if (shape < 1) {
    return sampleGamma(1 + shape, rand) * Math.pow(rand(), 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  while (true) {
    let x: number, v: number;
    do {
      x = boxMullerNormal(rand);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rand();
    if (u < 1 - 0.0331 * (x * x) * (x * x)) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

let _hasSpare = false;
let _spare = 0;

function boxMullerNormal(rand: () => number): number {
  if (_hasSpare) {
    _hasSpare = false;
    return _spare;
  }
  let u: number, v: number, s: number;
  do {
    u = rand() * 2 - 1;
    v = rand() * 2 - 1;
    s = u * u + v * v;
  } while (s >= 1 || s === 0);
  const mul = Math.sqrt(-2 * Math.log(s) / s);
  _spare = v * mul;
  _hasSpare = true;
  return u * mul;
}

/**
 * Beta posterior credible interval via quantile inversion (binary search on CDF).
 */
function betaQuantile(p: number, a: number, b: number): number {
  let lo = 0, hi = 1;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (betaCDF(mid, a, b) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Regularized incomplete beta function via continued fraction (Lentz method).
 * Reference: Numerical Recipes in C, 2nd ed., Section 6.4
 */
function betaCDF(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const lbeta = logGamma(a) + logGamma(b) - logGamma(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta);

  if (x > (a + 1) / (a + b + 2)) {
    return 1 - betaCDF(1 - x, b, a);
  }

  const eps = 1e-10;
  const maxIter = 200;

  let fPrev = eps;
  let C = fPrev;
  let D = 0;

  for (let m = 0; m <= maxIter; m++) {
    const d_even = m === 0 ? 1 :
      (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    D = 1 + d_even * D;
    if (Math.abs(D) < eps) D = eps;
    C = 1 + d_even / C;
    if (Math.abs(C) < eps) C = eps;
    D = 1 / D;
    fPrev *= C * D;

    const d_odd = -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    D = 1 + d_odd * D;
    if (Math.abs(D) < eps) D = eps;
    C = 1 + d_odd / C;
    if (Math.abs(C) < eps) C = eps;
    D = 1 / D;
    const delta = C * D;
    fPrev *= delta;

    if (Math.abs(delta - 1) < eps) break;
  }

  return front * fPrev / a;
}

/** Lanczos approximation of log-gamma */
function logGamma(x: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function makePosterior(
  conversions: number, total: number,
  alpha0: number, beta0: number
): BetaPosterior {
  const failures = total - conversions;
  const alpha = alpha0 + conversions;
  const beta = beta0 + failures;
  const mean = alpha / (alpha + beta);
  const variance = (alpha * beta) / ((alpha + beta) ** 2 * (alpha + beta + 1));
  const credibleIntervalLower = betaQuantile(0.025, alpha, beta);
  const credibleIntervalUpper = betaQuantile(0.975, alpha, beta);
  return { alpha, beta, mean, variance, credibleIntervalLower, credibleIntervalUpper };
}

/**
 * Bayesian Beta-Binomial analysis.
 * P(treatment > control) via fixed-seed Monte Carlo.
 */
export function bayesianAnalysis(input: BayesianInput): BayesianResult {
  // Enforce conversions <= total so we never build an improper Beta posterior.
  const { controlConversions, controlTotal, treatmentConversions, treatmentTotal,
          prior, mcSamples, seed } = BayesianInputSchema.parse(input);

  const { alpha0, beta0 } = prior;

  const control = makePosterior(controlConversions, controlTotal, alpha0, beta0);
  const treatment = makePosterior(treatmentConversions, treatmentTotal, alpha0, beta0);

  // Reset Box-Muller state for reproducibility
  _hasSpare = false;
  _spare = 0;

  const rand = createPRNG(seed);

  let treatmentWins = 0;
  let lossIfControl = 0;
  let lossIfTreatment = 0;

  for (let i = 0; i < mcSamples; i++) {
    const sc = sampleBeta(control.alpha, control.beta, rand);
    const st = sampleBeta(treatment.alpha, treatment.beta, rand);
    if (st > sc) {
      treatmentWins++;
      lossIfControl += st - sc;
    } else {
      lossIfTreatment += sc - st;
    }
  }

  const probTreatmentBetter = treatmentWins / mcSamples;
  const expectedLossControl = lossIfControl / mcSamples;
  const expectedLossTreatment = lossIfTreatment / mcSamples;

  let recommendation: 'treatment' | 'control' | 'inconclusive';
  if (probTreatmentBetter > 0.95) recommendation = 'treatment';
  else if (probTreatmentBetter < 0.05) recommendation = 'control';
  else recommendation = 'inconclusive';

  return {
    control, treatment, probTreatmentBetter,
    expectedLossControl, expectedLossTreatment, recommendation,
  };
}
