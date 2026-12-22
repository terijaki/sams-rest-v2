import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createSamsClient } from "../create-sams-client";
import { SAMS_DEFAULT_BASE_URL } from "../constants";
import { createForbiddenTeamHandler } from "./handlers";
import { ids } from "./fixtures";
import { server } from "./server";
import { describeSamsApiGraphSuite } from "../test-support/api-graph";

describe("createSamsClient against MSW", () => {
  beforeAll(() => {
    server.listen({ onUnhandledFrame: "error" });
  });

  afterEach(() => {
    server.resetHandlers();
  });

  afterAll(() => {
    server.close();
  });

  describeSamsApiGraphSuite({
    suiteName: "SAMS API graph",
    createClient: () =>
      createSamsClient({
        baseUrl: SAMS_DEFAULT_BASE_URL,
        apiKey: "test-fixture-key",
        throwOnError: true,
      }),
  });

  it("getTeamByUuid returns error instead of throwing when throwOnError is false", async () => {
    server.use(createForbiddenTeamHandler());

    const sams = createSamsClient({
      baseUrl: SAMS_DEFAULT_BASE_URL,
      apiKey: "test-fixture-key",
      throwOnError: false,
    });

    const result = await sams.getTeamByUuid({ path: { uuid: ids.teamGuest } });
    expect(result.data).toBeUndefined();
    expect("error" in result ? result.error : undefined).toBeDefined();
    expect(result.response?.status).toBe(403);
  });
});
