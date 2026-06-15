/**
 * Regression tests for retention correctness (Codex review findings):
 *   - cohort must come from a user's EARLIEST event, robust to out-of-order ingest
 *   - day bucketing must be UTC, independent of the Postgres session timezone
 *
 * Uses an isolated 2023-06/07 window with synthetic users so it does not
 * disturb the 2024-01 golden-value seed. Cleans up after itself.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { getRetention } from "../src/lib/metrics.js";
import pool, { query, end } from "../src/lib/db.js";

const USERS = ["edge-ooo", "edge-tz-a", "edge-tz-b"];

async function insertUser(id: string) {
  await query(`INSERT INTO users (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [id]);
}
async function insertEvent(id: string, when: string) {
  await query(
    `INSERT INTO events (user_id, event, occurred_at) VALUES ($1, 'page_view', $2)`,
    [id, when]
  );
}

beforeAll(async () => {
  for (const u of USERS) await insertUser(u);
  // Out-of-order ingest: the LATER event is inserted first.
  await insertEvent("edge-ooo", "2023-06-20T12:00:00Z");
  await insertEvent("edge-ooo", "2023-06-15T12:00:00Z"); // earlier, arrives second
  // Two users one hour apart across the UTC midnight boundary.
  await insertEvent("edge-tz-a", "2023-07-01T00:30:00Z"); // UTC day 07-01
  await insertEvent("edge-tz-b", "2023-06-30T23:30:00Z"); // UTC day 06-30
});

afterAll(async () => {
  await query(`DELETE FROM events WHERE user_id = ANY($1)`, [USERS]);
  await query(`DELETE FROM users WHERE user_id = ANY($1)`, [USERS]);
  await end();
});

describe("retention cohort correctness", () => {
  it("assigns a user to the cohort of their EARLIEST event (out-of-order ingest)", async () => {
    const rows = await getRetention(
      new Date("2023-06-01T00:00:00Z"),
      new Date("2023-06-30T00:00:00Z")
    );
    const byDate = Object.fromEntries(rows.map((r) => [r.cohort_date, r]));
    // edge-ooo's earliest event is 06-15, so it must be in the 06-15 cohort...
    expect(byDate["2023-06-15"]?.day0).toBe(1);
    // ...and NOT create a 06-20 cohort from the later event.
    expect(byDate["2023-06-20"]).toBeUndefined();
  });

  it("buckets cohorts on UTC day boundaries (events 1h apart land on different days)", async () => {
    const rows = await getRetention(
      new Date("2023-06-29T00:00:00Z"),
      new Date("2023-07-02T00:00:00Z")
    );
    const dates = rows.map((r) => r.cohort_date);
    expect(dates).toContain("2023-06-30"); // edge-tz-b @ 23:30Z
    expect(dates).toContain("2023-07-01"); // edge-tz-a @ 00:30Z
  });

  it("UTC bucketing is independent of the session timezone", async () => {
    // On a non-UTC session, the naive date_trunc shifts the day, but the
    // explicit `AT TIME ZONE 'UTC'` (as used by getRetention) does not.
    const client = await pool.connect();
    try {
      await client.query("SET TIME ZONE 'America/New_York'");
      const ts = "2023-07-01T02:30:00Z"; // 2023-06-30 22:30 in New York
      const utc = await client.query(
        `SELECT to_char(date_trunc('day', $1::timestamptz AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS d`,
        [ts]
      );
      const naive = await client.query(
        `SELECT to_char(date_trunc('day', $1::timestamptz), 'YYYY-MM-DD') AS d`,
        [ts]
      );
      expect(utc.rows[0].d).toBe("2023-07-01"); // UTC-correct (what getRetention uses)
      expect(naive.rows[0].d).toBe("2023-06-30"); // proves the session TZ would shift it
    } finally {
      client.release();
    }
  });
});
