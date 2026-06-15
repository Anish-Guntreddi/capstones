import type { FunnelStep } from "@/lib/metrics";

interface FunnelViewProps {
  steps: FunnelStep[];
}

export default function FunnelView({ steps }: FunnelViewProps) {
  const maxCount = steps[0]?.count ?? 1;

  return (
    <section aria-label="Conversion funnel">
      <h3 className="card-title">Conversion Funnel</h3>
      {steps.length === 0 ? (
        <p style={{ color: "var(--color-text-muted)" }}>No funnel data available.</p>
      ) : (
        <div>
          {steps.map((step, i) => {
            const widthPct = maxCount > 0 ? (step.count / maxCount) * 100 : 0;
            return (
              <div key={step.step} className="funnel-bar">
                <div className="funnel-bar-label">
                  <span style={{ color: "var(--color-text-muted)", fontSize: "0.75rem", marginRight: "0.5rem" }}>
                    {i + 1}.
                  </span>
                  <code style={{ fontSize: "0.85rem" }}>{step.step}</code>
                </div>
                <div
                  className="funnel-bar-fill"
                  style={{ width: `${widthPct}%` }}
                  role="img"
                  aria-label={`${step.step}: ${step.count} users`}
                />
                <div className="funnel-bar-count">
                  <strong>{step.count.toLocaleString()}</strong>
                  {i > 0 && (
                    <span style={{ color: "var(--color-danger)", marginLeft: "0.5rem", fontSize: "0.8rem" }}>
                      ↓ {step.dropoff_pct.toFixed(1)}% drop
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {steps.length >= 2 && (
            <div
              style={{
                marginTop: "1.5rem",
                padding: "1rem",
                background: "var(--color-bg)",
                borderRadius: "var(--radius)",
                display: "flex",
                gap: "2rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: "0.25rem" }}>
                  OVERALL CONVERSION
                </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 700, color: "var(--color-success)" }}>
                  {steps[steps.length - 1].count > 0 && steps[0].count > 0
                    ? `${((steps[steps.length - 1].count / steps[0].count) * 100).toFixed(1)}%`
                    : "0%"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: "0.25rem" }}>
                  TOP OF FUNNEL
                </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>
                  {steps[0].count.toLocaleString()}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginBottom: "0.25rem" }}>
                  BOTTOM OF FUNNEL
                </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 700 }}>
                  {steps[steps.length - 1].count.toLocaleString()}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
