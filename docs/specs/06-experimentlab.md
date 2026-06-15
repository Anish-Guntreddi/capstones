# ExperimentLab — build spec (delegation brief)

A/B-test analysis: frequentist + Bayesian statistics over experiment data (can reuse InsightFlow's
event store). The portfolio point is statistical depth done correctly, with values validated
against known references.

## Vertical slice 1 (build first, E2E)
Define an experiment (control vs treatment, a conversion metric) → compute per-variant conversion
rates and a frequentist significance test (two-proportion z-test) → display the result with a
verdict (significant / not at alpha).

## Full v1 scope
1. **Experiment model**: experiments, variants, assignments, conversions (Postgres or reuse
   InsightFlow events). Deterministic seed.
2. **Frequentist**: two-proportion z-test (p-value, CI on lift), sample-size / power calculator
   (given baseline, MDE, power, alpha), minimum-detectable-effect.
3. **Bayesian**: Beta-Binomial posteriors per variant, P(treatment > control), credible intervals,
   expected loss. Monte-Carlo or closed-form where available.
4. **Guardrails**: peeking/sequential-testing warning, multiple-comparison note for >2 variants.
5. **UI** (Next.js App Router): experiment list + a results page (conversion bars, posterior
   density, p-value, CI, "prob. to beat control", recommended decision). Clean, accessible.

## Stack
Next.js (TS strict) for UI/API. Statistics in a well-tested module — TS implementation OR a Python
service (uv + scipy/numpy). Prefer a pure, unit-tested stats core either way. Postgres if persisting.

## Verification gates (THE point of this project)
- **Golden statistical values**: every stat function tested against KNOWN references — e.g. a
  textbook two-proportion z-test with a known p-value (within tolerance), a Beta(α,β) posterior
  mean/variance equal to closed-form, a sample-size calc matching a standard formula/online
  calculator, P(B>A) for known Betas matching a high-N Monte-Carlo / closed-form. Cite the
  expected numbers in the tests.
- Determinism: any Monte-Carlo uses a FIXED seed so results are reproducible/asserted.
- E2E: seeded experiment → results page shows the computed numbers; `next build` passes.
- Security: input validation on experiment params, no SQLi, npm/pip audit clean, Semgrep clean.

## Security audit focus
Injection via experiment/metric params, division-by-zero / NaN handling in stats (robustness),
no eval of user formulas, dependency audit.
