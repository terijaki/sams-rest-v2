import { readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import { PROBED_UPSTREAM_BUGS, UPSTREAM_BUGS, type UpstreamBug } from "./bugs";
import {
  embeddedSpecExpectsObjectValues,
  IMPLEMENTED_BUG_PROBE_SLUGS,
  PROBED_BUG_SLUGS,
} from "./bug-probes";

describe("upstream bug registry", () => {
  it("assigns unique ids and slugs", () => {
    const ids = UPSTREAM_BUGS.map((bug) => bug.id);
    const slugs = UPSTREAM_BUGS.map((bug) => bug.slug);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("keeps probed slugs aligned with the live probe runner", () => {
    const probed = [...PROBED_BUG_SLUGS].sort();
    const implemented = [...IMPLEMENTED_BUG_PROBE_SLUGS].sort();
    expect(probed).toEqual(implemented as typeof probed);
    expect(PROBED_BUG_SLUGS).toEqual(
      PROBED_UPSTREAM_BUGS.map((bug) => bug.slug),
    );
  });

  it("documents every registry slug in docs/BUGS.md", () => {
    const docs = readFileSync(
      new URL("../../docs/BUGS.md", import.meta.url),
      "utf8",
    );
    for (const bug of UPSTREAM_BUGS) {
      expect(docs).toContain(`\`${bug.slug}\``);
    }
  });

  it("records resolved bugs with an ISO resolved date and leaves them unprobed", () => {
    const registry = UPSTREAM_BUGS as readonly UpstreamBug[];
    const resolved = registry.filter((bug) => bug.resolved !== undefined);
    expect(resolved.length).toBeGreaterThan(0);
    for (const bug of resolved) {
      expect(bug.resolved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(bug.probed).toBe(false);
    }
  });

  it("treats Embedded $ref and object additionalProperties as object-shaped _embedded", () => {
    expect(
      embeddedSpecExpectsObjectValues({
        type: "object",
        additionalProperties: { type: "object" },
      }),
    ).toBe(true);
    expect(
      embeddedSpecExpectsObjectValues({
        $ref: "#/components/schemas/Embedded",
      }),
    ).toBe(true);
    expect(
      embeddedSpecExpectsObjectValues({
        type: "object",
        additionalProperties: true,
      }),
    ).toBe(false);
    expect(embeddedSpecExpectsObjectValues(undefined)).toBe(false);
  });
});
