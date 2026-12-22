import { BASELINE_SAMS_OPERATIONS } from "./baseline-endpoints";
import { SAMS_API_GRAPH_STEPS } from "./sams-api-graph-steps";

/** One testcase from Bun's `--reporter=junit --reporter-junit-suites=flat` output. */
export type JUnitTestCase = {
  /** Flat name, e.g. `createSamsClient against MSW > SAMS API graph > getAllSeasons`. */
  name: string;
  status: "passed" | "failed" | "skipped";
  /** Ancestor describe titles derived by splitting `name` on ` > `. */
  ancestors: string[];
  /** Final segment of `name` (the `it(...)` title). */
  title: string;
};

export type JUnitReport = {
  tests: number;
  failures: number;
  skipped: number;
  /** Passed = tests - failures - skipped (Bun does not emit a passed count). */
  passed: number;
  testcases: JUnitTestCase[];
};

export type EndpointResult = {
  name: string;
  status: string;
  suite: string;
};

const GRAPH_SUITE_PATTERN = /SAMS API graph/i;

function statusIcon(status: string): string {
  switch (status) {
    case "passed":
      return "✅";
    case "failed":
      return "❌";
    case "skipped":
      return "⏭️";
    default:
      return "•";
  }
}

/** Single-pass XML unescape so `&amp;gt;` stays `&gt;` (CodeQL js/double-escaping). */
function decodeXmlEntities(value: string): string {
  return value.replace(
    /&(?:amp|lt|gt|quot|apos);/g,
    (entity) => XML_ENTITIES[entity] ?? entity,
  );
}

const XML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

function attributeValue(attrs: string, name: string): string | undefined {
  const match = attrs.match(new RegExp(`\\b${name}="([^"]*)"`));
  return match ? decodeXmlEntities(match[1]) : undefined;
}

function testCaseStatus(inner: string | undefined): JUnitTestCase["status"] {
  if (!inner) return "passed";
  if (/<failure[\s/>]/.test(inner) || /<error[\s/>]/.test(inner)) {
    return "failed";
  }
  if (/<skipped[\s/>]/.test(inner)) return "skipped";
  return "passed";
}

/**
 * Parse Bun 1.5 JUnit XML (`--reporter=junit`, preferably `--reporter-junit-suites=flat`).
 */
export function parseJUnitXml(xml: string): JUnitReport {
  const suitesMatch = xml.match(/<testsuites\b([^>]*)>/);
  const suitesAttrs = suitesMatch?.[1] ?? "";
  const tests = Number(attributeValue(suitesAttrs, "tests") ?? "0");
  const failures = Number(attributeValue(suitesAttrs, "failures") ?? "0");
  const skipped = Number(attributeValue(suitesAttrs, "skipped") ?? "0");

  const testcases: JUnitTestCase[] = [];
  const caseRegex = /<testcase\b([^>]*)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const match of xml.matchAll(caseRegex)) {
    const attrs = match[1];
    const name = attributeValue(attrs, "name");
    if (!name) continue;
    const parts = name
      .split(" > ")
      .map((part) => part.trim())
      .filter(Boolean);
    const title = parts.at(-1) ?? name;
    const ancestors = parts.slice(0, -1);
    testcases.push({
      name,
      status: testCaseStatus(match[2]),
      ancestors,
      title,
    });
  }

  const passed = Math.max(0, tests - failures - skipped);
  return { tests, failures, skipped, passed, testcases };
}

/** Endpoint cases registered by describeSamsApiGraphSuite (title = SDK operation name). */
export function extractGraphEndpointResults(
  report: JUnitReport,
): EndpointResult[] {
  const results: EndpointResult[] = [];

  for (const assertion of report.testcases) {
    const graphSuite = assertion.ancestors.find((title) =>
      GRAPH_SUITE_PATTERN.test(title),
    );
    if (!graphSuite) continue;
    if (!assertion.title.startsWith("get")) continue;

    results.push({
      name: assertion.title,
      status: assertion.status,
      suite: graphSuite,
    });
  }

  return results;
}

/** Live smoke / fixture cases whose titles start with a GET operation name. */
export function extractLiveSmokeResults(report: JUnitReport): EndpointResult[] {
  const results: EndpointResult[] = [];

  for (const assertion of report.testcases) {
    const liveSuite = assertion.ancestors.find(
      (title) => title.includes("smoke") || title.includes("roster"),
    );
    if (!liveSuite) continue;
    if (!assertion.title.startsWith("get")) continue;

    results.push({
      name: assertion.title,
      status: assertion.status,
      suite: liveSuite,
    });
  }

  return results;
}

function formatEndpointTable(endpoints: EndpointResult[]): string {
  if (endpoints.length === 0) {
    return "_No endpoint cases found in the JUnit report._\n";
  }

  const lines = ["| Endpoint | Status |", "| --- | --- |"];
  for (const endpoint of endpoints) {
    lines.push(
      `| \`${endpoint.name}\` | ${statusIcon(endpoint.status)} ${endpoint.status} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export function formatUnitCiSummaryMarkdown(report: JUnitReport): string {
  const graphEndpoints = extractGraphEndpointResults(report);
  const expectedSteps = SAMS_API_GRAPH_STEPS.map((step) => step.name);
  const graphNames = graphEndpoints.map((endpoint) => endpoint.name);
  const missingSteps = expectedSteps.filter(
    (name) => !graphNames.includes(name),
  );

  const lines = [
    "## Test summary",
    "",
    `**${report.passed}/${report.tests} passed**`,
    "",
    `### SAMS API graph — MSW contract (${graphEndpoints.length} endpoints)`,
    "",
    formatEndpointTable(graphEndpoints).trimEnd(),
    "",
    `### Baseline operations (${BASELINE_SAMS_OPERATIONS.length})`,
    "",
    BASELINE_SAMS_OPERATIONS.map((operation) => `\`${operation}\``).join(", "),
    "",
  ];

  if (missingSteps.length > 0) {
    lines.push(
      `> Missing from JUnit report: ${missingSteps.map((name) => `\`${name}\``).join(", ")}`,
      "",
    );
  }

  return `${lines.join("\n")}\n`;
}

export function formatLiveCiSummaryMarkdown(report: JUnitReport): string {
  const graphEndpoints = extractGraphEndpointResults(report);
  const smokeEndpoints = extractLiveSmokeResults(report);

  const lines = [
    "## Live API test summary",
    "",
    `**${report.passed}/${report.tests} passed**`,
    "",
    `### SAMS API graph — production (${graphEndpoints.length} endpoints)`,
    "",
    formatEndpointTable(graphEndpoints).trimEnd(),
    "",
  ];

  if (smokeEndpoints.length > 0) {
    lines.push(
      `### Smoke & fixture checks (${smokeEndpoints.length})`,
      "",
      formatEndpointTable(smokeEndpoints).trimEnd(),
      "",
    );
  }

  return `${lines.join("\n")}\n`;
}
