import { getRetention } from "@/lib/metrics";
import RetentionHeatmap from "@/components/RetentionHeatmap";

export const dynamic = "force-dynamic";

export default async function RetentionPage() {
  const from = new Date("2024-01-01T00:00:00Z");
  const to = new Date("2024-01-14T23:59:59Z");

  const retentionData = await getRetention(from, to);

  // Average retention rates across cohorts
  const avgDay1 =
    retentionData.length > 0
      ? retentionData.reduce((s, r) => s + (r.day0 > 0 ? r.day1 / r.day0 : 0), 0) /
        retentionData.length
      : 0;
  const avgDay7 =
    retentionData.length > 0
      ? retentionData.reduce((s, r) => s + (r.day0 > 0 ? r.day7 / r.day0 : 0), 0) /
        retentionData.length
      : 0;

  return (
    <>
      <div className="page-header">
        <h1>Retention Analysis</h1>
        <p>Cohort retention matrix — Day 0, Day 1, Day 7 (Jan 1–14, 2024)</p>
      </div>

      <div className="grid-3" style={{ marginBottom: "1.5rem" }}>
        <div className="card">
          <div className="card-title">Avg Day-1 Retention</div>
          <div className="stat-value" style={{ color: "var(--color-success)" }}>
            {(avgDay1 * 100).toFixed(1)}%
          </div>
          <div className="stat-label">Users returning on Day 1</div>
        </div>
        <div className="card">
          <div className="card-title">Avg Day-7 Retention</div>
          <div className="stat-value" style={{ color: "var(--color-primary)" }}>
            {(avgDay7 * 100).toFixed(1)}%
          </div>
          <div className="stat-label">Users returning on Day 7</div>
        </div>
        <div className="card">
          <div className="card-title">Cohorts Tracked</div>
          <div className="stat-value">{retentionData.length}</div>
          <div className="stat-label">Total user cohorts</div>
        </div>
      </div>

      <div className="card">
        <RetentionHeatmap rows={retentionData} />
      </div>

      <div className="card" style={{ marginTop: "1.5rem" }}>
        <h3 className="card-title">How to read this</h3>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-muted)", lineHeight: 1.6 }}>
          Each row is a user cohort — people who first signed up on that date.
          <strong> Day 0</strong> shows the cohort size.
          <strong> Day 1</strong> shows the % who returned the next day.
          <strong> Day 7</strong> shows the % who returned 7 days later.
          Darker blue = higher retention.
        </p>
      </div>
    </>
  );
}
