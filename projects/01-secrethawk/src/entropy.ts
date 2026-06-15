/**
 * Shannon entropy utilities used by the high-entropy detector.
 */

/**
 * Compute the Shannon entropy (in bits per character) of a string.
 *
 * Returns 0 for empty strings. Higher values indicate more randomness;
 * random base64/hex tokens typically score above ~4.0.
 */
export function shannonEntropy(value: string): number {
  if (value.length === 0) return 0;

  const counts = new Map<string, number>();
  for (const char of value) {
    counts.set(char, (counts.get(char) ?? 0) + 1);
  }

  let entropy = 0;
  const len = value.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/** Matches candidate high-entropy tokens: base64-ish / hex-ish runs. */
const TOKEN_RE = /[A-Za-z0-9+/=_-]{16,}/g;

export interface EntropyOptions {
  /** Minimum entropy (bits/char) to flag a base64-ish token. Default 4.0. */
  threshold: number;
  /**
   * Minimum entropy for pure-hex tokens. Hex has a max entropy of log2(16)=4
   * bits/char, and real random hex strings score ~3.9, so the base64 threshold
   * of 4.0 makes hex secrets (commit SHAs aside) effectively undetectable.
   * A separate, lower threshold (default 3.0) flags random hex while still
   * rejecting low-entropy/repetitive hex. Optional; defaults to 3.0.
   */
  hexThreshold?: number;
  /** Minimum token length to consider. Default 20. */
  minLength: number;
  /** Minimum length for the pure-hex path (longer to limit false positives). Optional; defaults to 32. */
  hexMinLength?: number;
}

/** Fallback hex tuning when an EntropyOptions omits the optional hex fields. */
const DEFAULT_HEX_THRESHOLD = 3.0;
const DEFAULT_HEX_MIN_LENGTH = 32;

export const DEFAULT_ENTROPY_OPTIONS: EntropyOptions = {
  threshold: 4.0,
  hexThreshold: 3.0,
  minLength: 20,
  hexMinLength: 32,
};

const HEX_RE = /^[0-9a-fA-F]+$/;

export interface EntropyHit {
  token: string;
  /** 0-based index in the source line. */
  index: number;
  entropy: number;
}

/**
 * Find high-entropy tokens within a single line of text.
 */
export function findHighEntropyTokens(
  line: string,
  options: EntropyOptions = DEFAULT_ENTROPY_OPTIONS,
): EntropyHit[] {
  const hits: EntropyHit[] = [];
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_RE.exec(line)) !== null) {
    const token = match[0];
    const isHex = HEX_RE.test(token);
    // Hex uses its own (longer) min length and (lower) entropy threshold.
    const minLen = isHex
      ? (options.hexMinLength ?? DEFAULT_HEX_MIN_LENGTH)
      : options.minLength;
    if (token.length < minLen) continue;
    const threshold = isHex
      ? (options.hexThreshold ?? DEFAULT_HEX_THRESHOLD)
      : options.threshold;
    const entropy = shannonEntropy(token);
    if (entropy >= threshold) {
      hits.push({ token, index: match.index, entropy });
    }
  }
  return hits;
}
