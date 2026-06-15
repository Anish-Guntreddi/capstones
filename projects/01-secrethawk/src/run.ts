import { statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadConfig, type Config } from "./config.js";
import {
  DEFAULT_DETECT_OPTIONS,
  type DetectOptions,
} from "./detectors/index.js";
import { scan, collectFiles } from "./scanner.js";

/**
 * Resolve the directory used as the config root for a scan target.
 *
 * When the target is a single file, `.secrethawk.json` must be read from the
 * file's PARENT directory (not `<file>/.secrethawk.json`, which never exists).
 * Falls back to the path itself if it cannot be stat-ed.
 */
function configRootFor(path: string): string {
  try {
    return statSync(path).isFile() ? dirname(path) : path;
  } catch {
    return path;
  }
}
import { applyBaseline, loadBaseline } from "./baseline.js";
import { buildReport } from "./report/report.js";
import { renderPretty } from "./report/pretty.js";
import { buildSarif } from "./report/sarif.js";
import { SECRETHAWK_VERSION } from "./version.js";
import type { Finding, Report } from "./types.js";

export type OutputFormat = "pretty" | "json" | "sarif";

export interface RunOptions {
  path: string;
  format: OutputFormat;
  baselinePath?: string;
  /** Restrict scanning to these absolute files (used by pre-commit). */
  only?: string[];
}

export interface RunResult {
  findings: Finding[];
  scannedFiles: number;
  report: Report;
  /** The rendered string for the chosen format. */
  output: string;
  /** Process exit code: 1 if any finding remains, else 0. */
  exitCode: 0 | 1;
}

function detectOptionsFromConfig(config: Config): DetectOptions {
  return {
    ...DEFAULT_DETECT_OPTIONS,
    enableEntropy: config.entropy.enabled,
    entropy: {
      threshold: config.entropy.threshold,
      hexThreshold: config.entropy.hexThreshold,
      minLength: config.entropy.minLength,
      hexMinLength: config.entropy.hexMinLength,
    },
  };
}

/**
 * Core run pipeline: load config, scan, apply baseline, render.
 * Pure with respect to process state (does not call process.exit).
 */
export async function run(options: RunOptions): Promise<RunResult> {
  const config = await loadConfig(configRootFor(options.path));
  const detect = detectOptionsFromConfig(config);

  const { findings: raw, scannedFiles } = await scan(options.path, {
    config,
    detect,
    ...(options.only ? { only: options.only } : {}),
    ...(options.baselinePath
      ? { excludeAbs: [resolve(options.baselinePath)] }
      : {}),
  });

  let findings = raw;
  if (options.baselinePath) {
    const baseline = await loadBaseline(options.baselinePath);
    findings = applyBaseline(raw, baseline);
  }

  const report = buildReport(findings, scannedFiles, SECRETHAWK_VERSION);

  let output: string;
  switch (options.format) {
    case "json":
      output = JSON.stringify(report, null, 2);
      break;
    case "sarif":
      output = JSON.stringify(buildSarif(findings, SECRETHAWK_VERSION), null, 2);
      break;
    case "pretty":
    default:
      output = renderPretty(findings, scannedFiles);
      break;
  }

  return {
    findings,
    scannedFiles,
    report,
    output,
    exitCode: findings.length > 0 ? 1 : 0,
  };
}

/**
 * Collect findings for `secrethawk baseline` (no baseline filtering).
 */
export async function collectFindings(path: string): Promise<{
  findings: Finding[];
  scannedFiles: number;
}> {
  const config = await loadConfig(configRootFor(path));
  const detect = detectOptionsFromConfig(config);
  return scan(path, { config, detect });
}

export { collectFiles };
