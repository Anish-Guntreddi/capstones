import type { Finding, Severity } from "../types.js";
import { RULES, ENTROPY_RULE_ID } from "../detectors/index.js";

/** Minimal SARIF 2.1.0 types we emit. */
export interface SarifLog {
  $schema: string;
  version: "2.1.0";
  runs: SarifRun[];
}

interface SarifRun {
  tool: {
    driver: {
      name: string;
      informationUri: string;
      version: string;
      rules: SarifRule[];
    };
  };
  results: SarifResult[];
}

interface SarifRule {
  id: string;
  name: string;
  shortDescription: { text: string };
  defaultConfiguration: { level: SarifLevel };
}

interface SarifResult {
  ruleId: string;
  level: SarifLevel;
  message: { text: string };
  locations: Array<{
    physicalLocation: {
      artifactLocation: { uri: string };
      region: { startLine: number; startColumn: number };
    };
  }>;
}

type SarifLevel = "none" | "note" | "warning" | "error";

function severityToLevel(sev: Severity): SarifLevel {
  switch (sev) {
    case "critical":
    case "high":
      return "error";
    case "medium":
      return "warning";
    case "low":
      return "note";
  }
}

function ruleDescriptors(): SarifRule[] {
  const descriptors: SarifRule[] = RULES.map((r) => ({
    id: r.id,
    name: r.id,
    shortDescription: { text: r.description },
    defaultConfiguration: { level: severityToLevel(r.severity) },
  }));
  descriptors.push({
    id: ENTROPY_RULE_ID,
    name: ENTROPY_RULE_ID,
    shortDescription: { text: "High-entropy string heuristic" },
    defaultConfiguration: { level: "warning" },
  });
  return descriptors;
}

/**
 * Build a valid SARIF 2.1.0 log from findings.
 */
export function buildSarif(findings: Finding[], version: string): SarifLog {
  const results: SarifResult[] = findings.map((f) => ({
    ruleId: f.ruleId,
    level: severityToLevel(f.severity),
    message: {
      text: `Potential secret detected (${f.ruleId}): ${f.match}`,
    },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: f.path },
          region: { startLine: f.line, startColumn: f.column },
        },
      },
    ],
  }));

  return {
    $schema:
      "https://raw.githubusercontent.com/oasis-tcs/sarif-spec/master/Schemata/sarif-schema-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "SecretHawk",
            informationUri: "https://github.com/secrethawk/secrethawk",
            version,
            rules: ruleDescriptors(),
          },
        },
        results,
      },
    ],
  };
}
