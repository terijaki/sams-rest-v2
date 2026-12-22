import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";

const root = join(import.meta.dir, "..");

function readBunVersion(): string {
  return readFileSync(join(root, ".bun-version"), "utf8").trim();
}

describe("bun version sync", () => {
  it("keeps .bun-version as the single source of truth", () => {
    const bunVersion = readBunVersion();
    expect(bunVersion).toMatch(/^\d+\.\d+\.\d+$/);

    const pkg = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8"),
    ) as { packageManager?: string };
    expect(pkg.packageManager).toBe(`bun@${bunVersion}`);

    const workflowsDir = join(root, ".github", "workflows");
    const workflowFiles = readdirSync(workflowsDir).filter(
      (name) => name.endsWith(".yml") || name.endsWith(".yaml"),
    );
    expect(workflowFiles.length).toBeGreaterThan(0);

    let setupBunSteps = 0;
    for (const name of workflowFiles) {
      const content = readFileSync(join(workflowsDir, name), "utf8");
      if (!content.includes("oven-sh/setup-bun")) {
        continue;
      }
      const matches = content.match(/oven-sh\/setup-bun@[\w.]+/g) ?? [];
      setupBunSteps += matches.length;
      expect(content).toContain("bun-version-file: .bun-version");
      expect(content).not.toMatch(/^\s*bun-version:\s*/m);
    }
    expect(setupBunSteps).toBeGreaterThan(0);

    const environment = readFileSync(
      join(root, ".cursor", "environment.json"),
      "utf8",
    );
    expect(environment).toContain(".bun-version");
    expect(environment).not.toMatch(/bun-v\d+\.\d+\.\d+/);
  });
});
