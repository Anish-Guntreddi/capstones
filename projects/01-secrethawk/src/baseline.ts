import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import type { Finding } from "./types.js";
import { fingerprint } from "./config.js";

export const DEFAULT_BASELINE_FILENAME = ".secrethawk-baseline.json";

export const BaselineSchema = z.object({
  version: z.string(),
  generatedAt: z.string(),
  fingerprints: z.array(z.string()),
});

export type Baseline = z.infer<typeof BaselineSchema>;

/**
 * Load a baseline file. Returns null if the path does not exist.
 */
export async function loadBaseline(
  baselinePath: string,
): Promise<Baseline | null> {
  const path = resolve(baselinePath);
  if (!existsSync(path)) return null;
  const raw = await readFile(path, "utf8");
  const json: unknown = JSON.parse(raw);
  return BaselineSchema.parse(json);
}

/**
 * Write findings out as an accepted baseline.
 */
export async function writeBaseline(
  baselinePath: string,
  findings: Finding[],
  version: string,
): Promise<Baseline> {
  const fingerprints = Array.from(
    new Set(findings.map((f) => fingerprint(f))),
  ).sort();
  const baseline: Baseline = {
    version,
    generatedAt: new Date().toISOString(),
    fingerprints,
  };
  await writeFile(
    resolve(baselinePath),
    JSON.stringify(baseline, null, 2) + "\n",
    "utf8",
  );
  return baseline;
}

/**
 * Filter out findings whose fingerprint is present in the baseline.
 */
export function applyBaseline(
  findings: Finding[],
  baseline: Baseline | null,
): Finding[] {
  if (!baseline) return findings;
  const known = new Set(baseline.fingerprints);
  return findings.filter((f) => !known.has(fingerprint(f)));
}
