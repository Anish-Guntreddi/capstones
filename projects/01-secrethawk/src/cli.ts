import { Command } from "commander";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import { z } from "zod";
import { run, collectFindings, type OutputFormat } from "./run.js";
import { writeBaseline, DEFAULT_BASELINE_FILENAME } from "./baseline.js";
import { SECRETHAWK_VERSION } from "./version.js";

const FormatSchema = z.enum(["pretty", "json", "sarif"]);

function parseFormat(value: string): OutputFormat {
  const result = FormatSchema.safeParse(value);
  if (!result.success) {
    throw new Error(
      `Invalid --format "${value}". Expected one of: pretty, json, sarif.`,
    );
  }
  return result.data;
}

/**
 * List of staged files (absolute paths) from git.
 */
function stagedFiles(cwd: string): string[] {
  const out = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR"],
    { cwd, encoding: "utf8" },
  );
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((rel) => resolve(cwd, rel))
    .filter((abs) => existsSync(abs));
}

export function buildProgram(): Command {
  const program = new Command();

  program
    .name("secrethawk")
    .description("Scan a directory tree for hardcoded secrets.")
    .version(SECRETHAWK_VERSION);

  program
    .command("scan")
    .argument("<path>", "Path to a file or directory to scan")
    .description("Scan a path and report findings. Exits 1 if any finding.")
    .option("-f, --format <format>", "Output format: pretty | json | sarif", "pretty")
    .option("-b, --baseline <file>", "Baseline file of accepted findings to ignore")
    .action(
      async (
        path: string,
        opts: { format: string; baseline?: string },
      ) => {
        const format = parseFormat(opts.format);
        const result = await run({
          path,
          format,
          ...(opts.baseline ? { baselinePath: opts.baseline } : {}),
        });
        process.stdout.write(result.output + "\n");
        process.exitCode = result.exitCode;
      },
    );

  program
    .command("baseline")
    .argument("<path>", "Path to a file or directory to scan")
    .description("Write the current findings as an accepted baseline file.")
    .option(
      "-o, --output <file>",
      "Baseline output file",
      DEFAULT_BASELINE_FILENAME,
    )
    .action(async (path: string, opts: { output: string }) => {
      const { findings } = await collectFindings(path);
      const baseline = await writeBaseline(
        opts.output,
        findings,
        SECRETHAWK_VERSION,
      );
      process.stdout.write(
        `Wrote baseline with ${baseline.fingerprints.length} accepted finding(s) to ${opts.output}\n`,
      );
      process.exitCode = 0;
    });

  program
    .command("pre-commit")
    .description("Scan only staged files and block the commit on findings.")
    .option("-f, --format <format>", "Output format: pretty | json | sarif", "pretty")
    .option("-b, --baseline <file>", "Baseline file of accepted findings to ignore")
    .action(async (opts: { format: string; baseline?: string }) => {
      const format = parseFormat(opts.format);
      const cwd = process.cwd();
      const files = stagedFiles(cwd);
      if (files.length === 0) {
        process.stdout.write("No staged files to scan.\n");
        process.exitCode = 0;
        return;
      }
      const result = await run({
        path: cwd,
        format,
        only: files,
        ...(opts.baseline ? { baselinePath: opts.baseline } : {}),
      });
      process.stdout.write(result.output + "\n");
      if (result.exitCode === 1) {
        process.stderr.write(
          "\nCommit blocked: secrets detected in staged files.\n",
        );
      }
      process.exitCode = result.exitCode;
    });

  return program;
}

async function main(): Promise<void> {
  const program = buildProgram();
  await program.parseAsync(process.argv);
}

// Only auto-run when executed as the entrypoint (not when imported by tests).
const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
const thisPath = resolve(new URL(import.meta.url).pathname);
if (invokedPath && (invokedPath === thisPath || invokedPath.endsWith("cli.js"))) {
  main().catch((err: unknown) => {
    process.stderr.write(`secrethawk: ${(err as Error).message}\n`);
    process.exitCode = 2;
  });
}
