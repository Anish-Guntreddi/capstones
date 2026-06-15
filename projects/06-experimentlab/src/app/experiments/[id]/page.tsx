import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SEEDED_EXPERIMENTS, getExperimentResults } from '@/lib/experiments';
import ConversionChart from './ConversionChart';

function formatPct(n: number | null, decimals = 2) {
  if (n === null || !isFinite(n)) return "N/A";
  return `${(n * 100).toFixed(decimals)}%`;
}

function formatNum(n: number, decimals = 4) {
  return n.toFixed(decimals);
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export default async function ExperimentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const experiment = SEEDED_EXPERIMENTS.find((e) => e.id === id);
  if (!experiment) notFound();

  const { frequentist, bayesian, hasPeeking, hasMultipleVariants } =
    getExperimentResults(experiment);

  const chartVariants = experiment.variants.map((v) => ({
    name: v.name,
    conversionRate: v.conversions / v.total,
  }));

  return (
    <div className="container">
      <Link href="/" className="back-link">← Back to Experiments</Link>

      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem' }}>
        <h1 className="page-title" style={{ marginBottom: 0 }}>{experiment.name}</h1>
        <span className={`badge badge-${experiment.status}`}>{experiment.status}</span>
      </div>
      <p className="page-subtitle">{experiment.description}</p>
      <p className="meta-info" style={{ marginBottom: '1.5rem' }}>
        Metric: <strong>{experiment.metric}</strong> &bull;
        Started: {formatDate(experiment.startDate)}
        {experiment.endDate && ` · Ended: ${formatDate(experiment.endDate)}`}
        {' '}&bull; Significance level: α = {experiment.alpha}
      </p>

      {hasPeeking && (
        <div className="warning-box">
          ⚠️ <strong>Peeking Warning:</strong> This experiment is still running. Checking results
          before reaching the planned sample size inflates false positive rates. Consider waiting
          until the target sample size is reached.
        </div>
      )}

      {hasMultipleVariants && (
        <div className="info-box">
          ℹ️ <strong>Multiple Comparisons:</strong> This experiment has more than 2 variants.
          Apply a Bonferroni correction or similar adjustment to control the family-wise error rate.
        </div>
      )}

      {/* Conversion Rate Chart */}
      <div className="card">
        <h2 className="section-title">Conversion Rates</h2>
        <ConversionChart variants={chartVariants} />
        <div style={{ display: 'flex', gap: '2rem', marginTop: '1rem', justifyContent: 'center' }}>
          {experiment.variants.map((v) => (
            <div key={v.id} style={{ textAlign: 'center' }}>
              <div className="stat-value">{formatPct(v.conversions / v.total)}</div>
              <div className="stat-label">{v.name}</div>
              <div className="meta-info">{v.conversions} / {v.total} visitors</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-2">
        {/* Frequentist Results */}
        <div className="card">
          <h2 className="section-title">Frequentist Analysis</h2>
          <div className="stat-row">
            <span>Z-Statistic</span>
            <strong>{formatNum(frequentist.zStatistic)}</strong>
          </div>
          <div className="stat-row">
            <span>P-Value</span>
            <strong>{formatNum(frequentist.pValue)}</strong>
          </div>
          <div className="stat-row">
            <span>Absolute Lift</span>
            <strong>{formatPct(frequentist.absoluteLift)}</strong>
          </div>
          <div className="stat-row">
            <span>Relative Lift</span>
            <strong>{formatPct(frequentist.relativeLift)}</strong>
          </div>
          <div className="stat-row">
            <span>95% CI (Absolute Lift)</span>
            <strong>[{formatPct(frequentist.ciLower)}, {formatPct(frequentist.ciUpper)}]</strong>
          </div>
          <div className="stat-row">
            <span>Verdict</span>
            <strong className={frequentist.isSignificant ? 'significant' : 'not-significant'}>
              {frequentist.isSignificant ? '✓ Significant' : '✗ Not Significant'}
            </strong>
          </div>
        </div>

        {/* Bayesian Results */}
        <div className="card">
          <h2 className="section-title">Bayesian Analysis</h2>
          <div className="stat-row">
            <span>P(Treatment &gt; Control)</span>
            <strong>{formatPct(bayesian.probTreatmentBetter)}</strong>
          </div>
          <div className="stat-row">
            <span>Control 95% Credible Interval</span>
            <strong>
              [{formatPct(bayesian.control.credibleIntervalLower)},
              {' '}{formatPct(bayesian.control.credibleIntervalUpper)}]
            </strong>
          </div>
          <div className="stat-row">
            <span>Treatment 95% Credible Interval</span>
            <strong>
              [{formatPct(bayesian.treatment.credibleIntervalLower)},
              {' '}{formatPct(bayesian.treatment.credibleIntervalUpper)}]
            </strong>
          </div>
          <div className="stat-row">
            <span>Expected Loss (if pick Control)</span>
            <strong>{formatNum(bayesian.expectedLossControl)}</strong>
          </div>
          <div className="stat-row">
            <span>Expected Loss (if pick Treatment)</span>
            <strong>{formatNum(bayesian.expectedLossTreatment)}</strong>
          </div>
          <div className="stat-row">
            <span>Recommendation</span>
            <strong className={bayesian.recommendation === 'treatment' ? 'significant' :
              bayesian.recommendation === 'control' ? 'not-significant' : ''}>
              {bayesian.recommendation.charAt(0).toUpperCase() + bayesian.recommendation.slice(1)}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}
