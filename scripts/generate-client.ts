#!/usr/bin/env bun
/**
 * Generate the SAMS REST v2 fetch SDK, types, and Zod schemas.
 *
 * Fetches the public swagger document only. Do not attach SAMS_API_KEY (or any
 * other secret) to this request — the spec is unauthenticated and CI drift
 * checks run without the key on purpose.
 */

import { createClient } from "@hey-api/openapi-ts";
import { SAMS_SWAGGER_URL } from "../src/constants";
import {
  applySchemaPatchPipeline,
  openApiInputPatch,
} from "../src/codegen/schema-patches";
import { operationPatches } from "../src/codegen/operation-patches";

if (process.env.SAMS_API_KEY) {
  delete process.env.SAMS_API_KEY;
}

await createClient({
  output: {
    path: "src/generated",
    preferExportAll: true,
    source: true,
  },
  input: SAMS_SWAGGER_URL,
  plugins: [
    {
      name: "zod",
      dates: {
        local: true, // Allow datetimes without timezone offset
        offset: true, // Allow datetimes with timezone offset like +00:00
      },
      metadata: true,
      types: {
        infer: false, // Must use infer: false due to Zod's type inference limitations with deeply-patched schemas.
      },
      exportFromIndex: true,
    },
    {
      name: "@hey-api/client-fetch",
    },
    {
      name: "@hey-api/sdk",
      validator: true,
    },
  ],
  parser: {
    // Local patch helpers use structural subsets of hey-api's schema/operation unions.
    patch: {
      input: openApiInputPatch,
      schemas: applySchemaPatchPipeline,
      operations: operationPatches,
    } as never,
  },
});
