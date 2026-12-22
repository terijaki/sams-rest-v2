#!/usr/bin/env bun
/**
 * Append a GitHub Actions job summary for unit or live `bun test` runs.
 *
 * Usage:
 *   bun scripts/write-ci-test-summary.ts unit junit-unit.xml
 *   bun scripts/write-ci-test-summary.ts live junit-live.xml
 *
 * Expects Bun 1.5 JUnit XML from:
 *   bun test --reporter=junit --reporter-outfile=... --reporter-junit-suites=flat
 */

import { appendFileSync, readFileSync } from "node:fs";
import {
  formatLiveCiSummaryMarkdown,
  formatUnitCiSummaryMarkdown,
  parseJUnitXml,
  type JUnitReport,
} from "../src/test-support/ci-test-summary";

const suite = process.argv[2];
const reportPath = process.argv[3];

if (suite !== "unit" && suite !== "live") {
  console.error(
    "Usage: bun scripts/write-ci-test-summary.ts <unit|live> <junit-report.xml>",
  );
  process.exit(1);
}

if (!reportPath) {
  console.error("Missing JUnit XML report path");
  process.exit(1);
}

let report: JUnitReport;
try {
  report = parseJUnitXml(readFileSync(reportPath, "utf8"));
} catch (error) {
  console.error(`Failed to read JUnit report: ${String(error)}`);
  process.exit(1);
}

const markdown =
  suite === "unit"
    ? formatUnitCiSummaryMarkdown(report)
    : formatLiveCiSummaryMarkdown(report);

const summaryPath = process.env.GITHUB_STEP_SUMMARY;
if (summaryPath) {
  appendFileSync(summaryPath, markdown);
} else {
  process.stdout.write(markdown);
}
