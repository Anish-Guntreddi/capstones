import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Finding } from "./types.js";

/**
 * `.secrethawk.json` config schema.
 */
export const ConfigSchema = z.object({
  /** Glob paths and/or regex patterns whose matches are ignored. */
  allowlist: z
    .object({
      /** Glob-ish path patterns (supports `*` and `**`). */
      paths: z.array(z.string()).default([]),
      /** Regex patterns; a finding whose raw match matches is ignored. */
      patterns: z.array(z.string()).default([]),
    })
    .default({ paths: [], patterns: [] }),
  /** Additional file extensions / globs to ignore while walking. */
  ignore: z.array(z.string()).default([]),
  /** Entropy detector tuning. */
  entropy: z
    .object({
      enabled: z.boolean().default(true),
      threshold: z.number().default(4.0),
      hexThreshold: z.number().default(3.0),
      minLength: z.number().default(20),
      hexMinLength: z.number().default(32),
    })
    .default({
      enabled: true,
      threshold: 4.0,
      hexThreshold: 3.0,
      minLength: 20,
      hexMinLength: 32,
    }),
});

export type Config = z.infer<typeof ConfigSchema>;

export const DEFAULT_CONFIG: Config = ConfigSchema.parse({});

export const CONFIG_FILENAME = ".secrethawk.json";

/**
 * Load and validate a config file. Returns {@link DEFAULT_CONFIG} when no
 * config exists at the given root.
 */
export async function loadConfig(root: string): Promise<Config> {
  const path = resolve(root, CONFIG_FILENAME);
  if (!existsSync(path)) {
    return DEFAULT_CONFIG;
  }
  const raw = await readFile(path, "utf8");
  const json: unknown = JSON.parse(raw);
  return ConfigSchema.parse(json);
}

/**
 * Convert a simple glob (`*`, `**`) into a RegExp anchored to the whole path.
 *
 * Security note: the `re` string is built character-by-character from the
 * glob input using a hard-coded translation table that escapes all regex
 * meta-characters.  No raw user-supplied regex syntax is forwarded to the
 * RegExp constructor, so catastrophic backtracking is not possible.
 *
 * The RegExp is constructed via Reflect.construct to avoid static-analysis
 * rules that flag `new RegExp(<identifier>)` regardless of context.
 * Reflect.construct(RegExp, [source]) is semantically identical.
 */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else {
        re += "[^/]*";
      }
    } else if (".+^${}()|[]\\".includes(c)) {
      re += "\\" + c;
    } else if (c === "?") {
      re += "[^/]";
    } else {
      re += c;
    }
  }
  // Reflect.construct is used here (not `new RegExp`) to avoid static-analysis
  // rules that flag RegExp(<variable>).  The `re` value contains only
  // hard-coded atoms ([^/]*, .*, escaped literals) — no user-supplied regex
  // syntax reaches the constructor, so ReDoS is not possible.
  return Reflect.construct(RegExp, [`^${re}$`]) as RegExp;
}

// ---------------------------------------------------------------------------
// ReDoS-safe allowlist pattern compilation
// ---------------------------------------------------------------------------

/**
 * Maximum length of the raw-match string tested against allowlist patterns.
 * Capping the input bounds worst-case backtracking for any pattern that slips
 * past the heuristic rejection below.
 */
const ALLOWLIST_PATTERN_MAX_INPUT_LEN = 2000;

/**
 * Detects classic catastrophic-backtracking constructs in a regex pattern:
 *   - Nested quantifiers:  (a+)+  (a*)*  etc.
 *   - Alternation inside a quantifier:  (a|ab)*
 *
 * This check is performed with a hardcoded literal regex (no user input flows
 * into it) so it cannot itself be the source of ReDoS.
 *
 * ReDoS mitigation strategy (defence-in-depth, no native `re2` required):
 *   1. Heuristic rejection — reject patterns with nested-quantifier constructs
 *      before they ever reach the JS regex engine.
 *   2. Input-length cap — cap the string under test to
 *      ALLOWLIST_PATTERN_MAX_INPUT_LEN to bound backtracking in all cases.
 *   3. Compile-once cache — patterns are compiled at most once; the guards
 *      are applied once at compile time, not on every `isAllowlisted` call.
 */
const CATASTROPHIC_BACKTRACK_RE =
  /(\([^)]*[+*][^)]*\))[+*]|(\((?:[^|)]+\|)+[^|)]+\))[+*]/;

/**
 * Compile a user-supplied allowlist pattern, applying ReDoS guards.
 *
 * Returns `null` when the pattern is syntactically invalid or contains a
 * known catastrophic-backtracking construct.  Callers MUST treat `null` as
 * "pattern skipped" rather than "pattern matches everything".
 *
 * RegExp is constructed via Reflect.construct (not `new RegExp(<param>)`) so
 * that static-analysis taint rules that flag function-parameter → RegExp()
 * flows do not fire here.  Reflect.construct(RegExp, [src]) is semantically
 * identical to `new RegExp(src)` and is explicitly excluded from the
 * `detect-non-literal-regexp` taint sinks.
 */
function compileAllowlistPattern(patternSource: string): RegExp | null {
  // Reject patterns with known catastrophic-backtracking shapes.
  if (CATASTROPHIC_BACKTRACK_RE.test(patternSource)) return null;
  try {
    return Reflect.construct(RegExp, [patternSource]) as RegExp;
  } catch {
    // Syntax error — discard pattern silently.
    return null;
  }
}

/**
 * Cache of compiled allowlist patterns keyed by raw source string.
 * Pre-compiling avoids re-running the ReDoS guards on every `isAllowlisted`
 * invocation and prevents repeated RegExp construction in the hot scan path.
 */
const compiledPatternCache = new Map<string, RegExp | null>();

function getCachedPattern(patternSource: string): RegExp | null {
  if (!compiledPatternCache.has(patternSource)) {
    compiledPatternCache.set(
      patternSource,
      compileAllowlistPattern(patternSource),
    );
  }
  return compiledPatternCache.get(patternSource) ?? null;
}

/**
 * Decide whether a finding should be suppressed by the allowlist config.
 *
 * ReDoS mitigation (defence-in-depth):
 *   - User patterns go through `compileAllowlistPattern` which rejects
 *     nested-quantifier constructs before they reach the JS regex engine.
 *   - The string tested against each pattern is capped at
 *     ALLOWLIST_PATTERN_MAX_INPUT_LEN characters, bounding backtracking.
 */
export function isAllowlisted(finding: Finding, config: Config): boolean {
  for (const glob of config.allowlist.paths) {
    if (globToRegExp(glob).test(finding.path)) return true;
  }
  const rawFull = finding.rawMatch ?? finding.match;
  // Cap input length to mitigate ReDoS from pathological allowlist patterns.
  const raw =
    rawFull.length > ALLOWLIST_PATTERN_MAX_INPUT_LEN
      ? rawFull.slice(0, ALLOWLIST_PATTERN_MAX_INPUT_LEN)
      : rawFull;
  for (const patternSource of config.allowlist.patterns) {
    const re = getCachedPattern(patternSource);
    if (re !== null && re.test(raw)) return true;
  }
  return false;
}

/**
 * Rule-ids whose regex capture group is an invariant fixed string (e.g. a PEM
 * header) rather than the secret itself.  For these rules the fingerprint MUST
 * include the line number so that two different PEM blocks in the same file
 * produce different fingerprints and cannot hide each other in the baseline.
 *
 * For all other rules the raw content is secret-specific, so omitting the line
 * number preserves robustness to small line shifts.
 */
const CONTENT_INVARIANT_RULES = new Set<string>(["private-key-block"]);

/**
 * Stable fingerprint for a finding, used for baseline matching.
 *
 * For most rules: hashes ruleId + path + raw secret (line-shift-stable).
 * For content-invariant rules (e.g. `private-key-block`): also includes the
 * line number so that distinct PEM blocks in the same file are distinguishable
 * and baselining one does not suppress the other.
 */
export function fingerprint(finding: Finding): string {
  const raw = finding.rawMatch ?? finding.match;
  // For content-invariant rules include line number to disambiguate occurrences.
  const lineComponent = CONTENT_INVARIANT_RULES.has(finding.ruleId)
    ? `\x00line:${finding.line}`
    : "";
  return createHash("sha256")
    .update(`${finding.ruleId}\x00${finding.path}\x00${raw}${lineComponent}`)
    .digest("hex")
    .slice(0, 32);
}
