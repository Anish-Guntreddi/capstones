# SecretHawk

A fast, zero-config TypeScript CLI that scans a directory tree for hardcoded
secrets. It combines named regex detectors for common providers with a
Shannon-entropy heuristic for high-entropy strings, and supports allowlisting
and baselines so accepted findings don't fail your build. Designed for CI and
as a pre-commit hook.

- Node 24, ESM, TypeScript strict.
- Detectors are data-driven — adding a rule is a one-line change.
- Secrets are always redacted in output (first 4 + last 2 chars).

## Install

```bash
cd projects/01-secrethawk
npm install
npm run build
```

Run the built CLI:

```bash
node dist/cli.js scan .
```

Or run from source during development:

```bash
npm run dev -- scan .
```

## Commands

### `secrethawk scan <path>`

Walk `<path>`, run all detectors line-by-line, print findings, and exit `1`
if any finding remains (else `0`).

```bash
secrethawk scan src
secrethawk scan . --format json
secrethawk scan . --format sarif > results.sarif
secrethawk scan . --baseline .secrethawk-baseline.json
```

Options:

| Flag | Description | Default |
| --- | --- | --- |
| `-f, --format <fmt>` | `pretty`, `json`, or `sarif` | `pretty` |
| `-b, --baseline <file>` | Baseline file of accepted findings to ignore | — |

### `secrethawk baseline <path>`

Scan and write the current findings as an accepted baseline. Re-running `scan`
with `--baseline` will ignore everything captured here.

```bash
secrethawk baseline . --output .secrethawk-baseline.json
```

### `secrethawk pre-commit`

Scan only the staged files (`git diff --cached --name-only`) and block the
commit (exit `1`) on findings. See the pre-commit section below.

## Output formats

- **pretty** (default): colorized, grouped by file, with redacted match and
  location. Honors `NO_COLOR`.
- **json**: a structured report:

  ```json
  {
    "version": "1.0.0",
    "scannedFiles": 12,
    "findings": [
      {
        "ruleId": "aws-access-key-id",
        "severity": "high",
        "path": "src/config.js",
        "line": 4,
        "column": 23,
        "match": "AKIA**************LE",
        "fingerprint": "…"
      }
    ],
    "summary": { "total": 1, "bySeverity": { … }, "byRule": { … } }
  }
  ```

- **sarif**: valid SARIF 2.1.0, suitable for upload to GitHub code scanning.

## Configuration — `.secrethawk.json`

Place a `.secrethawk.json` at the root you scan:

```json
{
  "allowlist": {
    "paths": ["**/*.example", "docs/**"],
    "patterns": ["EXAMPLE$"]
  },
  "ignore": ["**/*.min.js", "**/*.map"],
  "entropy": {
    "enabled": true,
    "threshold": 4.0,
    "minLength": 20
  }
}
```

- `allowlist.paths`: glob paths (`*`, `**`) whose findings are ignored.
- `allowlist.patterns`: regexes; a finding whose raw secret matches is ignored.
- `ignore`: extra globs skipped while walking (on top of the built-in skip
  list and any `.gitignore` files).
- `entropy`: tune or disable the high-entropy detector.

### Inline allow

Add a `// secrethawk:allow` comment on a line to suppress findings on that
line:

```js
const demoKey = "AKIAIOSFODNN7EXAMPLE"; // secrethawk:allow
```

### Baselines

```bash
# Accept all current findings
secrethawk baseline . --output .secrethawk-baseline.json

# Future scans ignore baselined findings; new secrets still fail
secrethawk scan . --baseline .secrethawk-baseline.json
```

Baseline matching uses a stable fingerprint of `ruleId + path + secret`, so
findings survive small line shifts.

## Rules

| Rule id | Description | Severity |
| --- | --- | --- |
| `aws-access-key-id` | AWS Access Key ID | high |
| `aws-secret-access-key` | AWS Secret Access Key | critical |
| `github-pat` | GitHub Personal Access Token (`ghp_…`) | critical |
| `github-fine-grained-pat` | GitHub fine-grained PAT (`github_pat_…`) | critical |
| `slack-token` | Slack token (`xox[baprs]-…`) | high |
| `google-api-key` | Google API Key (`AIza…`) | high |
| `private-key-block` | `-----BEGIN … PRIVATE KEY-----` blocks | critical |
| `jwt` | JSON Web Token (`eyJ….….…`) | medium |
| `generic-password-assignment` | `password=`/`pwd=` assignments | medium |
| `generic-api-key-assignment` | `api_key=`/`token=`/`secret=` assignments | medium |
| `high-entropy-string` | Shannon-entropy heuristic (≥ 4.0, len ≥ 20) | medium |

The built-in walker always skips `node_modules`, `.git`, `dist`, common build
caches, and binary file extensions.

## CI usage (GitHub Actions)

```yaml
name: secret-scan
on: [push, pull_request]

jobs:
  secrethawk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - working-directory: projects/01-secrethawk
        run: |
          npm ci
          npm run build
      - name: Scan repository
        working-directory: projects/01-secrethawk
        run: node dist/cli.js scan ../.. --format sarif > results.sarif
      - name: Upload SARIF to code scanning
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: projects/01-secrethawk/results.sarif
```

To fail the build on findings, run `node dist/cli.js scan ../..` (exit code 1
fails the job).

## Pre-commit usage

Using [pre-commit](https://pre-commit.com) with the included
`.pre-commit-config.yaml`:

```bash
pip install pre-commit
pre-commit install
# Now every commit runs: npx secrethawk pre-commit
```

`.pre-commit-config.yaml`:

```yaml
repos:
  - repo: local
    hooks:
      - id: secrethawk
        name: SecretHawk secret scan
        entry: npx secrethawk pre-commit
        language: system
        pass_filenames: false
        stages: [pre-commit]
```

Or wire it directly as a Git hook:

```bash
echo 'node "$(git rev-parse --show-toplevel)/projects/01-secrethawk/dist/cli.js" pre-commit' \
  > .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
```

## Development

```bash
npm run dev -- scan fixtures/dirty   # run from source
npm run lint                         # tsc --noEmit
npm run test:run                     # vitest run
npm run build                        # bundle to dist/
```

## Fixtures

- `fixtures/dirty/` — files with planted, OBVIOUSLY-FAKE secrets (AWS-documented
  example keys, jwt.io sample token). Scanning exits `1`.
- `fixtures/clean/` — files with no secrets. Scanning exits `0`.
