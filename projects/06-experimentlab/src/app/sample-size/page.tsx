'use client';

import { useState } from 'react';
import { sampleSizeCalculator } from '@/lib/stats/frequentist';

interface FormState {
  baselineRate: string;
  mde: string;
  power: string;
  alpha: string;
}

export default function SampleSizePage() {
  const [form, setForm] = useState<FormState>({
    baselineRate: '0.10',
    mde: '0.02',
    power: '0.80',
    alpha: '0.05',
  });

  const handleChange = (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const baselineRate = parseFloat(form.baselineRate);
  const mde = parseFloat(form.mde);
  const power = parseFloat(form.power);
  const alpha = parseFloat(form.alpha);

  let result = null;
  let error = null;
  if (
    !isNaN(baselineRate) && !isNaN(mde) && !isNaN(power) && !isNaN(alpha) &&
    baselineRate > 0 && baselineRate < 1 && mde > 0 && power > 0.5 && alpha > 0
  ) {
    try {
      result = sampleSizeCalculator({ baselineRate, mde, power, alpha });
    } catch {
      error = 'Invalid inputs. Please check your values.';
    }
  }

  return (
    <div className="container">
      <h1 className="page-title">Sample Size Calculator</h1>
      <p className="page-subtitle">
        Calculate the required sample size for your A/B test using the two-proportion z-test formula.
      </p>

      <div className="grid-2">
        <div className="card">
          <h2 className="section-title">Parameters</h2>

          <div className="form-group">
            <label>Baseline Conversion Rate</label>
            <input
              type="number"
              min="0.001"
              max="0.999"
              step="0.001"
              value={form.baselineRate}
              onChange={handleChange('baselineRate')}
            />
            <span className="meta-info">Current conversion rate (e.g. 0.10 = 10%)</span>
          </div>

          <div className="form-group">
            <label>Minimum Detectable Effect (MDE)</label>
            <input
              type="number"
              min="0.0001"
              max="1"
              step="0.001"
              value={form.mde}
              onChange={handleChange('mde')}
            />
            <span className="meta-info">Absolute lift to detect (e.g. 0.02 = 2pp)</span>
          </div>

          <div className="form-group">
            <label>Statistical Power</label>
            <input
              type="number"
              min="0.5"
              max="0.9999"
              step="0.01"
              value={form.power}
              onChange={handleChange('power')}
            />
            <span className="meta-info">Probability of detecting a true effect (e.g. 0.80 = 80%)</span>
          </div>

          <div className="form-group">
            <label>Significance Level (α)</label>
            <input
              type="number"
              min="0.001"
              max="0.5"
              step="0.001"
              value={form.alpha}
              onChange={handleChange('alpha')}
            />
            <span className="meta-info">False positive rate threshold (e.g. 0.05 = 5%)</span>
          </div>
        </div>

        <div className="card">
          <h2 className="section-title">Results</h2>

          {error && <div className="warning-box">{error}</div>}

          {result && (
            <>
              <div className="result-box" style={{ marginTop: 0, marginBottom: '1.5rem' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '2.5rem', fontWeight: 700, color: '#1a1a2e' }}>
                    {result.nPerArm.toLocaleString()}
                  </div>
                  <div className="stat-label">visitors per arm</div>
                </div>
              </div>

              <div className="stat-row">
                <span>Control arm size</span>
                <strong>{result.nPerArm.toLocaleString()}</strong>
              </div>
              <div className="stat-row">
                <span>Treatment arm size</span>
                <strong>{result.nPerArm.toLocaleString()}</strong>
              </div>
              <div className="stat-row">
                <span>Total sample size</span>
                <strong>{result.totalN.toLocaleString()}</strong>
              </div>
              <div className="stat-row">
                <span>Baseline rate</span>
                <strong>{(baselineRate * 100).toFixed(1)}%</strong>
              </div>
              <div className="stat-row">
                <span>Treatment rate (baseline + MDE)</span>
                <strong>{(result.treatmentRate * 100).toFixed(1)}%</strong>
              </div>
              <div className="stat-row">
                <span>Absolute MDE</span>
                <strong>+{(mde * 100).toFixed(2)} pp</strong>
              </div>
              <div className="stat-row">
                <span>Relative MDE</span>
                <strong>+{((mde / baselineRate) * 100).toFixed(1)}%</strong>
              </div>
            </>
          )}

          {!result && !error && (
            <p className="meta-info">Enter valid parameters to see the required sample size.</p>
          )}
        </div>
      </div>

      <div className="card">
        <h2 className="section-title">How It Works</h2>
        <p style={{ fontSize: '0.9rem', color: '#495057', lineHeight: 1.7 }}>
          This calculator uses the two-proportion z-test formula from Fleiss, Levin & Paik (2003):<br />
          <code style={{ background: '#f8f9fa', padding: '0.2rem 0.5rem', borderRadius: '3px', display: 'inline-block', margin: '0.5rem 0' }}>
            n = (z_α/2 + z_β)² × (p₁(1−p₁) + p₂(1−p₂)) / (p₂−p₁)²
          </code>
          <br />
          where p₁ is the baseline rate, p₂ = p₁ + MDE, z_α/2 is the critical value for the
          significance level, and z_β is the power z-score.
        </p>
      </div>
    </div>
  );
}
