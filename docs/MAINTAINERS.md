# Maintainer guide

Development workflow for `sams-rest-v2`. For package usage, see [README.md](../README.md).

## Prerequisites

- Bun (pin in `.bun-version`; keep `packageManager` in `package.json` in sync)
- Node.js **22.18+** (needed for `npm publish` OIDC in CI)

Install dependencies:

```bash
bun install
```

Cloud Agents bootstrap via `.cursor/environment.json`. The install script reads `.bun-version` and runs `bun install --frozen-lockfile`. Local Cursor does not run this file.

## Day-to-day commands

| Command                       | Purpose                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `bun lint`                    | Lint (native Bun; ignores `src/generated/**`)                                         |
| `bun fmt` / `bun fmt --check` | Format / check formatting                                                             |
| `bun check`                   | Type-check (native Bun)                                                               |
| `bun run verify`              | Lint + format check + typecheck + unit tests + build                                  |
| `bun run test` / `bun test`   | Unit tests + MSW contract suite via `bun test` (no live API, no key)                  |
| `bun run test:api`            | Live SDK graph test through production SAMS (needs key)                               |
| `bun run build`               | Dual ESM/CJS library build to `dist/` (`bun build --library` + CJS)                   |
| `bun audit --production`      | Audit shipped dependencies (not dev tooling)                                          |
| `bun run generate`            | Regenerate client from upstream swagger                                               |
| `bun run bugs`                | Live upstream bug probes — JSON report, always exits 0 (`src/upstream/bug-probes.ts`) |
| `bun run smoke`               | Fast live header/key check (`src/live/sams-smoke.live.test.ts`, needs key)            |
| `bun run swagger:drift`       | Compare two `source.json` snapshots (CI helper)                                       |

TypeScript maintenance scripts run via **bun** (`bun ./scripts/...`), invoked through `bun run <script>`.

Phase 2 uses Bun 1.5's built-in `bun test`. Live suites are excluded by default via `bunfig.toml` `[test].pathIgnorePatterns`; `test:api` / `smoke` clear that with `--path-ignore-patterns=`.

## Codegen

Regenerate from the **public** swagger document (unauthenticated fetch).

```bash
bun run generate
```

- OpenAPI URL: `https://www.volleyball-baden.de/api/v2/swagger.json`
- Generator: `@hey-api/openapi-ts` pinned at **0.99.0**
- Schema patches: `src/codegen/schema-patches.ts`
- Generated output: `src/generated/`

Commit regenerated files when upstream changes.

## Live verification

Requires `SAMS_API_KEY` in the environment. **Never** log, commit, or print the key.

```bash
bun run bugs    # exits 0; reports still_present / fixed / check_failed per bug
bun run smoke   # public + protected endpoint; fails on HTTP 403
```

Fixture UUIDs for live checks: `src/test-support/live-fixtures.ts` (also referenced in [BUGS.md](BUGS.md)).

Baseline endpoint manifest (`src/test-support/baseline-endpoints.ts`): SDK operations a typical club-site integration needs. CI appends a job summary (`scripts/write-ci-test-summary.ts`) listing each graph endpoint case after unit / live `bun test` runs (Bun JUnit XML via `--reporter=junit --reporter-junit-suites=flat`). Graph suites use `describeSamsApiGraphSuite` so the runner reports one case per SDK operation.

### Tests vs scripts

| Kind                                                                                | Examples                                                | Role                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`bun test`** (`bun run test`, `bun run test:api`, `bun run smoke`)                | unit, MSW contract, live graph, live smoke, live roster | Pass/fail gates — fail CI on regression                                                                                                                                     |
| **Scripts** (`bun run bugs`, `generate`, `swagger:drift`, `notify`, `notify:close`) | JSON reports, codegen, workflow glue                    | `bugs` always exits 0 (a fixed upstream bug is good news); weekly health only. `bun run bugs` writes Actions outputs to `$GITHUB_OUTPUT` — prefer that over parsing stdout. |

Upstream defect registry: `src/upstream/bugs.ts` (slug + numeric id). Live probe implementations: `src/upstream/bug-probes.ts`. Human-readable catalogue: [BUGS.md](BUGS.md). Prefer **slug** in code comments; numeric **#** remains in weekly reports for history.

### Secrets

| Context           | Secret         | Purpose                 |
| ----------------- | -------------- | ----------------------- |
| Cursor My Secrets | `SAMS_API_KEY` | Cloud Agent live checks |
| GitHub Actions    | `SAMS_API_KEY` | Weekly bug-check job    |

These are **separate** — configuring one does not configure the other.

## CI workflows

Job names use a `Category: detail` schema (e.g. `Test: unit`, `Release: version bump`).

| Workflow           | Trigger                | Jobs                                                                                                      | Purpose                                                                                                           |
| ------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `ci.yml`           | PR                     | `Test: unit`, `Test: live API`                                                                            | Unit: lint/fmt/check, `bun test`, build, `bun audit --production`; live: `bun test src/live` with `SAMS_API_KEY`  |
| `version-bump.yml` | PR opened/updated      | `Release: version bump`                                                                                   | Patch-bump `package.json` on PR branch when the PR touches `src/` (job always runs so branch protection can pass) |
| `publish.yml`      | Merge to `main`        | `Test: verify`, `Release: publish`                                                                        | Verify (unit + build + live API) → `npm publish` (OIDC) and git tag/release only if the version is new on npm     |
| `weekly.yml`       | Saturday cron / manual | `Health: swagger drift`, `Health: bug probes`, `Health: regenerate`, `Health: drift PR`, `Health: notify` | Swagger drift, live bugs, regenerate/verify, drift PR, actionable notifications                                   |

### Weekly health check

Jobs: `Health: swagger drift`, `Health: bug probes`, `Health: regenerate`, `Health: drift PR`, `Health: notify`.

1. **Swagger drift** — regenerate without key, semantically compare `src/generated/source.json`
2. **Bug check** — `bun run bugs` with `SAMS_API_KEY` (writes `$GITHUB_OUTPUT` / step summary)
3. **Regenerate & verify** — `bun run generate`, lint/fmt/check, `bun test`, build
4. **Drift PR** — pushes `sams-swagger-drift` from current `main` with **only** `src/generated/` changes (`bun install --frozen-lockfile` before commit)
5. **Notify** — upserts a **single** open issue labeled `sams-health` (updates the lowest-number open `[SAMS]` issue and closes duplicate trackers). When the run is fully green with no drift and no newly fixed bugs, `bun run notify:close` closes open trackers until the next actionable run.

**Required repo setting for step 4:** Settings → Actions → General → Workflow permissions → enable **Allow GitHub Actions to create and approve pull requests**. Without it, the branch is pushed but `gh pr create` fails with `GitHub Actions is not permitted to create or approve pull requests` (see issue #21).

## Dependabot

Configured in [`.github/dependabot.yml`](../.github/dependabot.yml) when present. Version updates are low-frequency; security updates are immediate.

Version-update PRs wait at least **14 days** after a release (`cooldown.default-days`; majors/minors use 60 / 30 days). Local installs use a shorter floor via [`bunfig.toml`](../bunfig.toml) (`minimumReleaseAge = 259200`, 3 days).

### Schedule

| Ecosystem        | Version updates             | Security updates    |
| ---------------- | --------------------------- | ------------------- |
| `bun`            | Monthly (1st, 06:00 UTC)    | Immediate (grouped) |
| `github-actions` | Quarterly (Jan/Apr/Jul/Oct) | Immediate (grouped) |

Expected volume: ≤3 bun version PRs/month, ≤1 actions version PR/quarter, plus grouped security PRs when advisories appear.

### Version-update groups (bun)

| Group                 | What it covers                                    |
| --------------------- | ------------------------------------------------- |
| `production`          | Shipped deps (`zod`) — patch/minor                |
| `dev-toolchain-patch` | TypeScript, `@types/node`, `@types/bun` — patches |
| `dev-toolchain-minor` | Same toolchain — minors                           |
| `dev-other`           | Remaining dev deps — patch/minor                  |

Ignored for version updates: `@hey-api/openapi-ts` (pinned at 0.99.0), `typescript` majors (TS 7 breaks codegen). Security updates for these still open PRs via `security-all`.

### Repo settings (one-time)

Under **Settings → Code security and analysis**, enable:

- Dependabot alerts
- Dependabot security updates
- Grouped security updates

Optional **auto-triage** (Settings → Dependabot): auto-dismiss low severity on development dependencies; keep high/critical and production alerts active.

### Merging Dependabot PRs

Before merge:

```bash
bun run test && bun lint && bun fmt --check && bun check && bun run build && bun audit --production
```

Close without merging when:

- A version PR tries to bump `@hey-api/openapi-ts` despite ignore (misconfiguration)
- A major toolchain bump needs deliberate testing (especially Bun / codegen)

Security PRs bypass the monthly/quarterly schedule and cooldown.

## Publishing

`main` is protected — changes land via reviewed PRs only.

1. **Version bump** — `version-bump.yml` always runs on PRs (required check), but only patch-bumps when the PR changes `src/` and the version is not already above `main`. Tooling, workflow, and docs PRs do not bump.
2. **CI on PR** — `ci.yml` gates merge via branch protection
3. **Publish on merge** — `publish.yml` runs chained verify job then publish (not parallel with `ci.yml`) only when `package.json` version differs from `npm view sams-rest-v2 version`; otherwise it skips `npm publish` and git tag/release. GitHub release notes use the merged PR's `## Summary` section when present, otherwise GitHub auto-generated notes

Publishing uses [npm trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC from GitHub Actions). **Do not** replace `npm publish` with `bun publish` — bun does not support OIDC trusted publishing yet.

**One-time npm setup:**

1. Create `sams-rest-v2` on npmjs.com (or first manual publish)
2. Package → **Trusted Publisher** → GitHub Actions:
   - User/org: `terijaki`
   - Repository: `sams-rest-v2`
   - Workflow: `publish.yml`
3. Workflow needs `id-token: write` (already set)

## Project layout

```
src/
  create-sams-client.ts   # Configured client factory
  constants.ts            # Base URL + swagger URL
  codegen/                # Schema patches for hey-api
  generated/              # Generated SDK, types, Zod (do not hand-edit)
  upstream/               # Bug registry + live probes
  live/                   # Live API bun:test suites (graph + smoke)
  msw/                    # MSW handlers + Bun-compatible defineNetwork server
  test-support/           # Graph walker + live fixture UUIDs
scripts/
  generate-client.ts      # Codegen entrypoint
  build.ts                # Dual-format library build
  check-sams-bugs.ts      # Thin CLI for bun run bugs
  sams-bug-check.ts       # GitHub output helpers for bug probes
  health-notify/          # Weekly GitHub issue upsert + close (bun run notify)
  check-sams-swagger-drift.ts
docs/
  BUGS.md                 # Verified upstream API defects
  MAINTAINERS.md          # This file
.github/
  dependabot.yml          # Dependency update schedule
```

## Related docs

- [BUGS.md](BUGS.md) — upstream API defects
- [AGENTS.md](../AGENTS.md) — AI agent context for this repository
