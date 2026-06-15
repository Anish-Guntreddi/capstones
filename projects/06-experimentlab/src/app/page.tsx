import Link from 'next/link';
import { SEEDED_EXPERIMENTS } from '@/lib/experiments';

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export default function HomePage() {
  return (
    <div className="container">
      <h1 className="page-title">Experiments</h1>
      <p className="page-subtitle">View and analyze your A/B test results</p>

      {SEEDED_EXPERIMENTS.map((exp) => {
        const [control, treatment] = exp.variants;
        const controlRate = (control.conversions / control.total * 100).toFixed(1);
        const treatmentRate = (treatment.conversions / treatment.total * 100).toFixed(1);

        return (
          <div key={exp.id} className="card">
            <div className="experiment-list-item">
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
                  <h2 className="card-title" style={{ margin: 0 }}>{exp.name}</h2>
                  <span className={`badge badge-${exp.status}`}>{exp.status}</span>
                </div>
                <p className="meta-info">{exp.description}</p>
                <p className="meta-info">
                  Metric: <strong>{exp.metric}</strong> &bull;
                  Started: {formatDate(exp.startDate)}
                  {exp.endDate && ` · Ended: ${formatDate(exp.endDate)}`}
                </p>
                <p className="meta-info">
                  Control: {controlRate}% ({control.conversions}/{control.total}) &nbsp;|&nbsp;
                  Treatment: {treatmentRate}% ({treatment.conversions}/{treatment.total})
                </p>
              </div>
              <Link href={`/experiments/${exp.id}`} className="btn btn-primary">
                View Results
              </Link>
            </div>
          </div>
        );
      })}
    </div>
  );
}
