import { twoProportionZTest } from './stats/frequentist';
import { bayesianAnalysis } from './stats/bayesian';

export interface Variant {
  id: string;
  name: string;
  conversions: number;
  total: number;
}

export interface Experiment {
  id: string;
  name: string;
  description: string;
  status: 'running' | 'completed' | 'paused';
  startDate: string;
  endDate?: string;
  metric: string;
  variants: Variant[];
  alpha: number;
}

export const SEEDED_EXPERIMENTS: Experiment[] = [
  {
    id: 'exp-001',
    name: 'Checkout Button Color',
    description: 'Testing green vs blue checkout button to improve conversion rate',
    status: 'completed',
    startDate: '2024-01-01',
    endDate: '2024-01-15',
    metric: 'checkout_conversion',
    alpha: 0.05,
    variants: [
      { id: 'control', name: 'Control (Blue)', conversions: 200, total: 1000 },
      { id: 'treatment', name: 'Treatment (Green)', conversions: 250, total: 1000 },
    ],
  },
  {
    id: 'exp-002',
    name: 'Homepage Headline Copy',
    description: 'Testing new value proposition headline',
    status: 'running',
    startDate: '2024-02-01',
    metric: 'signup_rate',
    alpha: 0.05,
    variants: [
      { id: 'control', name: 'Original Headline', conversions: 145, total: 2000 },
      { id: 'treatment', name: 'New Headline', conversions: 162, total: 2000 },
    ],
  },
  {
    id: 'exp-003',
    name: 'Pricing Page Layout',
    description: 'Testing simplified pricing page',
    status: 'completed',
    startDate: '2024-03-01',
    endDate: '2024-03-20',
    metric: 'trial_start',
    alpha: 0.05,
    variants: [
      { id: 'control', name: 'Original Layout', conversions: 80, total: 500 },
      { id: 'treatment', name: 'Simplified Layout', conversions: 95, total: 500 },
    ],
  },
];

export function getExperimentResults(experiment: Experiment) {
  const [control, treatment] = experiment.variants;

  const frequentist = twoProportionZTest({
    controlConversions: control.conversions,
    controlTotal: control.total,
    treatmentConversions: treatment.conversions,
    treatmentTotal: treatment.total,
    alpha: experiment.alpha,
  });

  const bayesian = bayesianAnalysis({
    controlConversions: control.conversions,
    controlTotal: control.total,
    treatmentConversions: treatment.conversions,
    treatmentTotal: treatment.total,
    prior: { alpha0: 1, beta0: 1 },
    mcSamples: 100000,
    seed: 42,
  });

  const hasPeeking = experiment.status === 'running';
  const hasMultipleVariants = experiment.variants.length > 2;

  return { frequentist, bayesian, hasPeeking, hasMultipleVariants };
}
