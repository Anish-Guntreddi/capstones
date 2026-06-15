/**
 * Ingest API tests — exercise POST /api/events via Next.js route handler logic directly.
 *
 * We test the route handler directly (not via HTTP) to avoid needing a running server.
 */

import { describe, it, expect, afterAll, vi, beforeEach } from "vitest";

// We need to mock the db module before importing the route
vi.mock("../src/lib/db.js", () => {
  const queryFn = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
  return {
    query: queryFn,
    end: vi.fn(),
    default: { query: queryFn, end: vi.fn() },
  };
});

// Set DATABASE_URL before importing the route (route imports db which checks it)
process.env.DATABASE_URL = "postgresql://mocked/test";

const { POST } = await import("../src/app/api/events/route.js");
import { query } from "../src/lib/db.js";

const mockQuery = query as ReturnType<typeof vi.fn>;

function makeRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

afterAll(async () => {
  vi.restoreAllMocks();
});

describe("POST /api/events — validation", () => {
  beforeEach(() => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
    delete process.env.INGEST_KEY;
    process.env.INGEST_PUBLIC = "true"; // explicit open mode for these cases
  });

  it("returns 400 for an empty body object", async () => {
    const req = makeRequest({});
    const res = await POST(req as never);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBeDefined();
  });

  it("returns 400 when userId is missing", async () => {
    const req = makeRequest({ event: "page_view" });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
  });

  it("returns 400 when event is missing", async () => {
    const req = makeRequest({ userId: "user_001" });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid timestamp format", async () => {
    const req = makeRequest({ userId: "user_001", event: "page_view", timestamp: "not-a-date" });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
  });

  it("returns 400 for non-JSON body", async () => {
    const req = new Request("http://localhost/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not json",
    });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
  });
});

describe("POST /api/events — valid payloads", () => {
  beforeEach(() => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
    delete process.env.INGEST_KEY;
    process.env.INGEST_PUBLIC = "true"; // explicit open mode for these cases
  });

  it("returns 200 for a valid single event", async () => {
    const req = makeRequest({ userId: "user_001", event: "page_view" });
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(typeof json.inserted).toBe("number");
  });

  it("returns 200 for an event with all optional fields", async () => {
    const req = makeRequest({
      userId: "user_002",
      event: "purchase",
      timestamp: "2024-01-01T10:00:00Z",
      properties: { amount: 49.99, currency: "USD" },
      eventId: "evt_abc123",
    });
    const res = await POST(req as never);
    expect(res.status).toBe(200);
  });

  it("returns 200 for a valid batch of events", async () => {
    const req = makeRequest([
      { userId: "user_001", event: "page_view" },
      { userId: "user_002", event: "signup" },
    ]);
    const res = await POST(req as never);
    expect(res.status).toBe(200);
  });

  it("calls db.query (upsert user + insert event) for a valid event", async () => {
    mockQuery.mockClear(); // reset call count before this specific assertion
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
    const req = makeRequest({ userId: "user_003", event: "checkout" });
    await POST(req as never);
    // Should call query exactly twice: once to upsert user, once to insert event
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });
});

describe("POST /api/events — INGEST_KEY authentication", () => {
  beforeEach(() => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
    process.env.INGEST_KEY = "test-secret-key";
    delete process.env.INGEST_PUBLIC; // key mode, not public
  });

  it("returns 401 when INGEST_KEY is set and x-api-key header is missing", async () => {
    const req = makeRequest({ userId: "user_001", event: "page_view" });
    const res = await POST(req as never);
    expect(res.status).toBe(401);
  });

  it("returns 401 when INGEST_KEY is set and wrong key is provided", async () => {
    const req = makeRequest(
      { userId: "user_001", event: "page_view" },
      { "x-api-key": "wrong-key" }
    );
    const res = await POST(req as never);
    expect(res.status).toBe(401);
  });

  it("returns 200 when correct INGEST_KEY is provided", async () => {
    const req = makeRequest(
      { userId: "user_001", event: "page_view" },
      { "x-api-key": "test-secret-key" }
    );
    const res = await POST(req as never);
    expect(res.status).toBe(200);
  });
});

describe("POST /api/events — secure-by-default + guards", () => {
  beforeEach(() => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
    delete process.env.INGEST_KEY;
    delete process.env.INGEST_PUBLIC;
  });

  it("returns 503 when neither INGEST_KEY nor INGEST_PUBLIC is configured (no silent open default)", async () => {
    const req = makeRequest({ userId: "user_001", event: "page_view" });
    const res = await POST(req as never);
    expect(res.status).toBe(503);
  });

  it("rejects a future-dated event with 400", async () => {
    process.env.INGEST_PUBLIC = "true";
    const future = new Date(Date.now() + 1000 * 60 * 60 * 48).toISOString(); // +48h
    const req = makeRequest({ userId: "user_001", event: "page_view", timestamp: future });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
  });

  it("reports skippedDuplicates when an idempotent insert is a no-op", async () => {
    process.env.INGEST_PUBLIC = "true";
    // user upsert returns rowCount 1, event insert returns rowCount 0 (conflict).
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const req = makeRequest({ userId: "user_001", event: "page_view", eventId: "dup-1" });
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.inserted).toBe(0);
    expect(json.skippedDuplicates).toBe(1);
  });
});
