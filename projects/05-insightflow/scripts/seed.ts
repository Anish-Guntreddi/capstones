/**
 * Deterministic seed for InsightFlow.
 *
 * GOLDEN VALUES (hand-computable):
 * - 100 users: user_001 .. user_100
 * - Events over 2024-01-01 to 2024-01-14
 * - Users 1-50:  active all 14 days  (page_view every day)
 * - Users 51-100: active only first 7 days (page_view days 1-7)
 *
 * Funnel events (all occurred on 2024-01-01 10:00 UTC):
 *   signup:       all 100 users
 *   add_to_cart:  users 1-80
 *   checkout:     users 1-60
 *   purchase:     users 1-40
 *
 * GOLDEN VALUES:
 *   DAU 2024-01-01  = 100  (all users have page_view + signup)
 *   DAU 2024-01-08  = 50   (only users 1-50 still active)
 *   DAU 2024-01-14  = 50
 *   page_view total = 100*7 + 50*7 = 700 + 350 = 1050
 *   Funnel:  signup=100, add_to_cart=80, checkout=60, purchase=40
 *   Drop-off: signup->add_to_cart=20%, add_to_cart->checkout=25%, checkout->purchase=33.33%
 *   Retention cohort 2024-01-01: day0=100, day1=100, day7=50
 *     (day7 = Jan 8; users 51-100 only active Jan 1-7 so not present on Jan 8)
 */

import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("Error: DATABASE_URL environment variable is required.");
  process.exit(1);
}

const TOTAL_USERS = 100;
const ALL_DAYS_COUNT = 50;   // users 1-50 active all 14 days
const HALF_DAYS_COUNT = 50;  // users 51-100 active first 7 days only

// Funnel participants (first N users do each step)
const FUNNEL_STEPS: Array<{ event: string; count: number }> = [
  { event: "signup",       count: 100 },
  { event: "add_to_cart",  count: 80  },
  { event: "checkout",     count: 60  },
  { event: "purchase",     count: 40  },
];

const START_DATE = new Date("2024-01-01T10:00:00Z");
const TOTAL_DAYS = 14;

function userId(n: number): string {
  return `user_${String(n).padStart(3, "0")}`;
}

function dayDate(dayIndex: number): Date {
  const d = new Date(START_DATE);
  d.setUTCDate(d.getUTCDate() + dayIndex);
  return d;
}

async function seed() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  console.log("Connected. Clearing existing seed data...");

  await client.query("DELETE FROM events");
  await client.query("DELETE FROM users");
  console.log("Cleared.");

  // Insert users — first_seen_at = 2024-01-01 10:00 UTC for all
  console.log(`Inserting ${TOTAL_USERS} users...`);
  for (let i = 1; i <= TOTAL_USERS; i++) {
    await client.query(
      `INSERT INTO users (user_id, first_seen_at, properties)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId(i), START_DATE.toISOString(), JSON.stringify({ seeded: true })]
    );
  }
  console.log("Users inserted.");

  // Insert page_view events
  let evtCount = 0;
  console.log("Inserting page_view events...");
  for (let day = 0; day < TOTAL_DAYS; day++) {
    const activeTo = day < 7 ? TOTAL_USERS : ALL_DAYS_COUNT;
    const ts = dayDate(day).toISOString();
    for (let u = 1; u <= activeTo; u++) {
      await client.query(
        `INSERT INTO events (event_id, user_id, event, occurred_at, properties)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (event_id) DO NOTHING`,
        [
          `pv_u${u}_d${day}`,
          userId(u),
          "page_view",
          ts,
          JSON.stringify({ page: "/home", day }),
        ]
      );
      evtCount++;
    }
  }
  console.log(`page_view events inserted: ${evtCount} (golden: 1050)`);

  // Insert funnel events (all on 2024-01-01 10:05 UTC to be after page_view)
  const funnelBase = new Date("2024-01-01T10:05:00Z");
  console.log("Inserting funnel events...");
  for (let si = 0; si < FUNNEL_STEPS.length; si++) {
    const step = FUNNEL_STEPS[si];
    // Each step fires 5 minutes later so ordering is preserved
    const ts = new Date(funnelBase.getTime() + si * 5 * 60 * 1000).toISOString();
    for (let u = 1; u <= step.count; u++) {
      await client.query(
        `INSERT INTO events (event_id, user_id, event, occurred_at, properties)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (event_id) DO NOTHING`,
        [
          `funnel_${step.event}_u${u}`,
          userId(u),
          step.event,
          ts,
          JSON.stringify({ funnel_step: si }),
        ]
      );
    }
    console.log(`  ${step.event}: ${step.count} users`);
  }

  await client.end();
  console.log("\nSeed complete.");
  console.log("GOLDEN VALUES:");
  console.log("  DAU 2024-01-01 = 100");
  console.log("  DAU 2024-01-08 = 50");
  console.log("  DAU 2024-01-14 = 50");
  console.log("  page_view total count (Jan 1-14) = 1050");
  console.log("  Funnel: signup=100, add_to_cart=80, checkout=60, purchase=40");
  console.log("  Retention cohort 2024-01-01: day0=100, day1=100, day7=50 (only users 1-50 on Jan 8)");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
