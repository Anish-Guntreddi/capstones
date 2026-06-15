/**
 * Metric function tests — assert GOLDEN VALUES against the seeded Postgres.
 *
 * Requires:
 *   - DATABASE_URL env pointing at a seeded InsightFlow database
 *   - npm run migrate && npm run seed already run
 */

import { describe, it, expect, afterAll } from "vitest";
import { getDau, getTopEvents, getFunnel, getRetention } from "../src/lib/metrics.js";
import { end } from "../src/lib/db.js";

afterAll(async () => {
  await end();
});

describe("DAU (Daily Active Users)", () => {
  it("returns DAU=100 on 2024-01-01 (all 100 users active)", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-01T23:59:59Z");
    const result = await getDau(from, to);
    expect(result).toHaveLength(1);
    expect(result[0].date).toBe("2024-01-01");
    expect(result[0].count).toBe(100); // GOLDEN
  });

  it("returns DAU=50 on 2024-01-08 (only users 1-50 still active)", async () => {
    const from = new Date("2024-01-08T00:00:00Z");
    const to = new Date("2024-01-08T23:59:59Z");
    const result = await getDau(from, to);
    expect(result).toHaveLength(1);
    expect(result[0].date).toBe("2024-01-08");
    expect(result[0].count).toBe(50); // GOLDEN
  });

  it("returns DAU=50 on 2024-01-14 (only users 1-50 still active)", async () => {
    const from = new Date("2024-01-14T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getDau(from, to);
    expect(result).toHaveLength(1);
    expect(result[0].date).toBe("2024-01-14");
    expect(result[0].count).toBe(50); // GOLDEN
  });
});

describe("Top Events", () => {
  it("page_view is the top event with count=1050 over the full seed range", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getTopEvents(from, to, 10);
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].event).toBe("page_view"); // GOLDEN: most frequent event
    expect(result[0].count).toBe(1050); // GOLDEN: 100*7 + 50*7 = 1050
  });

  it("returns all 5 distinct event types", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getTopEvents(from, to, 10);
    const eventNames = result.map((e) => e.event);
    expect(eventNames).toContain("page_view");
    expect(eventNames).toContain("signup");
    expect(eventNames).toContain("add_to_cart");
    expect(eventNames).toContain("checkout");
    expect(eventNames).toContain("purchase");
  });
});

describe("Funnel", () => {
  it("returns correct per-step counts for the seeded funnel", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const steps = ["signup", "add_to_cart", "checkout", "purchase"];
    const result = await getFunnel(steps, from, to);

    expect(result).toHaveLength(4);

    // GOLDEN values
    expect(result[0].step).toBe("signup");
    expect(result[0].count).toBe(100);
    expect(result[0].dropoff_pct).toBe(0); // first step has no drop-off

    expect(result[1].step).toBe("add_to_cart");
    expect(result[1].count).toBe(80);
    expect(result[1].dropoff_pct).toBe(20); // (100-80)/100 = 20%

    expect(result[2].step).toBe("checkout");
    expect(result[2].count).toBe(60);
    expect(result[2].dropoff_pct).toBe(25); // (80-60)/80 = 25%

    expect(result[3].step).toBe("purchase");
    expect(result[3].count).toBe(40);
    expect(result[3].dropoff_pct).toBe(33.33); // (60-40)/60 = 33.33%
  });

  it("overall conversion is 40% (100 → 40)", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const steps = ["signup", "add_to_cart", "checkout", "purchase"];
    const result = await getFunnel(steps, from, to);
    const topCount = result[0].count;
    const bottomCount = result[result.length - 1].count;
    expect(Math.round((bottomCount / topCount) * 100)).toBe(40); // GOLDEN: 40%
  });
});

describe("Retention", () => {
  it("cohort 2024-01-01 has day0=100 (all users joined that day)", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getRetention(from, to);
    const cohort = result.find((r) => r.cohort_date === "2024-01-01");
    expect(cohort).toBeDefined();
    expect(cohort!.day0).toBe(100); // GOLDEN
  });

  it("cohort 2024-01-01 has day1=100 (all users returned on day 1)", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getRetention(from, to);
    const cohort = result.find((r) => r.cohort_date === "2024-01-01");
    expect(cohort).toBeDefined();
    expect(cohort!.day1).toBe(100); // GOLDEN: all 100 users have events on Jan 2
  });

  it("cohort 2024-01-01 has day7=50 (only users 1-50 returned on day 7 = Jan 8)", async () => {
    // Day 7 offset from Jan 1 = Jan 8.
    // Users 51-100 are only active Jan 1-7; they have NO events on Jan 8.
    // Users 1-50 are active all 14 days, so 50 return on Jan 8.
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getRetention(from, to);
    const cohort = result.find((r) => r.cohort_date === "2024-01-01");
    expect(cohort).toBeDefined();
    expect(cohort!.day7).toBe(50); // GOLDEN: 50 users 1-50 active on Jan 8
  });

  it("returns cohorts only within the requested date range", async () => {
    const from = new Date("2024-01-01T00:00:00Z");
    const to = new Date("2024-01-14T23:59:59Z");
    const result = await getRetention(from, to);
    // All users joined on 2024-01-01, so there should be exactly 1 cohort
    expect(result.length).toBe(1);
  });
});
