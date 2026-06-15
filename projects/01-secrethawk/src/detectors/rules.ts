import type { Severity } from "../types.js";

/**
 * A data-driven regex rule. Adding a new rule is as simple as appending
 * an entry to {@link RULES}.
 */
export interface Rule {
  id: string;
  description: string;
  severity: Severity;
  /** Global regex. The first capture group (if any) is treated as the secret. */
  regex: RegExp;
  /**
   * True for low-specificity "generic assignment" rules (e.g. `password=...`).
   * When a generic match overlaps a specific provider match on the same span,
   * the specific one wins (see overlap suppression in detectors/index.ts).
   */
  generic?: boolean;
}

/**
 * The built-in rule pack. Each regex uses the global flag so we can find
 * every occurrence on a line.
 */
export const RULES: Rule[] = [
  {
    id: "aws-access-key-id",
    description: "AWS Access Key ID",
    severity: "high",
    regex: /\b((?:AKIA|ASIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ABIA|ACCA)[A-Z0-9]{16})\b/g,
  },
  {
    id: "aws-secret-access-key",
    description: "AWS Secret Access Key",
    severity: "critical",
    regex:
      /\baws_secret_access_key\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})["']?/gi,
  },
  {
    id: "github-pat",
    description: "GitHub Personal Access Token",
    severity: "critical",
    regex: /\b(ghp_[A-Za-z0-9]{36})\b/g,
  },
  {
    id: "github-fine-grained-pat",
    description: "GitHub Fine-Grained Personal Access Token",
    severity: "critical",
    regex: /\b(github_pat_[A-Za-z0-9_]{22,})\b/g,
  },
  {
    id: "slack-token",
    description: "Slack Token",
    severity: "high",
    regex: /\b(xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  },
  {
    id: "google-api-key",
    description: "Google API Key",
    severity: "high",
    regex: /\b(AIza[A-Za-z0-9_-]{35})\b/g,
  },
  {
    id: "private-key-block",
    description: "Private Key Block",
    severity: "critical",
    regex: /(-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----)/g,
  },
  {
    id: "jwt",
    description: "JSON Web Token",
    severity: "medium",
    regex: /\b(eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
  },
  {
    // Quoted form OR safe unquoted .env/YAML form. The unquoted branch uses a
    // restricted charset + terminator so it does NOT match code expressions
    // like `password = hashPassword(x)` or `pwd = obj.prop` (which contain
    // `(`/`.`), only bare secret-like values such as `PASSWORD=s3cr3tvalue`.
    id: "generic-password-assignment",
    description: "Generic password assignment",
    severity: "medium",
    generic: true,
    regex:
      /\b(?:password|passwd|pwd)\s*[:=]\s*(?:["']([^"'\s]{6,})["']|([A-Za-z0-9_\-+/=]{6,})(?=$|[\s"',;]))/gi,
  },
  {
    // Quoted form OR safe unquoted .env/YAML form (see note above). The
    // unquoted branch avoids `token = process.env.X` style false positives.
    id: "generic-api-key-assignment",
    description: "Generic API key assignment",
    severity: "medium",
    generic: true,
    regex:
      /\b(?:api[_-]?key|apikey|secret|token|access[_-]?token)\s*[:=]\s*(?:["']([^"'\s]{8,})["']|([A-Za-z0-9_\-+/=]{8,})(?=$|[\s"',;]))/gi,
  },
];
