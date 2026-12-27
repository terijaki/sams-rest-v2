import { afterEach, describe, expect, it } from "bun:test";
import type { GitHubFetch } from "./sams-health-github-api";
import { upsertHealthNotifyIssue } from "./sams-health-notify-sync";

type RecordedRequest = {
  method: string;
  url: string;
  body: unknown;
};

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function installNotifyEnv(): void {
  process.env.RUN_URL =
    "https://github.com/example/sams-rest-v2/actions/runs/1";
  process.env.NOTIFY_DATE = "2026-12-27";
  process.env.HAS_DRIFT = "true";
  process.env.HAS_FIXED = "false";
  process.env.FIXED_BUG_IDS = "";
  process.env.CHECK_FAILED_IDS = "";
  process.env.REGEN_FAILED = "false";
  process.env.FAILURE_STEP = "";
  process.env.SWAGGER_DRIFT_RESULT = "success";
  process.env.BUG_CHECK_RESULT = "success";
  process.env.REGENERATE_RESULT = "success";
  process.env.DRIFT_SUMMARY_MARKDOWN =
    "- **changed** `foo.type`: `boolean` → `string`";
}

afterEach(() => {
  for (const key of [
    "RUN_URL",
    "NOTIFY_DATE",
    "HAS_DRIFT",
    "HAS_FIXED",
    "FIXED_BUG_IDS",
    "CHECK_FAILED_IDS",
    "REGEN_FAILED",
    "FAILURE_STEP",
    "SWAGGER_DRIFT_RESULT",
    "BUG_CHECK_RESULT",
    "REGENERATE_RESULT",
    "DRIFT_SUMMARY_MARKDOWN",
  ]) {
    delete process.env[key];
  }
});

describe("upsertHealthNotifyIssue assignment", () => {
  it("creates a new sams-health issue assigned to the repository owner", async () => {
    installNotifyEnv();
    const recorded: RecordedRequest[] = [];

    const fetchImpl = (async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const body =
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      recorded.push({ method, url, body });

      if (method === "GET" && url.includes("/issues?")) {
        return jsonResponse([]);
      }
      if (method === "POST" && url.endsWith("/issues")) {
        return jsonResponse({
          number: 42,
          html_url: "https://github.com/example/sams-rest-v2/issues/42",
        });
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    }) as GitHubFetch;

    const result = await upsertHealthNotifyIssue({
      token: "test-token",
      owner: "example",
      repo: "sams-rest-v2",
      assigneeLogin: "repo-owner",
      fetchImpl,
    });

    expect(result).toEqual({
      number: 42,
      html_url: "https://github.com/example/sams-rest-v2/issues/42",
      action: "created",
      assignment: "assigned",
    });

    const create = recorded.find(
      (entry) => entry.method === "POST" && entry.url.endsWith("/issues"),
    );
    expect(create?.body).toMatchObject({
      assignees: ["repo-owner"],
      labels: ["sams-health", "swagger-drift"],
    });
    expect(recorded.some((entry) => entry.url.includes("/assignees"))).toBe(
      false,
    );
  });

  it("unassigns then reassigns when the open tracker is already assigned", async () => {
    installNotifyEnv();
    const recorded: RecordedRequest[] = [];

    const fetchImpl = (async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const body =
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      recorded.push({ method, url, body });

      if (method === "GET" && url.includes("/issues?")) {
        return jsonResponse([
          {
            number: 28,
            title: "[SAMS] ⚠️ swagger drift — 2026-12-20",
            state: "open",
            labels: [{ name: "sams-health" }],
            assignees: [{ login: "repo-owner" }],
          },
        ]);
      }
      if (method === "PATCH" && url.endsWith("/issues/28")) {
        return jsonResponse({
          number: 28,
          html_url: "https://github.com/example/sams-rest-v2/issues/28",
        });
      }
      if (method === "DELETE" && url.endsWith("/issues/28/assignees")) {
        return jsonResponse({});
      }
      if (method === "POST" && url.endsWith("/issues/28/assignees")) {
        return jsonResponse({});
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    }) as GitHubFetch;

    const result = await upsertHealthNotifyIssue({
      token: "test-token",
      owner: "example",
      repo: "sams-rest-v2",
      assigneeLogin: "repo-owner",
      fetchImpl,
    });

    expect(result.action).toBe("updated");
    expect(result.assignment).toBe("reassigned");
    expect(result.number).toBe(28);

    const assigneeCalls = recorded.filter((entry) =>
      entry.url.endsWith("/issues/28/assignees"),
    );
    expect(assigneeCalls.map((entry) => entry.method)).toEqual([
      "DELETE",
      "POST",
    ]);
    expect(assigneeCalls[0]?.body).toEqual({ assignees: ["repo-owner"] });
    expect(assigneeCalls[1]?.body).toEqual({ assignees: ["repo-owner"] });
  });

  it("assigns the repository owner when an open tracker has no assignee", async () => {
    installNotifyEnv();
    const recorded: RecordedRequest[] = [];

    const fetchImpl = (async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const body =
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      recorded.push({ method, url, body });

      if (method === "GET" && url.includes("/issues?")) {
        return jsonResponse([
          {
            number: 31,
            title: "[SAMS] action required — 2026-12-20",
            state: "open",
            labels: [{ name: "sams-health" }],
            assignees: [],
          },
        ]);
      }
      if (method === "PATCH" && url.endsWith("/issues/31")) {
        return jsonResponse({
          number: 31,
          html_url: "https://github.com/example/sams-rest-v2/issues/31",
        });
      }
      if (method === "POST" && url.endsWith("/issues/31/assignees")) {
        return jsonResponse({});
      }
      throw new Error(`Unexpected request: ${method} ${url}`);
    }) as GitHubFetch;

    const result = await upsertHealthNotifyIssue({
      token: "test-token",
      owner: "example",
      repo: "sams-rest-v2",
      assigneeLogin: "repo-owner",
      fetchImpl,
    });

    expect(result.action).toBe("updated");
    expect(result.assignment).toBe("assigned");

    const assigneeCalls = recorded.filter((entry) =>
      entry.url.endsWith("/issues/31/assignees"),
    );
    expect(assigneeCalls.map((entry) => entry.method)).toEqual(["POST"]);
    expect(assigneeCalls[0]?.body).toEqual({ assignees: ["repo-owner"] });
  });
});
