import type {
  Finding,
  Report,
  ReportSummary,
  SerializableFinding,
  Severity,
} from "../types.js";
import { fingerprint } from "../config.js";

export const SEVERITIES: Severity[] = ["low", "medium", "high", "critical"];

/**
 * Build a structured report from raw findings.
 */
export function buildReport(
  findings: Finding[],
  scannedFiles: number,
  version: string,
): Report {
  const serializable: SerializableFinding[] = findings.map((f) => ({
    ruleId: f.ruleId,
    severity: f.severity,
    path: f.path,
    line: f.line,
    column: f.column,
    match: f.match,
    ...(f.entropy !== undefined ? { entropy: f.entropy } : {}),
    fingerprint: fingerprint(f),
  }));

  return {
    version,
    scannedFiles,
    findings: serializable,
    summary: buildSummary(findings),
  };
}

export function buildSummary(findings: Finding[]): ReportSummary {
  const bySeverity: Record<Severity, number> = {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };
  const byRule: Record<string, number> = {};
  for (const f of findings) {
    bySeverity[f.severity]++;
    byRule[f.ruleId] = (byRule[f.ruleId] ?? 0) + 1;
  }
  return { total: findings.length, bySeverity, byRule };
}
