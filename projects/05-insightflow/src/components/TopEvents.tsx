import type { TopEvent } from "@/lib/metrics";

interface TopEventsProps {
  events: TopEvent[];
}

export default function TopEvents({ events }: TopEventsProps) {
  const maxCount = events[0]?.count ?? 1;

  return (
    <section aria-label="Top events by volume">
      <h3 className="card-title">Top Events by Volume</h3>
      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Event</th>
              <th scope="col">Count</th>
              <th scope="col" aria-label="Relative volume">Volume</th>
            </tr>
          </thead>
          <tbody>
            {events.map((evt, i) => (
              <tr key={evt.event}>
                <td style={{ color: "var(--color-text-muted)", width: "2rem" }}>{i + 1}</td>
                <td>
                  <code style={{ background: "var(--color-bg)", padding: "2px 6px", borderRadius: "4px", fontSize: "0.85rem" }}>
                    {evt.event}
                  </code>
                </td>
                <td style={{ fontWeight: 600 }}>{evt.count.toLocaleString()}</td>
                <td style={{ width: "40%" }}>
                  <div
                    style={{
                      width: `${(evt.count / maxCount) * 100}%`,
                      height: "8px",
                      background: "var(--color-primary)",
                      borderRadius: "4px",
                      minWidth: "4px",
                    }}
                    role="img"
                    aria-label={`${Math.round((evt.count / maxCount) * 100)}% of max`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
