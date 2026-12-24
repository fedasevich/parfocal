# Parfocal

Parfocal (`parfocal.eu`) is a multi-tenant cloud platform for evaluating AI results on whole slides and preparing training data. Researchers upload slides into projects and plain folders, doctors and pathologists review the AI results and experts annotate, and a research team signs off the evaluation. It is a research tool with no fields for patient data.

The project memory lives in [docs/](docs/README.md). The plan is [docs/BACKLOG.md](docs/BACKLOG.md). Agents and contributors follow [AGENTS.md](AGENTS.md), which [CLAUDE.md](CLAUDE.md) imports.

## Layout

| Path | Language | Contents |
|---|---|---|
| `apps/web` | TypeScript | The pathologist web app (React SPA) |
| `apps/edge` | TypeScript | Cloudflare Worker router, tile gateway and Durable Objects |
| `apps/api` | Python | FastAPI backend, deployed on Modal |
| `workers/ingest` | Python | Slide validation, indexing and thumbnails |
| `workers/ml` | Python | GPU inference and training jobs |
| [`packages/viewer-engine`](packages/viewer-engine/README.md) | TypeScript | Framework-free viewer engine |
| `packages/ui` | TypeScript | Shared React components |
| `packages/api-client` | TypeScript | Client generated from the API's OpenAPI schema |
| `packages/tokens` | TypeScript | Design tokens |
| `packages/test-fixtures` | TypeScript | Slide fixtures and fetch scripts |
| `packages/golden-images` | TypeScript | Golden-image rendering checks with per-format tolerances and empty-frame guards |
| `packages/latency-proxy` | TypeScript | HTTP proxy with a configurable RTT, download and upload bandwidth for perf tests |
| `packages/upload-spike` | TypeScript | STACK-039 spike that uploads a large file with Uppy to MinIO over a throttled link that is cut mid-upload |
| `packages/typescript-config` | TypeScript | Shared tsconfig presets for browser, web worker, Node and Cloudflare code |
| `packages/py-common` | Python | Shared settings, logging, tenancy context and audit helpers |
| `infra/tofu` | OpenTofu | Cloudflare and Zitadel resources ([runbook](docs/knowledge/infra.md)) |
| `scripts` | Python | Repository checks such as the ADR check |
| `docs` | Markdown | Project memory |

## Getting started

Needs Node 26, pnpm 12, uv, OpenTofu (`brew install opentofu`), betterleaks 1.9.0 (its GitHub release unpacked into `~/.local/share/parfocal-tools/betterleaks-1.9.0`, because Homebrew ships version 2) and Docker. Python 3.14 is fetched by uv. `pnpm install` also installs the lefthook git hooks, which check staged files with Biome, Oxlint, Ruff and betterleaks.

`make dev` (or `pnpm dev`) takes a fresh checkout to a running app. It installs the packages, writes a `.env` with new keys, starts Postgres, PgBouncer, MinIO and a local Zitadel in Docker, migrates, seeds the ČVUT showcase workspaces and runs the API and the web app. Open `http://localhost:5173` and sign in as `e2e-pathologist@parfocal.test` with the password in `.zitadel/test-password`. A clean run took 62 s with warm caches ([result](docs/results/2026-11-15-make-dev-cold-start.md)). Running it again reuses everything. `PARFOCAL_DEV_IDENTITY=cloud make dev` uses the Zitadel Cloud settings in `.env` instead, and the `PARFOCAL_*_PORT` and `PARFOCAL_DEV_PROJECT` variables move a second stack off the default ports ([knowledge/local-dev.md](docs/knowledge/local-dev.md)). `pnpm --filter @parfocal/e2e dev:check` signs in and checks the home screen.

Under `make dev` the Vite server also runs the edge Worker and its Durable Objects through the Cloudflare Vite plugin, which answers `/tiles/` and `/rt/` and reads slides from the `parfocal-dev-eu` R2 bucket in the EU jurisdiction through a remote binding. That needs a Wrangler login (`pnpm --filter @parfocal/edge exec wrangler login`). Without one, or with `PARFOCAL_EDGE_DEV=off`, Vite serves the synthetic fixture tiles instead. The seed makes the signed-in owner a project owner of each workspace's format gallery and gives them the annotate task Format gallery tour, which opens on the CAMELYON16 slide `test_065` stored once in the bucket under `samples/camelyon16/test_065/`. `pnpm --filter @parfocal/e2e dev:check` signs in, opens that slide in the live viewer at `/projects/<gallery>/slides/<test_065>/live?task=<tour>`, waits until it is drawn from tiles read through the Worker and prints the URL to open by hand. The task viewer that My work links to reads its review objects from the real API since OPS-021 (review area on the real API). TEST-037 (seeded fixture slides open in the deployed viewer) gives the other gallery slides their own folders under `fixture-slides/`.

```
pnpm install
uv sync --all-packages
pnpm test
pnpm typecheck
pnpm check
```

`pnpm -s verify` runs lint, format, types and unit tests in one quiet pass. `pnpm --filter @parfocal/web shot APP_URL out.png --against URL_OR_PNG` takes a small screenshot and reports how much it differs from another page or image ([knowledge/agent-workflow.md](docs/knowledge/agent-workflow.md)).

`pnpm board` opens the live task board over the backlog, and `python3 scripts/board.py ready` lists the tasks free to start ([docs/board](docs/board/README.md)).

`pnpm db:up` starts Postgres with PostGIS and a PgBouncer in Docker, `pnpm db:migrate` applies the migrations and `pnpm test:db` runs the database tests ([knowledge/database.md](docs/knowledge/database.md)).

`pnpm fixtures` fetches the small slide fixtures into `~/.cache/parfocal/fixtures` and checks their SHA-256. Name other groups to fetch more, and set `PARFOCAL_FIXTURES_LOCAL` in `.env` to link slides already on disk instead of downloading them ([packages/test-fixtures](packages/test-fixtures/README.md)).

`pnpm test:browser` runs the suites that need Chrome: the golden-image tests on SwiftShader ([packages/golden-images](packages/golden-images/README.md)), the perf suites at 0, 50, 100 and 200 ms RTT through the latency proxy ([packages/latency-proxy](packages/latency-proxy/README.md)) and the viewer memory, teardown and input tests in `packages/viewer-engine/browser`, which need the `small` fixture group (`pnpm fixtures`). `pnpm golden:update` rewrites the golden images after an intended rendering change.

Commit messages follow Conventional Commits with the backlog ID as the scope, and a lefthook `commit-msg` hook checks them with commitlint. `pnpm release` cuts a release from a clean `main`: it picks the next version from the commits, rewrites `CHANGELOG.md` with git-cliff, commits and tags. `git push --follow-tags origin main` then publishes the GitHub release ([ADR 0014](docs/adr/0014-conventional-commits-and-releases.md)).

`pnpm check` runs Biome, type-aware Oxlint, Ruff lint and the Ruff format check. `pnpm secrets` scans the git history for secrets. `pnpm typecheck` runs TypeScript and basedpyright in every package, strict for `apps/api` and `packages/py-common` and standard for `workers/*`. `pnpm test` runs Node's test runner and pytest. `uv run pytest` also runs every Python test from the root. The tools are chosen in [ADR 0006](docs/adr/0006-monorepo-tooling.md), [ADR 0007](docs/adr/0007-python-tooling.md) and [ADR 0008](docs/adr/0008-typescript-internal-packages.md). Turborepo runs the TypeScript and Python tasks in one graph. Each Python package has a small `package.json` whose scripts call uv.
