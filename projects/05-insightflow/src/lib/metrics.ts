import { query } from "./db";

export type TimeSeriesPoint = { date: string; count: number };
export type TopEvent = { event: string; count: number };
export type FunnelStep = {
  step: string;
  count: number;
  dropoff_pct: number;
};
export type RetentionRow = {
  cohort_date: string;
  day0: number;
  day1: number;
  day7: number;
};

/** Return the start of the next day after `d` (exclusive upper bound). */
function nextDayStart(d: Date): Date {
  const nd = new Date(d);
  nd.setUTCDate(nd.getUTCDate() + 1);
  nd.setUTCHours(0, 0, 0, 0);
  return nd;
}

/**
 * The min/max event timestamp present in the store, or null when there are no
 * events. Used so the overview reflects the data that actually exists rather
 * than an empty rolling window.
 */
export async function getEventDateRange(): Promise<{ from: Date; to: Date } | null> {
  const result = await query<{ min: string | null; max: string | null }>(
    `SELECT MIN(occurred_at) AS min, MAX(occurred_at) AS max FROM events`
  );
  const row = result.rows[0];
  if (!row || !row.min || !row.max) return null;
  return { from: new Date(row.min), to: new Date(row.max) };
}

/**
 * Daily Active Users: number of distinct users who had at least one event per day.
 * Uses parameterized queries only — from/to are bound params.
 */
export async function getDau(
  from: Date,
  to: Date
): Promise<TimeSeriesPoint[]> {
  const toExclusive = nextDayStart(to);
  const result = await query<{ date: string; count: string }>(
    `SELECT
       date_trunc('day', occurred_at) AS date,
       COUNT(DISTINCT user_id) AS count
     FROM events
     WHERE occurred_at >= $1 AND occurred_at < $2
     GROUP BY 1
     ORDER BY 1`,
    [from.toISOString(), toExclusive.toISOString()]
  );
  return result.rows.map((r) => ({
    date: new Date(r.date).toISOString().split("T")[0],
    count: parseInt(r.count, 10),
  }));
}

/**
 * Weekly Active Users: distinct users per ISO week.
 */
export async function getWau(
  from: Date,
  to: Date
): Promise<TimeSeriesPoint[]> {
  const toExclusive = nextDayStart(to);
  const result = await query<{ date: string; count: string }>(
    `SELECT
       date_trunc('week', occurred_at) AS date,
       COUNT(DISTINCT user_id) AS count
     FROM events
     WHERE occurred_at >= $1 AND occurred_at < $2
     GROUP BY 1
     ORDER BY 1`,
    [from.toISOString(), toExclusive.toISOString()]
  );
  return result.rows.map((r) => ({
    date: new Date(r.date).toISOString().split("T")[0],
    count: parseInt(r.count, 10),
  }));
}

/**
 * Monthly Active Users: distinct users per calendar month.
 */
export async function getMau(
  from: Date,
  to: Date
): Promise<TimeSeriesPoint[]> {
  const toExclusive = nextDayStart(to);
  const result = await query<{ date: string; count: string }>(
    `SELECT
       date_trunc('month', occurred_at) AS date,
       COUNT(DISTINCT user_id) AS count
     FROM events
     WHERE occurred_at >= $1 AND occurred_at < $2
     GROUP BY 1
     ORDER BY 1`,
    [from.toISOString(), toExclusive.toISOString()]
  );
  return result.rows.map((r) => ({
    date: new Date(r.date).toISOString().split("T")[0],
    count: parseInt(r.count, 10),
  }));
}

/**
 * Top events by total occurrence count in the date range.
 */
export async function getTopEvents(
  from: Date,
  to: Date,
  limit = 10
): Promise<TopEvent[]> {
  const toExclusive = nextDayStart(to);
  const result = await query<{ event: string; count: string }>(
    `SELECT
       event,
       COUNT(*) AS count
     FROM events
     WHERE occurred_at >= $1 AND occurred_at < $2
     GROUP BY event
     ORDER BY count DESC
     LIMIT $3`,
    [from.toISOString(), toExclusive.toISOString(), limit]
  );
  return result.rows.map((r) => ({
    event: r.event,
    count: parseInt(r.count, 10),
  }));
}

/**
 * Funnel: given ordered event steps, count users who completed each step
 * IN ORDER (i.e., user must have done step[0] before step[1], etc.).
 * All events must fall within the date range.
 *
 * Uses a CTE-based approach with parameterized step names.
 */
export async function getFunnel(
  steps: string[],
  from: Date,
  to: Date
): Promise<FunnelStep[]> {
  if (steps.length === 0) return [];

  const toExclusive = nextDayStart(to);

  // Build a CTE for each step that finds users who completed that step
  // AND all prior steps (in chronological order).
  // All step names are bound as parameters — never interpolated into SQL.
  const params: unknown[] = [from.toISOString(), toExclusive.toISOString()];
  const ctes: string[] = [];

  // Step 0: users who did step[0]
  params.push(steps[0]);
  const p0 = params.length;
  ctes.push(
    `step0 AS (
      SELECT DISTINCT user_id, MIN(occurred_at) AS step_time
      FROM events
      WHERE event = $${p0}
        AND occurred_at >= $1
        AND occurred_at < $2
      GROUP BY user_id
    )`
  );

  for (let i = 1; i < steps.length; i++) {
    params.push(steps[i]);
    const pi = params.length;
    ctes.push(
      `step${i} AS (
        SELECT DISTINCT e.user_id, MIN(e.occurred_at) AS step_time
        FROM events e
        JOIN step${i - 1} prev ON e.user_id = prev.user_id
        WHERE e.event = $${pi}
          AND e.occurred_at > prev.step_time
          AND e.occurred_at >= $1
          AND e.occurred_at < $2
        GROUP BY e.user_id
      )`
    );
  }

  // Build the SELECT for counts
  const selects = steps
    .map((_, i) => `(SELECT COUNT(*) FROM step${i}) AS count${i}`)
    .join(", ");

  const sql = `WITH ${ctes.join(",\n")} SELECT ${selects}`;

  const result = await query<Record<string, string>>(sql, params);
  const row = result.rows[0];

  return steps.map((step, i) => {
    const count = parseInt(row[`count${i}`] ?? "0", 10);
    const prevCount = i === 0 ? count : parseInt(row[`count${i - 1}`] ?? "0", 10);
    const dropoff_pct =
      i === 0 || prevCount === 0
        ? 0
        : Math.round(((prevCount - count) / prevCount) * 10000) / 100;
    return { step, count, dropoff_pct };
  });
}

/**
 * Cohort retention: group users by their first-seen date (cohort),
 * then count how many returned on Day 1 and Day 7.
 * day0 = users in that cohort, day1/day7 = users with event on that offset.
 */
export async function getRetention(
  from: Date,
  to: Date
): Promise<RetentionRow[]> {
  const toExclusive = nextDayStart(to);
  // Cohort day-bucketing is done explicitly in UTC (`occurred_at AT TIME ZONE
  // 'UTC'`) so results are independent of the Postgres session timezone, and a
  // user's cohort is derived from their EARLIEST event (MIN(occurred_at)) rather
  // than a denormalized users.first_seen_at — so backfilled / out-of-order
  // ingest cannot strand a user in the wrong cohort. Dates are formatted in SQL
  // to avoid JS Date local-timezone parsing of a tz-naive timestamp.
  const result = await query<{
    cohort_date: string;
    day0: string;
    day1: string;
    day7: string;
  }>(
    `WITH user_cohort AS (
       SELECT
         user_id,
         date_trunc('day', MIN(occurred_at) AT TIME ZONE 'UTC') AS cohort_day
       FROM events
       GROUP BY user_id
     ),
     cohorts AS (
       SELECT user_id, cohort_day
       FROM user_cohort
       WHERE cohort_day >= date_trunc('day', $1::timestamptz AT TIME ZONE 'UTC')
         AND cohort_day <  date_trunc('day', $2::timestamptz AT TIME ZONE 'UTC')
     ),
     day0_counts AS (
       SELECT cohort_day, COUNT(*) AS day0
       FROM cohorts
       GROUP BY cohort_day
     ),
     day1_counts AS (
       SELECT c.cohort_day, COUNT(DISTINCT e.user_id) AS day1
       FROM cohorts c
       JOIN events e ON e.user_id = c.user_id
         AND date_trunc('day', e.occurred_at AT TIME ZONE 'UTC') = c.cohort_day + INTERVAL '1 day'
       GROUP BY c.cohort_day
     ),
     day7_counts AS (
       SELECT c.cohort_day, COUNT(DISTINCT e.user_id) AS day7
       FROM cohorts c
       JOIN events e ON e.user_id = c.user_id
         AND date_trunc('day', e.occurred_at AT TIME ZONE 'UTC') = c.cohort_day + INTERVAL '7 days'
       GROUP BY c.cohort_day
     )
     SELECT
       to_char(d0.cohort_day, 'YYYY-MM-DD') AS cohort_date,
       d0.day0,
       COALESCE(d1.day1, 0) AS day1,
       COALESCE(d7.day7, 0) AS day7
     FROM day0_counts d0
     LEFT JOIN day1_counts d1 ON d1.cohort_day = d0.cohort_day
     LEFT JOIN day7_counts d7 ON d7.cohort_day = d0.cohort_day
     ORDER BY d0.cohort_day`,
    [from.toISOString(), toExclusive.toISOString()]
  );

  return result.rows.map((r) => ({
    cohort_date: r.cohort_date,
    day0: parseInt(r.day0, 10),
    day1: parseInt(r.day1, 10),
    day7: parseInt(r.day7, 10),
  }));
}
