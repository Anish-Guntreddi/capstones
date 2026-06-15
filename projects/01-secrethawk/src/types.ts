/**
 * Shared types for SecretHawk.
 */

export type Severity = "low" | "medium" | "high" | "critical";

/**
 * A single detected secret occurrence.
 */
export interface Finding {
  /** The id of the rule (or "entropy") that produced this finding. */
  ruleId: string;
  /** Severity of the finding. */
  severity: Severity;
  /** Path to the file, relative to the scanned root. */
  path: string;
  /** 1-based line number. */
  line: number;
  /** 1-based column number where the match begins. */
  column: number;
  /** Redacted representation of the matched secret. */
  match: string;
  /** Shannon entropy of the token (only present for entropy findings). */
  entropy?: number;
  /** The raw (un-redacted) match. Used internally for baseline hashing; never serialized. */
  rawMatch?: string;
}

/**
 * The structured report emitted by `--format json`.
 */
export interface Report {
  version: string;
  scannedFiles: number;
  findings: SerializableFinding[];
  summary: ReportSummary;
}

/**
 * A finding as it appears in serialized output (no raw secret).
 */
export interface SerializableFinding {
  ruleId: string;
  severity: Severity;
  path: string;
  line: number;
  column: number;
  match: string;
  entropy?: number;
  fingerprint: string;
}

export interface ReportSummary {
  total: number;
  bySeverity: Record<Severity, number>;
  byRule: Record<string, number>;
}
