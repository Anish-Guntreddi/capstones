import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { IngestPayloadSchema } from "@/lib/validators";
import { query } from "@/lib/db";

/** Constant-time string compare that does not leak length via early return. */
function safeKeyEqual(provided: string | null, expected: string): boolean {
  if (provided === null) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // timingSafeEqual requires equal-length buffers; compare against a fixed-size
  // digest-like padding by hashing is overkill here — instead reject on length
  // mismatch only after a constant-time compare on a padded copy.
  if (a.length !== b.length) {
    // Still run a compare to keep timing roughly constant, then fail.
    timingSafeEqual(b, b);
    return false;
  }
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // Check ingest API key if configured
  const ingestKey = process.env.INGEST_KEY;
  if (ingestKey) {
    const providedKey = request.headers.get("x-api-key");
    if (!safeKeyEqual(providedKey, ingestKey)) {
      return NextResponse.json(
        { error: "Unauthorized: valid x-api-key header required" },
        { status: 401 }
      );
    }
  }

  // Parse and validate body
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const parsed = IngestPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Normalize to array
  const events = Array.isArray(parsed.data) ? parsed.data : [parsed.data];

  let inserted = 0;
  for (const evt of events) {
    const occurredAt = evt.timestamp ? new Date(evt.timestamp) : new Date();
    const props = evt.properties ?? {};

    // Upsert user (on conflict do nothing to keep first_seen_at)
    await query(
      `INSERT INTO users (user_id, first_seen_at)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO NOTHING`,
      [evt.userId, occurredAt.toISOString()]
    );

    // Insert event with optional idempotency key
    const result = await query(
      `INSERT INTO events (event_id, user_id, event, occurred_at, properties)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (event_id) DO NOTHING`,
      [
        evt.eventId ?? null,
        evt.userId,
        evt.event,
        occurredAt.toISOString(),
        JSON.stringify(props),
      ]
    );
    inserted += result.rowCount ?? 0;
  }

  return NextResponse.json({ inserted }, { status: 200 });
}
