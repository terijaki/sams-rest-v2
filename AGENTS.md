# Agent guide — `sams-rest-v2`

Context for AI agents working in this repository.

## What this repo is

A **generated npm package** (`sams-rest-v2`) providing a TypeScript fetch SDK, types, and Zod schemas for the SAMS REST API v2 (`https://www.volleyball-baden.de/api/v2`).

- **Consumers** install from npm and use `createSamsClient` — see [README.md](README.md)
- **Maintainers** regenerate, test, and publish — see [docs/MAINTAINERS.md](docs/MAINTAINERS.md)

## Toolchain rules

Use **Bun 1.5** (`packageManager: bun@1.5.0`) as the package manager and native lint/format/typecheck entry point. Unit tests stay on plain **Vitest** for Phase 1 (do not migrate to `bun test` yet).

| Do                                                  | Don't                                                |
| --------------------------------------------------- | ---------------------------------------------------- |
| `bun lint`, `bun fmt --check`, `bun check`          | Calling the removed vite-plus toolchain              |
| `bun run test`, `bun run build`, `bun run generate` | Direct `bun test` for this package's suite (Phase 2) |
| `bun install --frozen-lockfile`                     | Lowering or bypassing `minimumReleaseAge`            |
| `npm publish` in `publish.yml` only                 | `bun publish` (no OIDC/provenance support)           |

`package.json` scripts for `lint` / `fmt` / `check` call the Bun builtins with `--no-script` so `bun lint`, `bun fmt`, and `bun check` stay usable as both scripts and native commands.

TypeScript scripts in `scripts/` are executed by **bun** via `package.json` scripts.

## Secrets — critical

`SAMS_API_KEY` is a **runtime secret** for live API calls.

- **Never** log, commit, print, or echo the key
- **Never** pass it to `bun run generate` / swagger fetch (public spec)
- Cloud Agent secrets are snapshotted at run start — a new agent run is needed after secret changes
- Cursor My Secrets ≠ GitHub Actions secrets (both may need separate configuration)

### Verify injection (without printing the key)

```bash
node -e "const k=process.env.SAMS_API_KEY; if(!k) process.exit(1); console.log('len='+k.length+' prefix='+k.slice(0,3)); if(k.length===49||k.slice(0,3)==='htt') process.exit(2)"
```

Valid key: length **36**, prefix **`3fe`**. Length 49 or prefix `htt` means stale/wrong injection — stop.

## Key files

| Path                                | Role                                                       |
| ----------------------------------- | ---------------------------------------------------------- |
| `src/create-sams-client.ts`         | Client factory; always sets `Accept: */*` + `X-API-Key`    |
| `src/codegen/schema-patches.ts`     | OpenAPI schema fixes before codegen                        |
| `src/generated/`                    | Generated SDK — regenerate, don't hand-edit                |
| `scripts/generate-client.ts`        | Codegen (no API key)                                       |
| `scripts/build.ts`                  | Dual ESM/CJS `bun build --library` / `--dts` library build |
| `src/upstream/bugs.ts`              | Upstream defect registry (slug + id)                       |
| `src/upstream/bug-probes.ts`        | Live upstream bug probes                                   |
| `src/test-support/live-fixtures.ts` | Stable UUIDs for live probes/smoke                         |
| `bunfig.toml`                       | Install floor + `bun lint` / `bun fmt` ignore patterns     |
| `scripts/check-sams-bugs.ts`        | CLI wrapper for `bun run bugs`                             |
| `docs/BUGS.md`                      | Documented upstream API defects                            |
| `.cursor/environment.json`          | Cloud Agent bootstrap (Bun 1.5.0, then `bun install`)      |
| `vitest.config.ts`                  | Vitest config (unit + live suites)                         |

## Verification checklist

When asked to verify the package or an issue:

```bash
bun install --frozen-lockfile
bun lint && bun fmt --check && bun check
bun run test && bun run build
bun audit --production
bun run generate # public swagger only
bun run bugs # needs SAMS_API_KEY
bun run smoke # needs SAMS_API_KEY; fails on HTTP 403
```

Smoke test must hit a **protected** endpoint (e.g. `getTeamByUuid`), not only public `/seasons`.

### Dependabot PRs

Before merging any Dependabot PR, run the verification checklist above. Do not auto-merge semver-major updates without review. Security PRs are immediate; version PRs follow monthly (bun) or quarterly (actions) schedules.

## API behaviour agents should know

- `/seasons` is public; most other endpoints need `X-API-Key`
- `Accept: application/json` → HTTP 406; client uses `Accept: */*`
- Responses are `application/hal+json`
- Upstream bugs documented in [docs/BUGS.md](docs/BUGS.md)

## Common tasks

### Regenerate after swagger change

```bash
bun run generate
bun lint && bun fmt --check && bun check && bun run test && bun run build
# commit src/generated/ if changed
```

### Add a schema patch

Edit `src/codegen/schema-patches.ts`, regenerate, add/adjust tests in `src/codegen/schema-patches.test.ts`.

### Update smoke/bug fixtures

Known UUIDs: `src/test-support/live-fixtures.ts`. Bug slugs: `src/upstream/bugs.ts`.

## Out of scope

Do not add application logic (club lists, DynamoDB, logos, match cache, `project.config`). This repo is the SDK package only.

## PR expectations

- `main` is protected; work on feature branches
- Version bump is automated on PRs
- Publish happens on merge via OIDC — no manual `NPM_TOKEN`
- Keep README consumer-focused; put maintainer details in `docs/MAINTAINERS.md`

## PR merge gate

Order:

1. **Implement**, CI green.
2. Comment `bugbot run` **once** when the PR is truly ready (Bugbot runs only when mentioned; never on an already-reviewed commit; rerun only after a substantial fix).
3. Collect all Bugbot and CI findings and **fix them in one batch**.
4. **Independent review** of the final commit by a fresh, separate agent on the Auto model that did not write the code. It posts a short report in the PR, with no personal names and no mention of who reviewed or wrote it, covering: what the PR does (including what the diff doesn't spell out); the safety fact (the one fact it is safe because of, marked proven by a test or script, or unproven); blast radius; damage if wrong and who would notice; complexity (small/medium/large, should it have been split); door type (two-way = revert/redeploy undoes it; one-way = data migration or deletion, schema change, breaking API change, messages to users, production permissions); testing needed; whether all Bugbot findings were handled; verdict (approve or changes needed) plus risk tier. Changes needed → fix in one batch and rerun the review on the new final commit.
5. **Merge or hand over** by tier.

Risk tiers:

- **Low** — two-way door with small blast radius: the Engineering agent may merge once CI is green, the review approves, and needed testing is done.
- **High** — one-way door, large blast radius, or high complexity: hand to the owner, who merges.
- **Critical path** — any change to auth and sign-in, payments and billing, permissions and roles, personal data, or secrets: an agent never merges it; the owner always merges; such PRs get the `critical-path` label. If Engineering and reviewer disagree on the tier, the higher one wins.

Critical-path paths in this repo (keep identical in `.cursor/rules/pr-merge-gate.mdc` and `.github/workflows/critical-path-label.yml`):

- `src/create-sams-client.ts` — attaches `X-API-Key` on every request
- `src/generated/core/auth.gen.ts` — generated auth token helper
- `scripts/generate-client.ts` — strips `SAMS_API_KEY` from codegen (secret hygiene)
- `scripts/check-sams-bugs.ts` — requires and uses `SAMS_API_KEY` for live probes
- `src/upstream/bug-probes.ts` — attaches `X-API-Key` on live upstream probes
- `src/live/**` — live tests that read `SAMS_API_KEY` and pass it into the client
- `.github/workflows/ci.yml` — injects repository secret `SAMS_API_KEY`
- `.github/workflows/publish.yml` — `SAMS_API_KEY` plus OIDC npm publish (`id-token: write`)
- `.github/workflows/weekly.yml` — `SAMS_API_KEY` for scheduled bug probes
