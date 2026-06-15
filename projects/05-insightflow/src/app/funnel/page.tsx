import { getFunnel } from "@/lib/metrics";
import FunnelView from "@/components/FunnelView";

export const dynamic = "force-dynamic";

// Default funnel definition for the seed data
const DEFAULT_STEPS = ["signup", "add_to_cart", "checkout", "purchase"];

export default async function FunnelPage() {
  const to = new Date("2024-01-14T23:59:59Z");
  const from = new Date("2024-01-01T00:00:00Z");

  const funnelData = await getFunnel(DEFAULT_STEPS, from, to);

  return (
    <>
      <div className="page-header">
        <h1>Funnel Analysis</h1>
        <p>Conversion funnel for signup → purchase flow (Jan 1–14, 2024)</p>
      </div>

      <div className="card" style={{ marginBottom: "1.5rem" }}>
        <FunnelView steps={funnelData} />
      </div>

      <div className="card">
        <h3 className="card-title">Step Details</h3>
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th scope="col">Step</th>
                <th scope="col">Users</th>
                <th scope="col">Drop-off %</th>
                <th scope="col">Retention %</th>
              </tr>
            </thead>
            <tbody>
              {funnelData.map((step, i) => {
                const retentionPct =
                  i === 0
                    ? 100
                    : funnelData[0].count > 0
                    ? ((step.count / funnelData[0].count) * 100).toFixed(1)
                    : 0;
                return (
                  <tr key={step.step}>
                    <td>
                      <code style={{ background: "var(--color-bg)", padding: "2px 6px", borderRadius: "4px" }}>
                        {step.step}
                      </code>
                    </td>
                    <td style={{ fontWeight: 600 }}>{step.count.toLocaleString()}</td>
                    <td style={{ color: step.dropoff_pct > 0 ? "var(--color-danger)" : "var(--color-text-muted)" }}>
                      {step.dropoff_pct > 0 ? `-${step.dropoff_pct.toFixed(1)}%` : "—"}
                    </td>
                    <td style={{ color: "var(--color-success)", fontWeight: 500 }}>
                      {retentionPct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
