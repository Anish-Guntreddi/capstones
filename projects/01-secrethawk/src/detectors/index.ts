import { RULES, type Rule } from "./rules.js";
import {
  DEFAULT_ENTROPY_OPTIONS,
  findHighEntropyTokens,
  type EntropyOptions,
} from "../entropy.js";
import { redact } from "../redact.js";
import type { Severity } from "../types.js";

export { RULES };
export type { Rule };

/** The id used for entropy-based findings. */
export const ENTROPY_RULE_ID = "high-entropy-string";
export const ENTROPY_SEVERITY: Severity = "medium";

/**
 * A raw detection within a single line, before path/context is attached.
 */
export interface LineMatch {
  ruleId: string;
  severity: Severity;
  /** 1-based column. */
  column: number;
  /** Redacted match. */
  match: string;
  /** Raw (un-redacted) match — used for baseline fingerprints, never serialized. */
  rawMatch: string;
  entropy?: number;
}

export interface DetectOptions {
  entropy: EntropyOptions;
  /** When true, the entropy detector runs in addition to regex rules. */
  enableEntropy: boolean;
  rules: Rule[];
}

export const DEFAULT_DETECT_OPTIONS: DetectOptions = {
  entropy: DEFAULT_ENTROPY_OPTIONS,
  enableEntropy: true,
  rules: RULES,
};

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

/** Detector tier used for overlap precedence: specific > generic > entropy. */
const TIER_SPECIFIC = 2;
const TIER_GENERIC = 1;
const TIER_ENTROPY = 0;

interface Candidate extends LineMatch {
  start: number;
  end: number;
  tier: number;
}

/**
 * Run all detectors over a single line and return de-overlapped matches.
 *
 * A single secret token can be matched by several detectors at once
 * (e.g. `api_key = "ghp_..."` matches both `github-pat` and the generic
 * `generic-api-key-assignment`, and possibly the entropy detector). Emitting
 * all of them double-counts one secret and pollutes baselines/SARIF. We
 * therefore collect every candidate with its [start,end) span and keep only
 * the highest-precedence candidate for any overlapping span:
 *   tier (specific > generic > entropy) → severity → longer span → earlier column.
 */
export function detectLine(
  line: string,
  options: DetectOptions = DEFAULT_DETECT_OPTIONS,
): LineMatch[] {
  const candidates: Candidate[] = [];

  for (const rule of options.rules) {
    rule.regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.regex.exec(line)) !== null) {
      // The secret is the first defined capture group (rules may use an
      // alternation with several groups, e.g. quoted | unquoted); fall back to
      // the whole match when a rule has no capture groups.
      let secret = m[0];
      for (let gi = 1; gi < m.length; gi++) {
        if (m[gi] !== undefined) {
          secret = m[gi]!;
          break;
        }
      }
      const index =
        secret === m[0] ? m.index : line.indexOf(secret, m.index);
      const start = index < 0 ? m.index : index;
      candidates.push({
        ruleId: rule.id,
        severity: rule.severity,
        column: start + 1,
        match: redact(secret),
        rawMatch: secret,
        start,
        end: start + secret.length,
        tier: rule.generic ? TIER_GENERIC : TIER_SPECIFIC,
      });
      // Guard against zero-length matches causing an infinite loop.
      if (m.index === rule.regex.lastIndex) rule.regex.lastIndex++;
    }
  }

  if (options.enableEntropy) {
    for (const hit of findHighEntropyTokens(line, options.entropy)) {
      candidates.push({
        ruleId: ENTROPY_RULE_ID,
        severity: ENTROPY_SEVERITY,
        column: hit.index + 1,
        match: redact(hit.token),
        rawMatch: hit.token,
        entropy: Number(hit.entropy.toFixed(3)),
        start: hit.index,
        end: hit.index + hit.token.length,
        tier: TIER_ENTROPY,
      });
    }
  }

  // Greedy precedence: sort best-first, accept non-overlapping spans.
  candidates.sort((a, b) => {
    if (b.tier !== a.tier) return b.tier - a.tier;
    const sev = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sev !== 0) return sev;
    const len = b.end - b.start - (a.end - a.start);
    if (len !== 0) return len;
    return a.start - b.start;
  });

  const claimed: Array<[number, number]> = [];
  const accepted: Candidate[] = [];
  for (const c of candidates) {
    if (claimed.some(([cs, ce]) => c.start < ce && c.end > cs)) continue;
    claimed.push([c.start, c.end]);
    accepted.push(c);
  }

  // Emit in source order (by column) for stable, readable output.
  accepted.sort((a, b) => a.column - b.column);
  return accepted.map(({ start: _s, end: _e, tier: _t, ...rest }) => rest);
}
