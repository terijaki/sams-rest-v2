import { describe, expect, it } from "bun:test";
import { operationPatches } from "./operation-patches";

describe("operationPatches", () => {
  it("patches GET /event-types response to an array (event-types-array-response)", () => {
    const operation = {
      responses: {
        "200": {
          content: {
            "application/hal+json; charset=UTF-8": {
              schema: { $ref: "#/components/schemas/EventType" },
            },
          },
        },
      },
    };

    operationPatches["GET /event-types"](operation);

    expect(
      operation.responses["200"].content["application/hal+json; charset=UTF-8"]
        .schema as unknown,
    ).toEqual({
      type: "array",
      items: { $ref: "#/components/schemas/EventType" },
    });
  });
});
