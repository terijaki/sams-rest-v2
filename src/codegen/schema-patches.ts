/**
 * OpenAPI schema patches applied before @hey-api/openapi-ts generates the client.
 *
 * These compensate for upstream SAMS spec/API mismatches; see docs/BUGS.md.
 *
 * When adding a patch for a newly discovered gap, include an inline comment with:
 *   - `slug` from src/upstream/bugs.ts (add an entry in docs/BUGS.md too)
 *   - `discovered YYYY-MM-DD`
 *   - One line on spec vs actual behaviour
 *
 * Live probes: src/upstream/bug-probes.ts (`bun run bugs`).
 */

export type SchemaObject = {
  properties?: Record<string, unknown>;
  required?: string[];
  type?: string;
  additionalProperties?: unknown;
};

type SchemaPatch = (schema: SchemaObject) => void;

const LINK_DTO_REF = "#/components/schemas/LinkDto";

/** HAL link object shape. Upstream sometimes omits this component while DTOs still `$ref` it. */
export const linkDtoOpenApiSchema = {
  type: "object",
  properties: {
    href: { type: "string" },
  },
} as const;

/**
 * Ensure `LinkDto` exists before hey-api resolves `$ref`s.
 * upstream: hal-links-embedded-refs — LinkDto flapped out of components on 2026-12-26
 * (`Reference not found: #/components/schemas/LinkDto`) while DTO `_links` maps and our
 * `Links` rewrite still reference it. No-op when upstream already ships the schema.
 */
export function openApiInputPatch(spec: unknown): void {
  if (typeof spec !== "object" || spec === null) return;
  const components = (
    spec as { components?: { schemas?: Record<string, unknown> } }
  ).components;
  if (!components?.schemas) return;
  if (!components.schemas.LinkDto) {
    components.schemas.LinkDto = { ...linkDtoOpenApiSchema };
  }
}

function halPropertyIsRef(
  property: unknown,
  component: "Links" | "Embedded",
): boolean {
  if (
    typeof property !== "object" ||
    property === null ||
    !("$ref" in property)
  )
    return false;
  const ref = (property as { $ref?: string }).$ref ?? "";
  return ref === `#/components/schemas/${component}`;
}

/** Map-shaped `_links` as before the Links `$ref` regression (nullable when upstream marks it). */
export function halLinksMapProperty(
  nullable: boolean,
): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: { $ref: LINK_DTO_REF },
    ...(nullable ? { nullable: true } : {}),
  };
}

/** Generic HAL `_embedded` map (nullable when upstream marks it). */
export function halEmbeddedMapProperty(
  nullable: boolean,
): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: { type: "object", additionalProperties: true },
    ...(nullable ? { nullable: true } : {}),
  };
}

function patchLinksComponentSchema(schema: SchemaObject): void {
  delete schema.properties;
  schema.type = "object";
  schema.additionalProperties = { $ref: LINK_DTO_REF };
}

function patchEmbeddedComponentSchema(schema: SchemaObject): void {
  delete schema.properties;
  schema.type = "object";
  schema.additionalProperties = { type: "object", additionalProperties: true };
}

/**
 * Replace bare `$ref` to `Links` / `Embedded` on DTO properties with inline HAL maps.
 * Skips `_embedded` already replaced by named patches (match DTOs, competition DTOs).
 */
export function patchHalDtoProperties(schema: SchemaObject): void {
  if (!schema.properties) return;
  const links = schema.properties._links;
  if (halPropertyIsRef(links, "Links")) {
    schema.properties._links = halLinksMapProperty(
      (links as { nullable?: boolean }).nullable === true,
    );
  }
  const embedded = schema.properties._embedded;
  if (halPropertyIsRef(embedded, "Embedded")) {
    schema.properties._embedded = halEmbeddedMapProperty(
      (embedded as { nullable?: boolean }).nullable === true,
    );
  }
}

function asSchemaProperty(property: unknown): Record<string, unknown> | null {
  if (typeof property === "object" && property !== null) {
    return property as Record<string, unknown>;
  }
  return null;
}

function markAllPropertiesNullable(schema: SchemaObject): void {
  if (!schema.properties) return;
  for (const property of Object.values(schema.properties)) {
    const value = asSchemaProperty(property);
    if (value) value.nullable = true;
  }
}

function patchMatchDto(schema: SchemaObject): void {
  if (schema.properties) {
    schema.properties._embedded = {
      type: "object",
      properties: {
        team1: {
          type: "object",
          properties: {
            uuid: { type: "string" },
            name: { type: "string" },
            sportsclubUuid: { type: "string" },
          },
          required: ["uuid", "name", "sportsclubUuid"],
        },
        team2: {
          type: "object",
          properties: {
            uuid: { type: "string" },
            name: { type: "string" },
            sportsclubUuid: { type: "string" },
          },
          required: ["uuid", "name", "sportsclubUuid"],
        },
      },
    };
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
          value.nullable = false;
          break;
        case "results":
        case "referees":
        case "location":
        case "team1Mvp":
        case "team2Mvp":
          // hey-api silently drops nullable:true when paired with $ref — wrap in allOf
          // so nullable:true is on a schema object (not a $ref), which the generator
          // correctly converts to z.union([zType, z.null()]).
          schema.properties[key] = { allOf: [property], nullable: true };
          break;
        default:
          value.nullable = true;
      }
    }
    schema.required = ["uuid"];
  }
  if (
    typeof schema.properties?.date === "object" &&
    schema.properties.date !== null
  ) {
    (schema.properties.date as { format?: string }).format = "date";
  }
}

function patchMatchDayDto(schema: SchemaObject): void {
  if (!schema.properties) return;
  const matchdate = asSchemaProperty(schema.properties.matchdate);
  if (matchdate) {
    // upstream: matchday-date-format (discovered 2026-08-27) — same date-only quirk as match-date-format.
    matchdate.format = "date";
    matchdate.nullable = true;
  }
  for (const [key, property] of Object.entries(schema.properties)) {
    if (key === "matchdate") continue;
    const value = asSchemaProperty(property);
    if (!value) continue;
    switch (key) {
      case "uuid":
        value.nullable = false;
        break;
      default:
        value.nullable = true;
    }
  }
}

/**
 * Named schema patches consumed by @hey-api/openapi-ts `parser.patch.schemas`.
 * Keep keys identical to upstream component schema names.
 */
export const schemaPatches: Record<string, SchemaPatch> = {
  // upstream: hal-links-embedded-refs (discovered 2026-11-28) — `Links`/`Embedded` remain
  // `{ empty?: boolean }` stubs. LinkDto usually exists upstream but can flap; see openApiInputPatch.
  Links: patchLinksComponentSchema,
  Embedded: patchEmbeddedComponentSchema,
  // Match DTOs — discovered 2026-02-22.
  // upstream: match-date-format — `date` is format date-time in spec but API returns YYYY-MM-DD.
  // upstream: match-ref-results-nullable-ref — bare `$ref + nullable` (invalid OAS 3.0); API returns null.
  // `_embedded.team1/team2` are absent from upstream spec but present in live HAL responses.
  // NOTE: hey-api drops nullable on bare $ref — wrap in `{ allOf: [property], nullable: true }`.
  CompetitionMatchDto: patchMatchDto,
  LeagueMatchDto: patchMatchDto,
  // upstream: matchday-date-format (discovered 2026-08-27, live CI getMatchDaysForLeague).
  LeagueMatchDayDto: patchMatchDayDto,
  RefereeTeamDto: markAllPropertiesNullable,
  Location: markAllPropertiesNullable,
  VolleyballMatchResultsDto: markAllPropertiesNullable,
  // upstream: rankings-score-including-losses-null (discovered 2026-02-22): pre-season ratios can be "Infinity".
  LeagueRankingsEntryDto: (schema) => {
    if (!schema.properties) return;
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
        case "rank":
          value.nullable = false;
          break;
        case "ballRatio":
        case "setRatio":
          value.nullable = true;
          value.additionalProperties = true;
          value.oneOf = [{ type: "number" }, { type: "string" }]; // pre-season values can be "Infinity"
          break;
        default:
          value.nullable = true;
      }
    }
  },
  Address: markAllPropertiesNullable,
  TeamDto: (schema) => {
    if (!schema.properties) return;
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
        case "name":
          value.nullable = false;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  // SAMS returns null (not omitted) for unset optional fields — discovered 2026-02-22 (roster probes).
  TeamPlayerDto: (schema) => {
    if (!schema.properties) return;
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
        case "name":
          value.nullable = false;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  TeamOfficialDto: (schema) => {
    if (!schema.properties) return;
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
        case "name":
          value.nullable = false;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  SportsclubDto: (schema) => {
    if (!schema.properties) return;
    schema.required = ["uuid", "name"];
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
        case "name":
          value.nullable = false;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  Association: (schema) => {
    if (!schema.properties) return;
    schema.required = ["uuid", "name"];
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
        case "name":
          value.nullable = false;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  // upstream: hierarchy-parent-null (discovered 2026-02-22).
  LeagueHierarchyDto: (schema) => {
    if (!schema.properties) return;
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
          value.nullable = false;
          break;
        case "parentLeagueHierarchyUuid":
          value.nullable = true;
          break;
        default:
          break;
      }
    }
  },
  // upstream: competition-null-timestamps (discovered 2026-08-27).
  // upstream: embedded-sub-competitions-array (discovered 2026-08-27) — relax `_embedded` HAL shape.
  CompetitionDto: (schema) => {
    if (!schema.properties) return;
    schema.properties._embedded = {
      type: "object",
      additionalProperties: true,
    };
    for (const [key, property] of Object.entries(schema.properties)) {
      if (key === "_embedded") continue;
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
          value.nullable = false;
          break;
        case "superCompetitionUuid":
        case "latestResultUpdate":
        case "latestStructuralUpdate":
          value.nullable = true;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  // upstream: competition-null-timestamps + embedded-sub-competitions-array (discovered 2026-08-27).
  SuperCompetitionDto: (schema) => {
    if (!schema.properties) return;
    schema.properties._embedded = {
      type: "object",
      additionalProperties: true,
    };
    for (const [key, property] of Object.entries(schema.properties)) {
      if (key === "_embedded") continue;
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
          value.nullable = false;
          break;
        case "superCompetitionUuid":
        case "latestResultUpdate":
        case "latestStructuralUpdate":
          value.nullable = true;
          break;
        default:
          value.nullable = true;
      }
    }
  },
  // upstream: competition-null-timestamps (discovered 2026-08-27).
  LeagueDto: (schema) => {
    if (!schema.properties) return;
    for (const [key, property] of Object.entries(schema.properties)) {
      const value = asSchemaProperty(property);
      if (!value) continue;
      switch (key) {
        case "uuid":
          value.nullable = false;
          break;
        case "latestResultUpdate":
        case "latestStructuralUpdate":
          value.nullable = true;
          break;
        default:
          value.nullable = true;
      }
    }
  },
};

/** Named patches then generic HAL `$ref` expansion (see docs/BUGS.md `hal-links-embedded-refs`). */
export function applySchemaPatchPipeline(
  key: string,
  schema: SchemaObject,
): void {
  schemaPatches[key]?.(schema);
  patchHalDtoProperties(schema);
}
