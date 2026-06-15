import pc from "picocolors";
import type { Finding, Severity } from "../types.js";
import { buildSummary, SEVERITIES } from "./report.js";

function severityColor(sev: Severity, text: string): string {
  switch (sev) {
    case "critical":
      return pc.bgRed(pc.white(` ${text} `));
    case "high":
      return pc.red(text);
    case "medium":
      return pc.yellow(text);
    case "low":
      return pc.blue(text);
  }
}

/**
 * Render findings as colorized, file-grouped output.
 */
export function renderPretty(
  findings: Finding[],
  scannedFiles: number,
): string {
  const lines: string[] = [];

  if (findings.length === 0) {
    lines.push(pc.green("✔ No secrets detected."));
    lines.push(pc.dim(`  Scanned ${scannedFiles} file(s).`));
    return lines.join("\n");
  }

  const byFile = new Map<string, Finding[]>();
  for (const f of findings) {
    const arr = byFile.get(f.path) ?? [];
    arr.push(f);
    byFile.set(f.path, arr);
  }

  for (const [path, fileFindings] of byFile) {
    lines.push(pc.underline(pc.bold(path)));
    for (const f of fileFindings) {
      const loc = pc.dim(`${f.line}:${f.column}`);
      const sev = severityColor(f.severity, f.severity.toUpperCase());
      const rule = pc.cyan(f.ruleId);
      const entropy =
        f.entropy !== undefined ? pc.dim(` entropy=${f.entropy}`) : "";
      lines.push(`  ${loc}  ${sev}  ${rule}  ${pc.dim(f.match)}${entropy}`);
    }
    lines.push("");
  }

  const summary = buildSummary(findings);
  const parts = SEVERITIES.filter((s) => summary.bySeverity[s] > 0).map((s) =>
    severityColor(s, `${summary.bySeverity[s]} ${s}`),
  );
  lines.push(
    pc.bold(
      `✖ ${summary.total} finding(s) across ${byFile.size} file(s) ` +
        `(${scannedFiles} scanned): ` +
        parts.join(", "),
    ),
  );
  return lines.join("\n");
}
