import type { CSSProperties } from "react";
import type { RetentionRow } from "@/lib/metrics";

interface RetentionHeatmapProps {
  rows: RetentionRow[];
}

function heatColor(pct: number): CSSProperties {
  // From light blue (low) to deep blue (high)
  const clamped = Math.max(0, Math.min(1, pct / 100));
  const r = Math.round(219 - clamped * 160);
  const g = Math.round(234 - clamped * 170);
  const b = Math.round(254 - clamped * 50);
  return {
    background: `rgb(${r},${g},${b})`,
    color: clamped > 0.5 ? "#fff" : "#1e293b",
  };
}

export default function RetentionHeatmap({ rows }: RetentionHeatmapProps) {
  return (
    <section aria-label="Cohort retention heatmap">
      <h3 className="card-title">Cohort Retention</h3>
      {rows.length === 0 ? (
        <p style={{ color: "var(--color-text-muted)" }}>No retention data available.</p>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th scope="col">Cohort Date</th>
                <th scope="col">Users (Day 0)</th>
                <th scope="col">Day 1</th>
                <th scope="col">Day 7</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const day1Pct = row.day0 > 0 ? (row.day1 / row.day0) * 100 : 0;
                const day7Pct = row.day0 > 0 ? (row.day7 / row.day0) * 100 : 0;
                return (
                  <tr key={row.cohort_date}>
                    <td style={{ fontWeight: 500 }}>
                      {new Date(row.cohort_date + "T00:00:00Z").toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </td>
                    <td>
                      <span
                        className="retention-cell"
                        style={heatColor(100)}
                        aria-label={`${row.day0} users (100%)`}
                      >
                        {row.day0}
                      </span>
                    </td>
                    <td>
                      <span
                        className="retention-cell"
                        style={heatColor(day1Pct)}
                        aria-label={`${row.day1} users (${day1Pct.toFixed(0)}%)`}
                      >
                        {day1Pct.toFixed(0)}%
                      </span>
                    </td>
                    <td>
                      <span
                        className="retention-cell"
                        style={heatColor(day7Pct)}
                        aria-label={`${row.day7} users (${day7Pct.toFixed(0)}%)`}
                      >
                        {day7Pct.toFixed(0)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
