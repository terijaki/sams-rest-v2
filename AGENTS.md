# Agent guide — `sams-rest-v2`

Context for AI agents working in this repository.

## What this repo is

A **generated npm package** (`sams-rest-v2`) providing a TypeScript fetch SDK, types, and Zod schemas for the SAMS REST API v2 (`https://www.volleyball-baden.de/api/v2`).

- **Consumers** install from npm and use `createSamsClient` — see [README.md](README.md)
- **Maintainers** regenerate, test, and publish — see [docs/MAINTAINERS.md](docs/MAINTAINERS.md)

## Toolchain rules

Use **Vite+ (`vp`)** as the dev entry point. It resolves the configured package manager (bun).

| Do                                                 | Don't                                                      |
| -------------------------------------------------- | ---------------------------------------------------------- |
| `vp check`, `vp check --fix`, `vp test`, `vp pack` | Wrapper scripts like `"check": "vp check"` in package.json |
| `vp run generate`, `vp run bugs`, `vp run smoke`   | Direct `bun ./scripts/...` in docs/CI (use `vp run`)       |
| `vp install --frozen-lockfile`                     | `bun install` / `npm ci` in docs                           |
| `npm publish` in `publish.yml` only                | `bun publish` (no OIDC/provenance support)                 |

Do not add `package.json` scripts that mirror Vite+ built-ins — agents and CI call built-ins directly; wrapper scripts add noise and can trigger collision warnings (`vpr check` vs `vp check`).

TypeScript scripts in `scripts/` are executed by **bun** via `package.json` scripts, not by a separate `tsx` dependency.

## Secrets — critical

`SAMS_API_KEY` is a **runtime secret** for live API calls.

- **Never** log, commit, print, or echo the key
- **Never** pass it to `vp run generate` / swagger fetch (public spec)
- Cloud Agent secrets are snapshotted at run start — a new agent run is needed after secret changes
- Cursor My Secrets ≠ GitHub Actions secrets (both may need separate configuration)

### Verify injection (without printing the key)

```bash
node -e "const k=process.env.SAMS_API_KEY; if(!k) process.exit(1); console.log('len='+k.length+' prefix='+k.slice(0,3)); if(k.length===49||k.slice(0,3)==='htt') process.exit(2)"
```

Valid key: length **36**, prefix **`3fe`**. Length 49 or prefix `htt` means stale/wrong injection — stop.

## Key files

| Path                                | Role                                                    |
| ----------------------------------- | ------------------------------------------------------- |
| `src/create-sams-client.ts`         | Client factory; always sets `Accept: */*` + `X-API-Key` |
| `src/codegen/schema-patches.ts`     | OpenAPI schema fixes before codegen                     |
| `src/generated/`                    | Generated SDK — regenerate, don't hand-edit             |
| `scripts/generate-client.ts`        | Codegen (no API key)                                    |
| `src/upstream/bugs.ts`              | Upstream defect registry (slug + id)                    |
| `src/upstream/bug-probes.ts`        | Live upstream bug probes                                |
| `src/test-support/live-fixtures.ts` | Stable UUIDs for live probes/smoke                      |
| `bunfig.toml`                       | Bun/Vite+ install policy (`minimumReleaseAge`)          |
| `scripts/check-sams-bugs.ts`        | CLI wrapper for `vp run bugs`                           |
| `docs/BUGS.md`                      | Documented upstream API defects                         |
| `.cursor/environment.json`          | Cloud Agent bootstrap (`vp` on PATH, then `vp install`) |
| `.github/dependabot.yml`            | Dependency update schedule and grouping                 |
| `vite.config.ts`                    | Vite+ config (test, check, pack)                        |

## Verification checklist

When asked to verify the package or an issue:

```bash
vp install --frozen-lockfile
vp test && vp check && vp pack
vp pm audit -- --prod                 # shipped deps only; full audit may fail on dev tooling
vp run generate                       # public swagger only
vp run bugs                           # needs SAMS_API_KEY
vp run smoke                          # needs SAMS_API_KEY; fails on HTTP 403
```

Smoke test must hit a **protected** endpoint (e.g. `getTeamByUuid`), not only public `/seasons`.

### Dependabot PRs

Dependabot opens grouped PRs per [`.github/dependabot.yml`](.github/dependabot.yml). Before merging any Dependabot PR, run the verification checklist above. Do not auto-merge semver-major updates without review. Security PRs are immediate; version PRs follow monthly (bun) or quarterly (actions) schedules.

## API behaviour agents should know

- `/seasons` is public; most other endpoints need `X-API-Key`
- `Accept: application/json` → HTTP 406; client uses `Accept: */*`
- Responses are `application/hal+json`
- Upstream bugs documented in [docs/BUGS.md](docs/BUGS.md)

## Common tasks

### Regenerate after swagger change

```bash
vp run generate
vp check && vp test && vp pack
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
