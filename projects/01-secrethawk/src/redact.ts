/**
 * Redaction helpers. Never print a full secret.
 */

/**
 * Redact a secret by showing the first 4 and last 2 characters,
 * masking the middle with asterisks.
 *
 * Short secrets (<= 6 chars) are fully masked to avoid leaking them.
 */
export function redact(secret: string): string {
  const len = secret.length;
  if (len === 0) return "";
  if (len <= 6) {
    return "*".repeat(len);
  }
  const first = secret.slice(0, 4);
  const last = secret.slice(-2);
  const masked = "*".repeat(len - 6);
  return `${first}${masked}${last}`;
}
