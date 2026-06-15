import { getDau, getTopEvents, getEventDateRange } from "@/lib/metrics";
import DauChart from "@/components/DauChart";
import TopEvents from "@/components/TopEvents";

// A live analytics dashboard must reflect the current DB on every request,
// never a build-time snapshot — render dynamically (no static prerender).
export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  // Default the window to the span of available data so the overview is never
  // empty; fall back to the last 30 days only when there are no events yet.
  const range = await getEventDateRange();
  const to = range?.to ?? new Date();
  const from =
    range?.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [dauData, topEvents] = await Promise.all([
    getDau(from, to),
    getTopEvents(from, to, 10),
  ]);

  const rangeLabel = range
    ? `${from.toISOString().split("T")[0]} → ${to.toISOString().split("T")[0]}`
    : "Last 30 days";

  const latestDau = dauData.at(-1)?.count ?? 0;
  const totalEvents = topEvents.reduce((s, e) => s + e.count, 0);

  return (
    <>
      <div className="page-header">
        <h1>Overview</h1>
        <p>Product analytics · {rangeLabel}</p>
      </div>

      {/* KPI summary row */}
      <div className="grid-3" style={{ marginBottom: "1.5rem" }}>
        <div className="card">
          <div className="card-title">Latest DAU</div>
          <div className="stat-value" aria-label={`${latestDau} daily active users`}>
            {latestDau.toLocaleString()}
          </div>
          <div className="stat-label">Daily Active Users</div>
        </div>
        <div className="card">
          <div className="card-title">Total Events</div>
          <div className="stat-value" aria-label={`${totalEvents} total events`}>
            {totalEvents.toLocaleString()}
          </div>
          <div className="stat-label">{rangeLabel}</div>
        </div>
        <div className="card">
          <div className="card-title">Top Event</div>
          <div
            className="stat-value"
            style={{ fontSize: "1.25rem" }}
            aria-label={topEvents[0]?.event ?? "none"}
          >
            {topEvents[0]?.event ?? "—"}
          </div>
          <div className="stat-label">{topEvents[0]?.count.toLocaleString() ?? 0} occurrences</div>
        </div>
      </div>

      {/* DAU Chart */}
      <div className="card" style={{ marginBottom: "1.5rem" }}>
        <DauChart data={dauData} />
      </div>

      {/* Top Events Table */}
      <div className="card">
        <TopEvents events={topEvents} />
      </div>
    </>
  );
}
