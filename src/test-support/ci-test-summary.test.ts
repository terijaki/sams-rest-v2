import { describe, expect, it } from "bun:test";
import {
  extractGraphEndpointResults,
  extractLiveSmokeResults,
  formatLiveCiSummaryMarkdown,
  formatUnitCiSummaryMarkdown,
  parseJUnitXml,
  type JUnitReport,
} from "./ci-test-summary";

const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="4" assertions="4" failures="0" skipped="0" time="0.01">
  <testsuite name="sample.test.ts" tests="4" assertions="4" failures="0" skipped="0" time="0.01">
    <testcase name="createSamsClient against MSW &gt; SAMS API graph &gt; getAllSeasons" classname="sample.test.ts" time="0.001" assertions="1" />
    <testcase name="createSamsClient against MSW &gt; SAMS API graph &gt; getTeamRosterByTeamUuid" classname="sample.test.ts" time="0.001" assertions="1" />
    <testcase name="createSamsClient against MSW &gt; getTeamByUuid returns error instead of throwing when throwOnError is false" classname="sample.test.ts" time="0.001" assertions="1" />
    <testcase name="SAMS smoke (live) &gt; getAllSeasons is public" classname="sample.test.ts" time="0.001" assertions="1" />
  </testsuite>
</testsuites>
`;

const sampleReport: JUnitReport = parseJUnitXml(sampleXml);

describe("ci-test-summary", () => {
  it("parses Bun flat JUnit XML into counts and testcases", () => {
    expect(sampleReport.tests).toBe(4);
    expect(sampleReport.passed).toBe(4);
    expect(sampleReport.failures).toBe(0);
    expect(sampleReport.skipped).toBe(0);
    expect(sampleReport.testcases).toHaveLength(4);
    expect(sampleReport.testcases[0]).toMatchObject({
      title: "getAllSeasons",
      status: "passed",
      ancestors: ["createSamsClient against MSW", "SAMS API graph"],
    });
  });

  it("extracts graph endpoint cases by suite title", () => {
    expect(extractGraphEndpointResults(sampleReport)).toEqual([
      { name: "getAllSeasons", status: "passed", suite: "SAMS API graph" },
      {
        name: "getTeamRosterByTeamUuid",
        status: "passed",
        suite: "SAMS API graph",
      },
    ]);
  });

  it("extracts live smoke endpoint cases", () => {
    expect(extractLiveSmokeResults(sampleReport)).toEqual([
      {
        name: "getAllSeasons is public",
        status: "passed",
        suite: "SAMS smoke (live)",
      },
    ]);
  });

  it("formats unit summary with endpoint table and baseline list", () => {
    const markdown = formatUnitCiSummaryMarkdown(sampleReport);
    expect(markdown).toContain("## Test summary");
    expect(markdown).toContain("**4/4 passed**");
    expect(markdown).toContain("| `getAllSeasons` | ✅ passed |");
    expect(markdown).toContain("`getTeamRosterByTeamUuid`");
    expect(markdown).toContain("### Baseline operations");
  });

  it("formats live summary with graph and smoke sections", () => {
    const markdown = formatLiveCiSummaryMarkdown(sampleReport);
    expect(markdown).toContain("## Live API test summary");
    expect(markdown).toContain("### SAMS API graph — production");
    expect(markdown).toContain("### Smoke & fixture checks");
  });

  it("marks failed and skipped cases from JUnit body elements", () => {
    const report = parseJUnitXml(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="2" failures="1" skipped="1" time="0.01">
  <testsuite name="x.test.ts" tests="2" failures="1" skipped="1" time="0.01">
    <testcase name="suite &gt; boom" classname="x.test.ts" time="0.001" assertions="1">
      <failure message="expected 1 to be 2">stack</failure>
    </testcase>
    <testcase name="suite &gt; later" classname="x.test.ts" time="0.001" assertions="0">
      <skipped />
    </testcase>
  </testsuite>
</testsuites>`);
    expect(report.passed).toBe(0);
    expect(report.failures).toBe(1);
    expect(report.skipped).toBe(1);
    expect(report.testcases.map((c) => c.status)).toEqual([
      "failed",
      "skipped",
    ]);
  });

  it("decodes XML entities in a single pass without double-unescaping", () => {
    const report = parseJUnitXml(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="bun test" tests="1" failures="0" skipped="0" time="0.01">
  <testsuite name="x.test.ts" tests="1" failures="0" skipped="0" time="0.01">
    <testcase name="suite &amp;gt; literal" classname="x.test.ts" time="0.001" assertions="1" />
  </testsuite>
</testsuites>`);
    expect(report.testcases[0]?.name).toBe("suite &gt; literal");
    expect(report.testcases[0]?.title).toBe("suite &gt; literal");
  });
});
