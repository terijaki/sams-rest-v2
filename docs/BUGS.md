# SAMS API — Known Bugs & Quirks

Tested against `https://www.volleyball-baden.de/api/v2` on **2026-12-27**.  
All findings are verified against the remote Swagger spec at `https://www.volleyball-baden.de/api/v2/swagger.json`.  
All issues are upstream API defects, unless noted otherwise.

Resolved bugs stay in the index with severity **Fixed** and a `resolved` date in `src/upstream/bugs.ts` (they are not live-probed).

---

## Bug Index

| #   | Slug                                   | Endpoint                                                              | Severity | Summary                                                                                                                         |
| --- | -------------------------------------- | --------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `sbvv-missing-from-associations`       | `GET /associations`                                                   | Fixed    | SBVV (`2b7571b5-…`) was absent from the paginated list; fixed upstream 2026-12-22 (211 associations, SBVV top-level)            |
| 2   | `team-logo-screen-null`                | `GET /teams/{uuid}`                                                   | Medium   | `logoImageForScreenOutputLink` always `null` despite being documented as a `url`-format field                                   |
| 3   | `rankings-score-including-losses-null` | `GET /leagues/{uuid}/rankings`                                        | Low      | `scoreIncludingLosses` always `null`                                                                                            |
| 4   | `accept-json-406`                      | Any endpoint                                                          | Low      | `Accept: application/json` returns HTTP 406 — only `application/hal+json` is served                                             |
| 5   | `team-empty-string-nullables`          | `GET /teams/{uuid}`                                                   | Low      | `shortName` and `clubCode` return `""` for unset values instead of `null`                                                       |
| 6   | `match-date-format`                    | `GET /match-days/{uuid}/league-matches`, `GET /league-matches`        | Low      | `date` field declared as `format: date-time` but API returns a date-only string (`YYYY-MM-DD`)                                  |
| 7   | `match-ref-results-nullable-ref`       | `GET /match-days/{uuid}/league-matches`, `GET /league-matches`        | High     | `referees` and `results` fields use `$ref + nullable: true` — invalid per OpenAPI 3.0; breaks code generators                   |
| 8   | `hierarchy-parent-null`                | `GET /league-hierarchies`                                             | Medium   | `parentLeagueHierarchyUuid` is documented as non-null string but API returns `null` for root hierarchy nodes                    |
| 9   | `competition-null-timestamps`          | `GET /competitions`, `GET /leagues/{uuid}`, `GET /super-competitions` | Medium   | `superCompetitionUuid`, `latestResultUpdate`, `latestStructuralUpdate` return `null` when unset but spec omits `nullable: true` |
| 10  | `embedded-sub-competitions-array`      | `GET /super-competitions`                                             | Medium   | `_embedded.sub_competitions` is a JSON array but spec models `_embedded` values as objects (record), breaking strict validators |
| 11  | `matchday-date-format`                 | `GET /leagues/{uuid}/match-days`, `GET /match-days`                   | Low      | `matchdate` declared as `format: date-time` but API returns a date-only string (`YYYY-MM-DD`)                                   |
| 12  | `event-types-array-response`           | `GET /event-types`                                                    | Medium   | Returns a JSON array of event types but spec declares a single `EventType` object                                               |
| 13  | `hal-links-embedded-refs`              | Most HAL resources                                                    | High     | `Links`/`Embedded` remain `{ empty?: boolean }` stubs; `LinkDto` flaps in/out of components; API still sends HAL maps and null  |

Slug is the stable code identifier (`src/upstream/bugs.ts`). Numeric `#` is kept for weekly report history.

---

## Detailed Findings

### Bug 1 — SBVV missing from `GET /associations` list

**Status: Fixed upstream as of 2026-12-22** (`resolved` in `src/upstream/bugs.ts`).  
**Endpoint:** `GET /associations`  
**Spec:** No filter parameter is documented that would exclude any association. The `association` query param filters _by parent_, not _against_ a result — `GET /associations` is documented as returning all accessible associations.  
**Previous behaviour:** 210 associations across 3 pages. SBVV (`Südbadischer Volleyball-Verband`, UUID `2b7571b5-f985-c552-ea1c-f819ed3811c1`) was absent from all pages while its sub-associations appeared. Direct `GET /associations/2b7571b5-…` still returned the resource.  
**Verified 2026-12-22:** 211 associations; SBVV is present as a top-level list entry; no missing parent UUIDs observed. No SDK workaround was required.

---

### Bug 2 — `logoImageForScreenOutputLink` always `null`

**Endpoint:** `GET /teams/{uuid}`  
**Spec (`TeamDto`):** `logoImageForScreenOutputLink` is defined as `type: string, format: url` — a non-nullable URL field.  
**Actual:** Returns `null` for every tested team, including teams that have a populated `logoImageLink`.

```json
{
  "logoImageLink": "https://dvv.sams-server.de/uploads/…/USV-pink.png",
  "logoImageForScreenOutputLink": null
}
```

`logoImageLink` URLs are valid and return HTTP 200. Use `logoImageLink` as the only reliable logo source.

---

### Bug 3 — `scoreIncludingLosses` always `null` in rankings

**Endpoint:** `GET /leagues/{uuid}/rankings`  
**Spec (`LeagueRankingsEntryDto`):** `scoreIncludingLosses` is defined as `type: string`.  
**Actual:** Always `null` across all tested leagues. All other stat fields (`wins`, `losses`, `setWins`, `setLosses`, `matchesPlayed`, `points`) are correctly populated.

---

### Bug 4 — `Accept: application/json` returns HTTP 406

**All endpoints.**  
**Spec:** Response content type is defined as `application/hal+json; charset=UTF-8` only — `application/json` is not listed as an accepted variant.  
**Actual:** Confirmed — `Accept: application/json` → HTTP 406, `Accept: */*` → HTTP 200.  
**This is spec-compliant behaviour** but diverges from common REST API practice. Always send `Accept: */*`.

---

### Bug 5 — `shortName` / `clubCode` return `""` for unset values

**Endpoints:** `GET /teams/{uuid}`, `GET /sportsclubs/{uuid}`  
**Spec (`TeamDto`):** Both fields are `type: string` with no default value defined.  
**Actual:** Unset optional fields return `""` (empty string) rather than `null`.

```json
{ "shortName": "", "clubCode": "" }
```

Callers must guard against both `null` and `""` to detect a missing value.

---

### Bug 6 — `date` field declared as `date-time` but returns a date-only string

**Endpoints:** `GET /match-days/{uuid}/league-matches`, `GET /league-matches`  
**Spec (`LeagueMatchDto`, `CompetitionMatchDto`):** The `date` property is defined as `type: string, format: date-time`.  
**Actual:** The API returns a plain date string — `YYYY-MM-DD` — with no time component.

```json
{ "date": "2025-10-04", "time": "14:00" }
```

Note that the `time` is a separate string field (`HH:mm`), confirming the intent is a date-only `date` field. The `date-time` format in the spec is wrong — it should be `date`.  
**Workaround:** Override `date.format` to `"date"` in `parser.patch.schemas` for both DTOs (see `src/codegen/schema-patches.ts`).

---

### Bug 7 — `referees` / `results` use `$ref + nullable: true` — invalid OpenAPI 3.0 syntax

**Endpoints:** `GET /match-days/{uuid}/league-matches`, `GET /league-matches`  
**Spec (`LeagueMatchDto`, `CompetitionMatchDto`):** Both `referees` and `results` are defined as `$ref` fields with a `nullable: true` sibling key:

```json
{
  "referees": {
    "$ref": "#/components/schemas/RefereeTeamDto",
    "nullable": true
  },
  "results": {
    "$ref": "#/components/schemas/VolleyballMatchResultsDto",
    "nullable": true
  }
}
```

**Why it's wrong:** OpenAPI 3.0 forbids adding `nullable: true` (or any other keyword) next to a `$ref` — a `$ref` replaces its containing object entirely. The correct pattern is `allOf: [{ $ref: "..." }]` at the same level as `nullable: true`. Because of this, spec-compliant code generators may silently discard the `nullable: true` and generate non-nullable schemas.

**Actual API behaviour:** Both fields return `null` when no data is available — `referees: null` when no referees are assigned; `results: null` for unplayed matches.

```json
{ "referees": null, "results": null }
```

**Impact:** After updating `@hey-api/openapi-ts` (≥ v0.92.x), the generated Zod validator for `getAllLeagueMatches` started rejecting responses where `referees` or `results` is `null`. The SDK `responseValidator` threw synchronously, bypassing the lambda's error handling and causing a silent 500 with no Sentry report.  
**Workaround:** In `parser.patch.schemas` (`src/codegen/schema-patches.ts`) replace both properties with `{ allOf: [property], nullable: true }` — wrapping the `$ref` in an `allOf` moves `nullable: true` to a non-`$ref` schema object, which the generator correctly converts to `z.union([zType, z.null()])` and TypeScript `Type | null`.

---

### Bug 8 — `parentLeagueHierarchyUuid` declared non-null but API returns `null`

**Endpoint:** `GET /league-hierarchies`  
**Spec (`LeagueHierarchyDto`):** `parentLeagueHierarchyUuid` is defined as `type: string` (no null union).  
**Actual:** Root hierarchy elements return `parentLeagueHierarchyUuid: null`.

```json
{
  "uuid": "...",
  "name": "Verbandsliga",
  "parentLeagueHierarchyUuid": null
}
```

**Impact:** The generated SDK/Zod response validator rejects valid hierarchy responses with `Invalid input: expected string, received null`. This broke `/tabelle` sorting when reading hierarchy levels through `getAllLeagueHierarchies`.  
**Workaround:** Patch `LeagueHierarchyDto` in `parser.patch.schemas` (`src/codegen/schema-patches.ts`) to make `parentLeagueHierarchyUuid` nullable before regenerating the client.

---

### Bug 9 — Competition/League timestamp fields return `null` when unset

**Endpoints:** `GET /competitions`, `GET /competitions/{uuid}`, `GET /leagues/{uuid}`, `GET /super-competitions`, `GET /super-competitions/{uuid}`  
**Discovered:** 2026-08-27 (PR #11 live CI, `getAllCompetitions` Zod failure)  
**Spec (`CompetitionDto`, `LeagueDto`, `SuperCompetitionDto`):** `superCompetitionUuid`, `latestResultUpdate`, and `latestStructuralUpdate` are `type: string` / `format: date-time` with no `nullable: true`.  
**Actual:** Unset values are returned as JSON `null`, not omitted.

```json
{
  "superCompetitionUuid": null,
  "latestResultUpdate": null,
  "latestStructuralUpdate": null
}
```

**Impact:** Generated Zod validators reject valid list/detail responses (`expected string, received null`).  
**Workaround:** Patch the three DTOs in `src/codegen/schema-patches.ts` to set `nullable: true` on those fields before regenerating. Live probe: `competition-null-timestamps` (`bun run bugs`).

---

### Bug 10 — `_embedded.sub_competitions` is an array, spec expects object map

**Endpoint:** `GET /super-competitions` (embedded sub-competitions per operation description)  
**Discovered:** 2026-08-27 (PR #11 live CI, `getAllSuperCompetitions` Zod failure)  
**Re-checked:** 2026-12-27 — still present (API returns arrays; spec still models `_embedded` values as objects). Weekly health on 2026-12-26 briefly reported Fixed because the live swagger temporarily lacked an inline `additionalProperties: { type: object }` shape (likely `$ref` to the `Embedded` stub while `LinkDto` was also missing); the probe now treats that `$ref` as object-shaped so it does not false-report Fixed.  
**Spec (`SuperCompetitionDto._embedded`):** `type: object` with `additionalProperties: { type: object }` — each embedded key maps to an object.  
**Actual:** Sub-competitions are returned as a HAL array under `_embedded.sub_competitions`.

```json
{
  "_embedded": {
    "sub_competitions": [{ "uuid": "…", "name": "…" }]
  }
}
```

**Impact:** Code generators emit `z.record(…, z.object(…))` for `_embedded`, which rejects array payloads (`expected record, received array`). Same HAL looseness applies to `CompetitionDto._embedded`.  
**Workaround:** Keep replacing `_embedded` with `{ type: "object", additionalProperties: true }` on `CompetitionDto` and `SuperCompetitionDto` in `src/codegen/schema-patches.ts`. Live probe: `embedded-sub-competitions-array` (`bun run bugs`).

---

### Bug 11 — `matchdate` field declared as `date-time` but returns a date-only string

**Endpoints:** `GET /leagues/{uuid}/match-days`, `GET /match-days`, `GET /match-days/{uuid}`  
**Discovered:** 2026-08-27 (PR #11 live CI, `getMatchDaysForLeague` Zod failure)  
**Spec (`LeagueMatchDayDto`):** `matchdate` is `type: string, format: date-time`.  
**Actual:** The API returns a plain date string — `YYYY-MM-DD` — with no time component (same pattern as `match-date-format` on match `date`).

```json
{ "matchdate": "2025-10-04", "name": "1. Spieltag" }
```

**Impact:** Generated Zod validators reject valid match-day list responses (`Invalid ISO datetime`).  
**Workaround:** Patch `LeagueMatchDayDto.matchdate` to `format: "date"` in `src/codegen/schema-patches.ts`. Live probe: `matchday-date-format` (`bun run bugs`).

---

### Bug 12 — `GET /event-types` returns an array, spec declares a single object

**Endpoint:** `GET /event-types`  
**Discovered:** 2026-08-27 (PR #11 live CI, `getEventTypes` Zod failure)  
**Spec:** Response `200` schema is `$ref: EventType` (one object).  
**Actual:** Returns a JSON array of event type objects.

```json
[
  {
    "uuid": "…",
    "name": "VBL I Schiedsrichterseminare",
    "category": "Schiedsrichter"
  }
]
```

**Impact:** Generated Zod validator rejects valid responses (`expected object, received array`).  
**Workaround:** Patch operation `GET /event-types` response to `{ type: array, items: { $ref: EventType } }` in `src/codegen/operation-patches.ts`.

**Live coverage:** Not probed and not in the API graph. Package API keys often get HTTP 403 for `/event-types` (and `/events`), and the route is association-calendar metadata outside the club-site baseline. The operation patch and SDK methods remain.

---

### Bug 13 — HAL `_links` / `_embedded` collapsed to stub component refs

**Discovered:** 2026-11-28 (swagger regeneration / PR #36 review)  
**Re-checked:** 2026-12-27  
**Spec:** `Links` and `Embedded` components are still `{ empty?: boolean }` stubs. `LinkDto` (`{ href: string }`) is usually present in upstream components, but it disappeared again on 2026-12-26 while many DTO `_links` maps (and this package’s `Links` rewrite) still `$ref` it — regeneration then fails with `Reference not found: #/components/schemas/LinkDto`. Most DTO `_links` / `_embedded` properties are inline HAL maps; only a few schemas (e.g. `HalRepresentation`, `MatchTeamStatisticsDto`) still `$ref` the stub `Links`/`Embedded` components.  
**Actual:** Responses still use HAL link maps (`{ self: { href: "…" } }`) and often send `null` for unset HAL sections — unchanged API behaviour.  
**Impact:** Generated Zod that trusts the stub `Links`/`Embedded` shapes (or treats `_links`/`_embedded` as optional-only) rejects live payloads when those fields are `null` or real link maps. Missing `LinkDto` breaks codegen entirely.  
**Workaround:** Keep rewriting `Links`/`Embedded` to map shapes and expand remaining DTO `$ref`s to nullable HAL maps in `src/codegen/schema-patches.ts`. Re-inject `LinkDto` via `openApiInputPatch` when upstream omits it (no-op when present).  
**Live probe:** `hal-links-embedded-refs` (`bun run bugs`) — fails open while `Links` remains the `{ empty?: boolean }` stub.
