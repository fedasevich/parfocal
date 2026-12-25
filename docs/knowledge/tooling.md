# Repository tooling

Lessons about pnpm, Turborepo, Biome, TypeScript and uv in this monorepo. The choices are in [ADR 0006](../adr/0006-monorepo-tooling.md) and [ADR 0007](../adr/0007-python-tooling.md).

## Turborepo edits AGENTS.md unless told not to

Turborepo 2.11 detects AI agents and writes a managed "turborepo-agent-rules" block into `AGENTS.md` before repository commands. That file is the shared agent guide and only the owner changes it. `turbo.json` sets `"agentGuidance": false`, which stops new blocks, and the block that was already added was deleted by hand. Do not remove that setting. Source: FOUND-001 log entry.

## Ignored caches keep Turborepo hits stable

Turborepo hashes every file in a package that git does not ignore. `__pycache__/`, `.pytest_cache/`, `.venv/` and `.turbo/` must stay in `.gitignore`, or Python tasks miss the cache on every run. Source: [tooling spike](../results/2026-10-06-tooling-spike.md).

## TypeScript unit tests run on Node directly

TypeScript packages test with `node --test "test/**/*.test.ts"`, kept by [ADR 0146](../adr/0146-frontend-testing-stack.md) (frontend testing stack). Component tests are Storybook stories driven by Playwright, not a simulated DOM. Node 26 strips types itself, so `tsconfig.base.json` sets `erasableSyntaxOnly` and `allowImportingTsExtensions`, and imports name the `.ts` file. Enums, namespaces and parameter properties are not allowed under this setting.

## Unit test coverage gate

Every package `test` script writes `coverage.lcov` in its folder (TEST-001, unit test setup). TypeScript uses Node's built-in `--experimental-test-coverage` limited to `src/**`, which counts only the files a test loads. Python uses `pytest-cov` with `--cov=<module>`, which also counts modules no test imports. Each `package.json` holds its minimum as `"coverage": { "lines": N }`, and `node scripts/coverage-gate.ts` in the `test` job of the `ci` workflow fails when a package is under it and writes the table to the job summary. Set a minimum a few points under the measured number. Locally, tests that need missing fixtures skip, so local numbers can be lower than CI's. Running one test file with `node --test test/x.test.ts` collects no coverage.

## Biome config migrations

Biome 2.5 deprecated `"recommended": true` under `linter.rules` in favour of `"preset": "recommended"`. Run `pnpm biome migrate --write` after upgrading Biome and check that `pnpm check` prints no info diagnostics.

## astral-sh/setup-uv has no major version tag

`actions/checkout@v7` and similar resolve, but `astral-sh/setup-uv@v10` fails with "unable to find version". Astral only publishes full tags, so pin `astral-sh/setup-uv@v10.2.0` and bump it on purpose. Source: FOUND-001 CI run 37534541225.

## Project references do not work with noEmit packages

TypeScript 7 rejects a reference to a project that disables emit (`TS6310`). This repository shares source between packages instead, as decided in [ADR 0008](../adr/0008-typescript-internal-packages.md) and as the Turborepo TypeScript guide recommends.

## Cache keys only cover files inside a package

Turborepo hashes a package's own files. A tsconfig preset in a root folder changes no cache key, so a stricter preset would replay old passes. That is why the presets live in the `@parfocal/typescript-config` package that every TypeScript package depends on. For the same reason, `typecheck` and `test` depend on the `topo` transit task, which brings in the hashes of imported workspace packages, and root files that affect every package are listed in `globalDependencies`. Check new root-level config files against this before relying on the cache.

## Turborepo ships its own docs

`node_modules/turbo/docs` holds the guides for the installed version, including `guides/tools/typescript.mdx` and `guides/tools/python.mdx`. Read them before changing `turbo.json`, because they match the installed version and can differ from older articles.

## basedpyright strictness is set per package

Each Python package has its own `[tool.basedpyright]` block, strict for `apps/api` and `packages/py-common` and standard for `workers/*` ([ADR 0007](../adr/0007-python-tooling.md)). basedpyright reads the config of the folder it runs in, so the per-package `typecheck` script runs inside the package. Running `uv run basedpyright` at the root only checks `scripts/` under the root config. Tested by adding an untyped function: 5 errors in `apps/api`, none in `workers/ml`.

## The ADR check tests stay on unittest

`scripts/test_check_adrs.py` uses `unittest` so the `docs` job of the `ci` workflow can run it with plain Python and no installs, and so does every other `scripts/test_*.py`. A script test that imports pytest fails that job. Ruff's `PT009` and `PT027` are ignored for `scripts/test_*.py` only. pytest also collects these tests from the root through `pythonpath = ["scripts"]`.

## Oxlint needs the solution-style tsconfig

Oxlint's type-aware engine, like editors, picks the `tsconfig.json` nearest to a file. While that file covered only `src`, test files got no Node types and every `assert` call was reported as unsafe. Each package's `tsconfig.json` now has `"files": []` and references its `src`, test and worker configs ([ADR 0009](../adr/0009-quality-gates.md)). New packages must follow the same layout.

## node:test calls are floating promises

`test()`, `it()` and `describe()` from `node:test` return promises that are never awaited. `.oxlintrc.json` allows them through `allowForKnownSafeCalls` instead of disabling `no-floating-promises`. A planted unawaited call elsewhere is still reported.

## pnpm warns about blocked build scripts

pnpm 12 does not run dependency install scripts unless they are allowed, and prints "to run scripts" after installs. lefthook does not need its install script because the root `prepare` script runs `lefthook install`.

## pnpm 12 fails CI on unapproved build scripts

Locally pnpm only warns about ignored dependency build scripts, but in CI it stops with `ERR_PNPM_IGNORED_BUILDS`. Every dependency with an install script needs an explicit decision in `allowBuilds` in `pnpm-workspace.yaml`, made with `pnpm approve-builds <pkg>` or `pnpm approve-builds '!<pkg>'`. lefthook is denied because the root `prepare` script installs the hooks. esbuild, which Orval pulls in, is denied because its script only checks the binary that its platform package already ships. Check new dev tools with `CI=true pnpm install --frozen-lockfile` in a fresh clone before pushing. Source: FOUND-006 CI run 37536244555 and FOUND-008 CI run 37747805617.

## pnpm 12 holds back brand-new releases

pnpm 12 applies a minimum release age before it installs a version, as a supply-chain safeguard. Pinning a version published the same day adds an entry to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, as happened with `@cloudflare/workers-types@5.20261006.1`. Review these entries and remove them once the version is old enough.

## CI jobs and the main ruleset

The `ci` workflow has `lint`, `typecheck` and `test` jobs that share `.github/actions/setup-workspace`, and a `ci-ok` job that fails when any of them fails, is cancelled or is skipped. The repository ruleset "main requires ci-ok" (id 24612221) requires only `ci-ok`, so new jobs are added under `ci-ok`'s `needs` and the ruleset never has to change. Repository admins can bypass the ruleset, which is how direct pushes to `main` keep working. Actions also require approval before workflows run for any outside contributor. Proven on 2026-10-06 by pull request #2, which broke one unit test: `test` and `ci-ok` failed and GitHub reported the merge as blocked.

## A CI run started by hand on a branch tests nothing

`gh workflow run ci --ref BRANCH` skips every test job, because the changed-files filter has nothing to compare, and still ends with success. With `-f update_goldens=true` the browser jobs run and the golden images come back as an artifact, so that form proves golden images on Linux before a merge. Always read the job list and not only the conclusion. Source: PILOT-130 (maps and swipe line), 2026-12-25.

## Security scans

`dependency-scan` in `ci.yml` runs osv-scanner on both lockfiles and gates `ci-ok`, and the `security` workflow runs it weekly plus a ZAP baseline on `vite preview` ([ADR 0280](../adr/0280-security-scans-in-ci-run-on-osv-scanner-and-zap.md), osv-scanner and ZAP in CI). The same job runs Trivy on `infra/tofu`, and `node scripts/osv-scan.ts report FILE` writes the vulnerability report that the weekly run uploads ([ADR 0281](../adr/0281-vulnerability-slas-and-iac-scan.md), SLAs, IaC scan and weekly report). Locally, put the osv-scanner and trivy binaries on the PATH and run `node scripts/osv-scan.ts scan`, `iac` or `report`. To accept an advisory, add an `[[IgnoredVulns]]` entry to `osv-scanner.toml` whose `reason` starts with its severity, such as `[high]`, and whose `effectiveUntil` is within the SLA: critical 7 days, high 30, medium and low 90. osv-scanner rejects any extra key in that file. Prefer a pnpm override in `pnpm-workspace.yaml` or `uv lock --upgrade-package` when a fixed version exists. ZAP's container cannot reach `localhost` on macOS, so a local run targets `host.docker.internal` and needs `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=host.docker.internal` on `vite preview`, or every page answers 403 and the scan passes on four URLs.

`modal-images` in `ci.yml` installs each Modal image's hashed lock in a container on its Modal base, or the API image's Python base standing in for `debian_slim`, and imports its entry modules, and `web-build` builds the web app and dry-runs the edge Worker bundle, both under `ci-ok` and without any token ([ADR 0364](../adr/0364-ci-builds-the-modal-and-web-images-without-credentials.md), CI builds the Modal and web images without credentials). Locally, `uv run python -m parfocal_deploy.image_check app` runs the app check on the Mac, and the `ml` check works only on linux/amd64 because `onnxruntime-gpu` has no macOS wheel.

## Commit messages and releases

lefthook's `commit-msg` hook runs commitlint, so a message without a Conventional Commits type fails before the commit exists. `commitlint.config.js` turns off the case and line-length rules so backlog IDs stay upper case and subjects stay in sentence case ([ADR 0014](../adr/0014-conventional-commits-and-releases.md)). After cloning, `pnpm install` installs the hook through the `prepare` script. A checkout made before FOUND-017 needs `pnpm lefthook install` once to add `commit-msg`. git-cliff reads `cliff.toml` and only counts tags shaped like `vX.Y.Z`. Check `pnpm exec git-cliff --bumped-version` before a release, because it reports the latest tag unchanged when no commit since then is conventional.

## Generators built on the TypeScript compiler API break on TypeScript 7

TypeScript 7 is the native Go compiler and its package does not expose the JavaScript compiler API. Tools that build code through it, such as Hey API openapi-ts 0.99, crash with `Cannot read properties of undefined (reading 'AnyKeyword')` when TypeScript 7 is installed. Check a new code generator against `typescript@7` before adopting it. Source: [codegen spike](../results/2026-10-08-api-client-codegen-spike.md).

## Starlette's test client wants httpx2

FastAPI 0.142's `TestClient` warns that using `httpx` is deprecated and asks for `httpx2`, the pydantic team's successor. The root dev group installs `httpx2`. Source: FOUND-010 log entry.

## pydantic's PostgresDsn is a multi-host URL

`PostgresDsn` parses into `MultiHostUrl`, which has `hosts()` instead of `host`. Read the host as `settings.database_url.hosts()[0]["host"]`.

## An ADR status line holds only the status

`scripts/check_adrs.py` accepts exactly `Proposed`, `Accepted`, `Rejected` or `Superseded by NNNN`. A note such as "Accepted, its Pages part amended by ADR 0050" turned the docs workflow red on `main`. Put partial changes on their own line, such as `- Amended by: [ADR 0050](0050-deploy-pipeline-and-previews.md), which replaces its Pages part`. See the FOUND-020 (task board) entry of 2026-10-15 in the [log](../log.md).

## Biome lints HTML files too

`biome check .` reads `.html` files, inline scripts and styles included, so a page such as `scripts/board.html` needs `type` on every button and no control characters in regular expressions.

## Calling a settings class without arguments fails basedpyright

pydantic-settings fills required fields from the environment, but basedpyright reports the missing constructor arguments. `load_settings(SettingsClass)` in `parfocal_common.settings` makes that call in one typed place, so no ignore comments are needed.

## Run the repository typecheck, not one package's

`pnpm turbo run typecheck` runs basedpyright in every Python package (`apps/api`, `packages/py-common`, `workers/ingest`, `workers/ml`) and `tsc` in the TypeScript ones, as the CI `typecheck` job does. Running basedpyright only in the package you edited misses a test added to another package. A `Mapping[object, str]` parameter, for example, rejects a `dict[str, str]` argument because mapping keys are invariant, and only the `py-common` check saw it. Use a type parameter (`def f[K](values: Mapping[K, str])`) instead.

## `pnpm check` also checks files you have not staged

Biome and ruff in `pnpm check` read the working tree, so an untracked file of the next task can fail the check of the one being committed, as an unformatted JSON fixture did. Biome formats JSON too: run `pnpm exec biome format --write <file>` on new JSON fixtures, while `.geojson` files are not checked. Before trusting a red check, look at which file it names.

## Chrome on a Mac can render WebGL on SwiftShader

The golden suite launches Chrome with `--use-angle=swiftshader --enable-unsafe-swiftshader`, and on an Apple M4 WebGL2 then reports `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device ...))` instead of Metal. Goldens can therefore be written on the owner's Mac with the same backend hosted Linux uses. Without the flags, Metal differs from SwiftShader by up to 1 level on linear-filtered views. `assertSwiftShader(page)` in `@parfocal/golden-images` fails a run on any other backend. Source: [golden-image result](../results/2026-10-23-golden-image-tolerances.md).

## Playwright test passes config launch options to every launch

Inside a Playwright test, `chromium.launch()` picks up `use.launchOptions` from the config, so a second browser meant to use the hardware GPU still came up on SwiftShader. Pass `args: []` explicitly to get a plain browser. Source: TEST-005 measurement spec.

## Browser suites skip the Turborepo cache

`test:browser` sets `"cache": false` in `turbo.json`. The cache key does not include the installed Chrome version, so a cached pass would hide a Chrome update that changes the goldens or the timings. The root script also runs it with `--concurrency=1` so the latency measurements do not share the CPU with the golden suite.

## Timer pacing drifts unless it keeps a schedule

The latency proxy paces bandwidth in 16 KiB slices with `setTimeout`. Starting each slice from "now" let Node's timer lateness add up, and 1 MB at 20 MB/s took 70 ms instead of 50. The link now keeps its own schedule while any response is streaming and starts afresh when none is or after 5 ms of idle time, which measured 52.1 ms.

## Timing tests check the fastest sample

Under `pnpm test`, Turborepo runs the Python suites next to the Node ones, and the latency tests saw a median 64 ms added at a 50 ms RTT. Load only adds time, so the tests assert on the fastest of several samples: it must be at least the RTT and within `max(10 ms, 10%)` above it. Use the same rule for any CPU-side timing test that shares a runner. Source: [latency proxy result](../results/2026-10-23-latency-proxy.md).

## Performance budgets live in one root file

Every performance budget is a row of `perf-budgets.json` with its baseline, limit, the test that checks it, an ADR and a result file. Tests call `checkBudget(id, measured)` from `scripts/perf-budgets.ts` instead of keeping their own limit, and `scripts/perf-budgets.test.ts` refuses a byte or count limit more than 20 percent over its baseline. Both files are in `globalDependencies`, so editing a limit reruns every package's tests. The browser budgets run in `packages/viewer-engine/browser/budgets.spec.ts` at every RTT of the latency proxy matrix. Source: [ADR 0154](../adr/0154-performance-budget-file-and-regression-rule.md) (one budget file, 20 percent rule) and the [baselines](../results/2026-11-02-performance-budgets.md).

`pnpm analyze:web` builds `apps/web` in the `analyze` mode and writes `apps/web/bundle-report/treemap.html` (rollup-plugin-visualizer) and `summary.json` (every chunk with its modules and gzip size, plus the largest modules and packages of the first-page chunks). The normal build is unchanged. The CI `bundle-report` job runs it on pull requests, uploads both files as the `bundle-report` artifact and prints the ten largest first-page modules in the job summary.

## Repeat the first-page audit at each milestone

Run `pnpm --filter @parfocal/web analyze`. Sum the gzip size of every file `apps/web/bundle-report/dist/index.html` names in a `src` or `href`, which is what `route-chunks.test.ts` counts. Do not use `firstPage.gzipBytes` of `summary.json` for the budget, it counts differently. Read `largestPackages` and the `modules` of the biggest first-page chunks in `summary.json` for what to move behind `React.lazy` or mark free of side effects. Never put an awaited `import()` at the top level of `main.tsx` unless a compile-time constant gates it, because Vite then preloads the route chunks. Record both sizes in a result file and set the limit of `web.first-page-gzip-bytes` to the new size plus 10 KB. The latest audit is [the first page bundle audit](../results/2026-11-17-first-page-bundle-audit.md).

## Parallel sessions share one working tree

Several agent sessions often edit the same checkout at once. Staging a file by name stages every edit in it, including another session's unfinished work. On 2026-10-31 a commit for OPS-009 (cost controls) carried another session's backlog tasks and ADR index row to `origin` without that session's ADR file, and two sessions picked the same ADR number. Before every commit, read `git diff --cached` and make sure each hunk is yours. If a file holds someone else's edits, change only your lines in a fresh copy of the file from `HEAD`, or wait for the other session to commit first. Check `ls docs/adr` and `git status` for an untracked ADR right before choosing a number.

## WebGPU in headless Chrome needs four flags and a secure origin

SwiftShader offers a WebGPU fallback adapter only when Chrome starts with `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader` on top of the SwiftShader WebGL flags, and `navigator.gpu` exists only on `https` or `localhost`, not on `about:blank` or `setContent` pages. On Linux Chrome also needs `--use-vulkan=swiftshader --enable-features=Vulkan`. Without them the adapter is found but `onSubmittedWorkDone` throws "A valid external Instance reference no longer exists", and either flag alone is not enough. The Mac ignores them. Without the first two flags `requestAdapter()` returns null, so a WebGPU spec asserts the adapter architecture is `swiftshader`. `packages/golden-images/render/webgpu-swiftshader.spec.ts` serves a stub `https` page with `page.route`. Source: [STACK-012 spike](../results/2026-11-02-frontend-testing-stack-spike.md).
