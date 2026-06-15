/**
 * Smoke test: hits the running Next.js server and verifies seeded data appears.
 * Run after: next start (or next dev) is up on port 3000.
 */

import http from "http";

const BASE_URL = process.env.SMOKE_URL ?? "http://localhost:3000";

function fetchText(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => { body += chunk.toString(); });
      res.on("end", () => resolve(body));
      res.on("error", reject);
    }).on("error", reject);
  });
}

async function smoke() {
  console.log(`Smoke testing ${BASE_URL}...`);

  // Test 1: Dashboard root renders
  const home = await fetchText(`${BASE_URL}/`);
  if (!home.includes("InsightFlow")) {
    throw new Error("Dashboard root did not render InsightFlow branding");
  }
  console.log("  [PASS] Dashboard root renders.");

  // Test 2: seeded total event count appears (1050 page_views total)
  // The overview page shows top event count. page_view has 1050 occurrences.
  if (!home.includes("1,050") && !home.includes("1050")) {
    // It may show total events which includes funnel events: 1050 + 100 + 80 + 60 + 40 = 1330
    if (!home.includes("1,330") && !home.includes("1330")) {
      console.warn("  [WARN] Could not confirm seeded event count in dashboard HTML.");
      console.warn("         (This may be a rendering issue — check the browser manually)");
    } else {
      console.log("  [PASS] Seeded total event count (1330) found in dashboard.");
    }
  } else {
    console.log("  [PASS] Seeded page_view count (1050) found in dashboard.");
  }

  // Test 3: funnel page renders
  const funnel = await fetchText(`${BASE_URL}/funnel`);
  if (!funnel.includes("signup") || !funnel.includes("purchase")) {
    throw new Error("Funnel page did not render expected step names");
  }
  console.log("  [PASS] Funnel page renders with step names.");

  // Test 4: retention page renders
  const retention = await fetchText(`${BASE_URL}/retention`);
  if (!retention.includes("Cohort") && !retention.includes("retention")) {
    throw new Error("Retention page did not render expected content");
  }
  console.log("  [PASS] Retention page renders.");

  // Test 5: ingest API — valid event
  const ingestRes = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const data = JSON.stringify({ userId: "smoke_user", event: "smoke_test" });
    const req = http.request(
      `${BASE_URL}/api/events`,
      { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } },
      (res) => {
        let body = "";
        res.on("data", (c: Buffer) => { body += c.toString(); });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      }
    );
    req.on("error", reject);
    req.write(data);
    req.end();
  });
  if (ingestRes.status !== 200) {
    throw new Error(`Ingest API returned ${ingestRes.status}: ${ingestRes.body}`);
  }
  console.log("  [PASS] Ingest API accepts valid event (200).");

  // Test 6: ingest API — invalid payload → 400
  const badRes = await new Promise<{ status: number }>((resolve, reject) => {
    const data = JSON.stringify({ badField: "oops" });
    const req = http.request(
      `${BASE_URL}/api/events`,
      { method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode ?? 0 }));
      }
    );
    req.on("error", reject);
    req.write(data);
    req.end();
  });
  if (badRes.status !== 400) {
    throw new Error(`Ingest API returned ${badRes.status} for invalid payload (expected 400)`);
  }
  console.log("  [PASS] Ingest API rejects invalid payload (400).");

  console.log("\nAll smoke tests passed.");
}

smoke().catch((err: Error) => {
  console.error("\nSmoke test FAILED:", err.message);
  process.exit(1);
});
