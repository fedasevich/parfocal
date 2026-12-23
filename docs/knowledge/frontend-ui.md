# Components, styling and the catalogue

How `packages/ui` and `packages/tokens` are put together, as [ADR 0130](../adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md) (shadcn/ui on Base UI with Tailwind CSS v4) decided and DS-000 (design system tooling check) set up.

## Adding a shadcn component

Run `pnpm --filter @parfocal/ui shadcn:add <name>`, then `pnpm --filter @parfocal/ui shadcn:adopt`, then `pnpm exec biome check --write packages/ui`. `components.json` uses the `base-nova` style, so components come from the Base UI base. Its aliases point at `@parfocal/ui/components` and friends, which resolve through the package's own `exports` and the `paths` entry in `packages/ui/tsconfig.json` that only the shadcn CLI reads. The CLI also adds the component's registry dependencies, so `combobox` brought `input`, `textarea` and `input-group`, and `toggle-group` brought `toggle`. If it adds an npm dependency, it writes a `^` range into `package.json`. Pin it back to an exact version before committing. Add a story for the new component, because the axe suite only covers what has a story. Source: DS-000 log entry of 2026-11-01.

## The adopt script strips comments and renames clashing classes

`packages/ui/scripts/adopt.ts` parses each file in `src` and `stories` with oxc-parser and removes every comment, including JSX comments in empty `{}` containers. It parses the result again and stops if the file no longer parses. It also renames three shadcn class names that mean something else in the kit: `bg-accent` becomes `bg-chrome-2` (the kit's hover surface for menu items), `text-accent-foreground` becomes `text-fg`, and `text-primary` becomes `text-accent`, because `primary` is the accent fill and failed contrast as link text on the dark page. `test/adopt.test.ts` fails if any file there still has a comment or one of those names, or if the Storybook config, scripts or browser tests have a comment. The shadcn components generated on 2026-11-01 had no comments at all, but later registry versions may. Source: DS-000.

## Kit tokens and shadcn's names share one theme

`packages/tokens/src/tokens.css` holds the kit's colour tokens under their kit names (`--page`, `--chrome`, `--accent` and the rest) on `:root` and `[data-theme="dark"]`, and the light values on `[data-theme="light"]`. Dark is the default. `theme.css` removes Tailwind's default palette with `--color-*: initial` and then maps both the kit names and shadcn's names (`background`, `primary`, `muted`, `border` and the rest) to the kit variables in `@theme inline`, so `bg-chrome-2` and `bg-muted` read the same token. It also defines shadcn's raw variables such as `--secondary` and `--radius` on `:root, [data-theme]`, because a few generated classes read them inside arbitrary values. They are set on `[data-theme]` as well so a nested theme scope recomputes them. shadcn's own raw `--accent` is never defined, because the kit's `--accent` owns that name. The `dark:` variant matches anything not inside `[data-theme="light"]`. Radii map `sm` to 4 px, `md` and `lg` to 7 px and `xl` and above to 10 px, and `--spacing` is the 4 px `--space` token. Source: DS-000.

## Biome needs Tailwind directives switched on

Biome cannot parse `@theme`, `@custom-variant`, `@source` or `@apply` until `css.parser.tailwindDirectives` is `true` in `biome.json`. Four Biome rules are off only for `packages/ui/src/components/**`, because shadcn uses those patterns on purpose: `noArrayIndexKey` (slider thumbs are positional), `useSemanticElements` (a `div` with `role="group"` in the input group), `useKeyWithClickEvents` (a click on the input group's addon focuses its input) and `noLabelWithoutControl` (the generic `Label` wrapper has no control of its own, added by PROTO-011). Biome's `useHookAtTopLevel` treats any function named `use…` as a hook, so a plain helper must not start with `use`. `noLabelWithoutControl` lists `Switch` as an input component, so a `<label>` that wraps a switch, which is how Base UI labels it, passes. Source: DS-000.

## The axe suite runs over the built Storybook

`pnpm --filter @parfocal/ui test:browser` builds the static Storybook and runs `e2e/axe.spec.ts` with Playwright on Chrome. It opens every story in `storybook-static/index.json` in dark and in light and runs `@axe-core/playwright` with the WCAG 2.0, 2.1 and 2.2 A and AA tags. Turborepo's `test:browser` task picks it up, so the CI `browser` job runs it. Three things matter. First, the story URL sets `globals=theme:<theme>;a11y.manual:!true`, because Storybook's a11y addon otherwise starts its own axe run in the same frame and the second one fails with "Axe is already running". Second, the wait for open animations uses `Promise.allSettled`, because a cancelled animation rejects its `finished` promise with `AbortError`. Third, the suite excludes `[data-base-ui-focus-guard]`. Base UI puts these visually hidden `span`s with `tabindex="0"` and `aria-hidden="true"` around open popups so it can move focus back into them, and axe reports them as `aria-hidden-focus`. Source: [axe result](../results/2026-11-01-axe-over-the-component-stories.md).

## Base UI controls that need a name

A Base UI slider labels its thumb inputs, not its root, so `aria-label` on `Slider` leaves the thumbs nameless. The shadcn `Slider` here passes `getAriaLabel` through to every thumb. The combobox's chevron button had no name, and Base UI hides the input group's addon with `aria-hidden` while the list is open, which made the focusable button an `aria-hidden-focus` violation. `ComboboxInput` now names it with `triggerLabel`, which defaults to "Show options", and takes it out of the tab order as the ARIA combobox pattern does. Source: [axe result](../results/2026-11-01-axe-over-the-component-stories.md).

## Storybook runs React Compiler

`packages/ui/vite.config.ts` uses `@vitejs/plugin-react` with `@rolldown/plugin-babel` and `reactCompilerPreset()`, as [ADR 0016](../adr/0016-react-19-spa-compiler-strictmode.md) (React 19 SPA with React Compiler) sets for the app, and Storybook picks that config up. plugin-react 6.1.2 accepts `@rolldown/plugin-babel` only up to 0.2.x, so it is pinned at 0.2.4 although 0.3.0 is out. `typescript.reactDocgen` is off because the catalogue has no docs pages, and its `react-docgen-typescript` option would need the TypeScript compiler API, which TypeScript 7 does not ship. Source: DS-000.

## Orval's MSW sidecar needs its import extensions added

`packages/api-client/orval.config.ts` turns on Orval's MSW generator, which writes `src/generated/api.msw.ts` next to `api.ts` in `single` mode. The sidecar imports `./api` without an extension even though the config sets `allowImportingTsExtensions`, which does not resolve under `nodenext`. Orval 8.46.0 does the same, and `split` mode leaves the schema imports bare too. `pnpm --filter @parfocal/api-client generate` therefore runs `scripts/add-import-extensions.ts` on the sidecar before Biome, and `test/generate.test.ts` fails if the committed file lacks the extension. Use the MSW generator alone, because `mock: true` also writes `api.faker.ts`, whose factories duplicate the ones in the MSW file. Source: [ADR 0135](../adr/0135-fake-data-through-the-api-client-with-msw.md) (fake data through the API client).

## MSW 3 keeps the root imports Orval generates

The MSW 2 to 3 migration guide moves `http`, `HttpResponse` and `delay` to `msw/http` and `msw/utils/*`, but the 3.0.3 root entry still exports them, so Orval's `from "msw"` imports work. What did change is `worker.start({ onUnhandledFrame })` and `server.listen({ onUnhandledFrame })`, which replace `onUnhandledRequest`. In Node tests the generated client's relative URLs need a base, so `packages/api-client/test/fake.test.ts` wraps the patched `fetch` with `new URL(input, "http://app.test")` after `server.listen()`. Source: PROTO-000 (research check for the fake data layer).

## The MSW worker is served only by the dev server

`apps/web/vite.config.ts` uses `msw({ mode: "worker-only" })` from `msw/vite` to serve `/mockServiceWorker.js`, with `apply: "serve"`. Without `apply: "serve"`, worker-only mode emits the worker into every build, the production one included. The fake layer is imported only inside `if (import.meta.env.DEV && config.fakeApi !== "off")`, so a production build drops it. Note that `vite build --mode development` still sets `DEV` to false unless `NODE_ENV=development` is set too. The flag is `PARFOCAL_PUBLIC_FAKE_API`, because the public env plugin fails the build for any other prefix, and config refuses anything but `off` in staging and production. `apps/web/test/bundle.test.ts` builds staging and production with the flag set and checks the output for `mockServiceWorker`, `[MSW]` and a generated handler path. Source: PROTO-000 (research check for the fake data layer).

## Draft hooks stand in for operations the API does not have yet

A screen that needs an operation the backend has not shipped imports a draft hook from `@parfocal/api-client`, written in `packages/api-client/src/draft/` with the names Orval will generate for the planned operationId, such as `listMyJobs`, `getListMyJobsUrl`, `getListMyJobsQueryKey`, `getListMyJobsQueryOptions` and `useListMyJobs`. The response type comes from a Zod schema that also parses the fake body, and the query carries `meta: { draft: "<operationId>" }`, which the fake data badge reads. Its MSW handler, `get<Op>MockHandler`, goes in `src/fake/draft-handlers.ts` together with an entry in `draftOperations` that names the planned method and path. `test/draft.test.ts` fails when a draft name is also generated, when a planned path or operationId appears in `openapi.json`, or when a draft lacks one of the names, and `export *` of a clashing name also fails the typecheck with TS2308. When the route ships, regenerate the client and delete the draft and its handler. Source: [ADR 0135](../adr/0135-fake-data-through-the-api-client-with-msw.md) (fake data through the API client).

## Draft mutations and fake server state per scene

A write the API does not have yet is a draft mutation made with `defineDraftMutation` in `packages/api-client/src/draft/define-mutation.ts`. It exports Orval's mutation names (`<op>`, `get<Op>Url`, `get<Op>MutationKey`, `get<Op>MutationOptions`, `use<Op>`), and `test/draft.test.ts` checks those for any draft operation whose method is not `get`. A mock scene that changes what the server would answer, such as a later clock, an absence or a task that was just sent, is fake server state rather than screen state. PROTO-013 (Team over fake data) keeps it in `fake/team-scene.ts` behind `setFakeTeamScene`, which also clears the nudges and reassignments made in the page, and `apps/web/src/fake-api/start.tsx` sets it with the persona from the route on every navigation and resets the queries when either changes. Screen state such as an open modal or a highlighted row stays in the screen or its search keys. Source: PROTO-013.

## The scenario seed and the fake API modes

`packages/api-client/src/fake/scenario.ts` holds the one story every fake screen tells, taken from the round 6 POC mock: the people with Lenka Malá signed in, the workspace Fakultní nemocnice Vltava, projects P07, P03, P09 and P11, folders, slides, result sets, review tasks RT-14, RT-15 and RT-11, jobs and object IDs such as `P07/S26-04812/A1/T2·C145`. It holds no identity of a patient, because the app has no field for one. `scenario-handlers.ts` turns it into generated response types and puts those handlers ahead of `getParfocalAPIMock()`, so every other operation still answers with typed faker data from seed 4812. `PARFOCAL_PUBLIC_FAKE_API=all` (`pnpm --filter @parfocal/web dev:fake`) answers every call, and `drafts` answers only the draft operations while the rest go to the local API through the dev proxy. Generated handlers name path parameters in camel case, such as `:projectId`, although the OpenAPI path says `{project_id}`. Source: PROTO-002 (fake data layer for the app and the catalogue).

## One React and one Query client for the app and the API client

The generated hooks import `@tanstack/react-query` from `packages/api-client`, so the API client's own React must be the same version as the app's, or pnpm installs a second `@tanstack/react-query` bound to the other React and the app's `QueryClientProvider` is not the one the hooks look for. The API client now pins React 19.3.1 like `apps/web` and `packages/ui`, and `apps/web/vite.config.ts` also dedupes `react`, `react-dom` and `@tanstack/react-query`. The app and Storybook start the MSW worker through `@parfocal/api-client/fake/browser`, so the handlers and the worker come from one copy of MSW although pnpm installs two peer variants of it. Source: PROTO-002 (fake data layer for the app and the catalogue).

## TanStack Router in the app

`apps/web` uses file-based routes in `src/routes` with the router plugin set to `autoCodeSplitting`, `addExtensions`, double quotes and semicolons, as [ADR 0048](../adr/0048-routing.md) (routing) records. The plugin rewrites `src/routeTree.gen.ts` on every dev or build run, and the file is committed so the typecheck can see it. It is excluded from Biome and oxlint because it holds `as any` casts. `test/routes.test.ts` typechecks `test-types/wrong-links.tsx` through `tsconfig.wrong-links.json` and fails unless a misspelled path, a missing param, a wrong search type, an unknown search key and a wrong search value each give an error, which guards against a route tree that silently types as `any`. The router writes search defaults into the URL, so `/projects/<id>` becomes `/projects/<id>?tab=slides`. `throw redirect()` and `throw notFound()` are allowed by an exception to oxlint's `only-throw-error` for `@tanstack/router-core`. React Compiler skips `generated/` and `node_modules`, because Babel otherwise deoptimises the 0.8 MB `api.ts` on every build. Source: PROTO-002 (fake data layer for the app and the catalogue).

## The app's Tailwind must scan packages/ui

Tailwind v4 finds class names by scanning files from the Vite root, and it skips `node_modules`, where `@parfocal/ui` sits as a workspace link. Before PROTO-012 (How a review works, the flow map) the app only got a component's classes when some file in `apps/web/src` happened to use the same class, so a new component such as `LaneMap` rendered without `absolute` or `fill-none` while Storybook, which runs from `packages/ui`, looked right. `packages/ui/src/styles/globals.css` now has `@source "../components";` next to the `apps/web/src` source. If a component looks unstyled in the app but fine in Storybook, check the `@source` lines first. Source: PROTO-012.

## Placeholder routes, scenes and the bar above the frame

Every mock screen that a PROTO task has not built yet still has its planned route, which renders `Placeholder` with the task that builds it. PROTO-012 (How a review works, the flow map) added them so every box of the flow map opens a real route. A screen's scene is the search key `scene`, typed by `z.enum(mockScenes.<screen>)` from `apps/web/src/screens/scenes.ts`, and `test/flow-map.test.ts` fails when a list there drifts from the PROTO-001 inventory. The map's links are typed, so renaming a route breaks the typecheck of `src/flow-map/targets.ts` instead of leaving a dead box. A box draws dim until its screen id is in `builtScreens` in `src/flow-map/built-screens.ts`, so each PROTO screen task adds its screen ids there when it lands. The dev-only bar with Back to the map and the walkthrough steps is the router's `InnerWrap`, so it sits above the shell without touching `__root.tsx`, and it remembers where it came from in session storage. Vite can load a second React for a moment when it first optimises a new dependency such as `@base-ui/react/use-render`, which shows as an invalid hook call. Reload once and it is gone. Source: PROTO-012.

## One list of landed screens for the map and the issue states index

`apps/web/src/flow-map/built-screens.ts` holds `builtScreens`, the screen ids whose PROTO task has landed, and `pendingTask`, the task that builds each one that has not. The flow map dims a box and the Issue states index (`/issue-states`) dims a button from the same set, so a screen task flips both by adding its id there. The ids are the mock's screen ids plus `settings`, `signin`, `connectmodel` (the Connect a model scenes inside Admin) and `layers` (the Display tab of the full viewer). A dim button is a `Button` with `disabled` and `focusableWhenDisabled`, which Base UI renders as `aria-disabled="true"` instead of the `disabled` attribute, so a test finds it by `aria-disabled`. `test/issue-states.test.ts` fails when a built screen's link drops its scene, and `issueTarget` in `src/flow-map/issue-states.ts` returns `null` for `layers` until PROTO-018 (full viewer) gives the Display tab a route, so that task adds the case there. The list was stale before PROTO-017 (issue states index): My work, the clinical report and co-sign had landed but drew dim on the map. Source: PROTO-017.

## MSW in Storybook

`packages/ui/.storybook/preview.tsx` uses `mswLoader` from `msw-storybook-addon/csf3` with a setup function that starts the shared worker over `fakeApiHandlers("all")`. The addon's default setup passes MSW 2's `onUnhandledRequest`, which MSW 3 renamed, so the custom setup is required. A story overrides the scenario with `parameters: { msw: [handler] }`. `msw({ mode: "worker-only" })` in `packages/ui/vite.config.ts` serves the worker and emits it into `storybook-static`, which is right there because that config builds only the catalogue. `e2e/fake-api.spec.ts` checks the built catalogue reads the scenario and that a story's own handler wins. Source: PROTO-002 (fake data layer for the app and the catalogue).

## The kit's text sizes need the configured cn

The kit's nine type sizes are Tailwind theme sizes named `text-label`, `text-caption`, `text-body-sm`, `text-body`, `text-lead`, `text-title-sm`, `text-title`, `text-page-title` and `text-display`. The `cn` package that shadcn imports merges like tailwind-merge and takes an unknown `text-*` class for a text colour, so `cn("text-on-accent", "text-body-sm")` dropped the colour and every primary button showed grey text. `packages/ui/src/lib/utils.ts` builds `cn` with `createCn` from `cn/config` and adds the nine sizes, the `rounded-ctl` and `rounded-zone` radii and `shadow-pop`. Import `cn` from `@parfocal/ui/lib/utils`, never from `cn`. The adopt script rewrites `import { cn } from "cn"` in every adopted file, so a new shadcn component is fixed by `shadcn:adopt`, and `test/adopt.test.ts` fails on a bare import and checks that a colour survives next to a kit size. Source: PROTO-011 (every kit component in rough form).

## Tokens: what sits where

`tokens.css` has three blocks. The dark block (`:root, [data-theme="dark"]`) and the light block (`[data-theme="light"]`) hold exactly `themedTokens` from `src/index.ts`, which is every colour plus `shadow`, and `tokens.test.ts` fails if a theme block gains or loses one. The aliases `page`, `chrome` and `chrome-2` are written out in both blocks instead of `var(--surf-page)` on `:root`, because a custom property that refers to another one is resolved where it is declared, so a nested `data-theme` scope would keep the outer theme's value. Class colours, the proposal colour and every size live once in the plain `:root` block, because they do not change with the theme. The kit's research status tone uses `--res` (`#a78bfa` dark) for its tint and `research-fg` (`#c4b5fd`) for its text, so both exist. Source: PROTO-011.

## Motion tokens and reduced motion

Time a transition with `duration-(--motion-fast)` up to `--motion-slower` and `ease-standard`, never a fixed `duration-100`, so presenting mode (`data-motion="presenting"`, three times slower) reaches it. The durations are redeclared on every `[data-motion]` element because a custom property resolves where it is declared. Reduced motion needs no class: one rule in `tokens.css` zeroes every transition and animation under the media query or `data-motion="reduced"`. `e2e/motion.spec.ts` checks it by reading every computed duration and `document.getAnimations()`. Source: DS-016, [ADR 0187](../adr/0187-motion-tokens-scale-and-global-reduced-motion.md).

## Never type a bare bg-accent

The adopt script renames the exact class `bg-accent` to `bg-chrome-2` (shadcn's hover surface), also in hand-written files, and `adopt.test.ts` then fails because the file changes. For a fill in the kit's accent write `bg-(--accent)`, and use `bg-accent-fill` or `bg-accent-soft` where those are meant. Source: PROTO-011.

## Icons come from the frozen mock

`packages/ui/scripts/generate-icons.ts` reads the 76 `<symbol id="i-…">` elements of `docs/design/ux-mock/index.html` and writes `src/components/icon-set.tsx`, then Biome formats it. `Icon` takes `name`, `size` (`xs` 12, `sm` 16, `md` 20, `lg` 24, `xl` 40) and an optional `label`. With a label it is `role="img"` with that name, without one it is `aria-hidden`. Each size also sets a `size-*` class, because shadcn components size every child `svg` that has no `size-` class to 16 px. Source: PROTO-011.

## Writing stories for the catalogue

Component stories sit on a panel surface through a `decorators` entry, because in light the story page is `#ececec` and accent, warn and bad tags only reach 4.5:1 on a panel. Kit page stories under `Kit/Pages` use `layout: "fullscreen"` and show both themes side by side with nested `data-theme` blocks, which works because the tokens are declared again on every `[data-theme]`. The `dark:` variant does not flip inside such a block, so do not rely on it in a specimen. The mock's slide images are served to Storybook at `/mock-assets/` through `staticDirs` in `.storybook/main.ts`. The repo uses `exactOptionalPropertyTypes`, so an optional prop that callers may pass as `undefined` is typed `prop?: T | undefined`. Source: PROTO-011.

## The axe suite also catches render errors

`e2e/axe.spec.ts` records page errors and console errors for every story in both themes and fails on any, next to the axe check, and it fails when Storybook shows its error display. The browser's request for `/favicon.ico` answers 404 and logs a console error, so that one location is ignored. `knownExclusions` lists a selector per story id that axe skips, each with the DS task that fixes it, and the [axe result](../results/2026-11-01-axe-over-the-component-stories.md) records why. Source: PROTO-011.

## The global shell wraps a list of route ids

The root route renders `GlobalShell` around every route whose id is in `apps/web/src/shell/shell-routes.ts`, so a screen task that wants the top bar and sidebar adds its route id there instead of moving files under a layout route. Slide routes, guided review, setup and admin stay outside. The root also owns two search params for overlays, `open` (`notifications` or `palette`) and `find` (the palette's query), and hosts the command palette, so ⌘K works on every route. Links to routes that other screen tasks own go through the href builders in `apps/web/src/shell/destinations.ts` and `router.navigate({ href })`, so a screen does not fail the typecheck while another task's route file is not committed yet. Source: PROTO-003 (home, My work and the shell over fake data).

## The fake view switches the person the scenario answers for

Some mock scenes are a different person, not a different screen state: My work's Assigned by me is Daniel Hruška, `scene=anna` is Anna Kopecká and home's `scene=new` is Lenka's first week. `setFakeView({ viewer, firstWeek })` from `@parfocal/api-client/fake` changes what every seeded handler answers, because the handlers read `fakeView()` at request time instead of building their bodies once. `apps/web/src/fake-api/view-rules.ts` maps a path and its search onto a view, the fake layer applies it on start and on every navigation, and resets the queries when it changed, so `getMe` and the lists refetch for the new person. The fake data badge names the persona. Unit tests that change the view reset it with `setFakeView(defaultFakeView)` after each test, because the store is module state. Source: PROTO-003 (home, My work and the shell over fake data).

## Fake mode fixes the clock and serves the mock's images

In `PARFOCAL_PUBLIC_FAKE_API=all` the fake layer calls `fixClock` with the scenario's `scenarioNow` (Thursday 15 October 2026, 14:30), so greetings, "10 min ago" and due dates read as in the mock. Screens take the time from `now()` in `apps/web/src/clock.ts`, never from `new Date()` directly. The dev server serves `docs/design/ux-mock/assets` at `/mock-assets` through a plugin with `apply: "serve"`, which slide thumbnails use until the viewer tasks bring real ones, and builds do not contain it. Source: PROTO-003 (home, My work and the shell over fake data).

## The slider sizes by its orientation attribute

Base UI 1.9 marks the slider root, control and track with `data-orientation="horizontal"`, but the shadcn slider was generated with Tailwind's `data-horizontal:` variants, which match a bare `data-horizontal` attribute. The track had no height and the root no width, so every slider was invisible. `packages/ui/src/components/slider.tsx` now uses `data-[orientation=horizontal]:` and `data-[orientation=vertical]:`. The root's `data-[orientation=horizontal]:w-full` outranks a plain width class such as `w-60`, because an attribute selector adds specificity, so give a slider its width through the cell it sits in, for example a `grid-cols-[240px_auto]` row. Source: PROTO-006 (New review task over fake data).

## A label may wrap a checkbox or a radio

Biome's `noLabelWithoutControl` lists `Switch`, `Checkbox` and `RadioGroupItem` as input components in `biome.json`, so a `<label>` that wraps one of the Base UI controls with its text passes without a suppression comment. Source: PROTO-006 (New review task over fake data).

## Playwright waits on an aria-disabled button

The flow pages keep Next clickable while it is `aria-disabled="true"`, as the mock does, so a press marks the step's fields and moves focus to the first one. Playwright counts `aria-disabled` as disabled and waits for it to clear, so a test that presses a blocked Next asserts the attribute first and then clicks with `force: true`. Source: PROTO-006 (New review task over fake data).

## A route's search keys and buttons that render links

The root route owns the search keys `open`, `find` and `as`, so a screen must not use them for its own state. TanStack Router merges the root's search type into every route, and a screen's `open` turns into the overlay enum and fails the typecheck. A `Button` from `@parfocal/ui` that renders a router `Link` through `render` needs `nativeButton={false}`, or Base UI logs an error on every render, which the smoke specs catch. Source: PROTO-004 (project page, new project and upload over fake data).

## One generated operation, two fake handlers

A handler can answer only some calls of an operation. When the resolver returns nothing, MSW goes on to the next handler that matches, so `project-handlers.ts` answers `GET /api/me/slides` only when `project_id` is set and My work's handler answers the rest. The order in `fakeApiHandlers` decides which one is asked first. `packages/api-client/test/project.test.ts` checks both answers. Source: PROTO-004.

## A flow page keeps its state across its steps

The upload flow page moves between steps by changing its `scene` key, and its state (removed files, placed results, fixes) lives in the component, keyed by a `flow` search key that names the instance. Each step change carries the same `flow`, so the state stays, and a prototype index link carries none, so the scene starts fresh from the state the mock gives it. Source: PROTO-004.

## Commits in a working tree that several agents share

Lefthook's biome job has `stage_fixed: true`, so after it runs it stages the working copy of every staged file. When another agent has uncommitted edits in a file you staged from `HEAD` plus your own hunk, those edits go into your commit, and a generated file such as `apps/web/src/routeTree.gen.ts` then lists routes whose files are not committed, which breaks the typecheck on `main`. Build shared files as `HEAD` plus your own change, check the staged diff after the commit with `git show --stat HEAD`, and regenerate the route tree in a clean worktree (`git worktree add --detach`, `pnpm install --offline`, `pnpm --filter @parfocal/web build`) so it holds only committed routes. Another agent's commit can also take files you staged and have not committed yet, so commit right after staging. Source: PROTO-007 (guided review over fake data).

## Opening the jobs tray from a screen

The jobs tray belongs to the global shell, so a screen opens it through `useJobsTray().setOpen(true)` or `useOpenJobsTray(condition)` from `apps/web/src/shell/jobs-tray.tsx`, not through the root's `open` search key. The same context's `notify(message, undo?)` shows a toast that survives a navigation between shell routes, which the job window uses for Cancel and its Undo. The fake run state lives in `packages/api-client/src/fake/jobs-scene.ts`, and `apps/web/src/fake-api/jobs-scene-rules.ts` resets it on the Run a model scenes and seeds the started run for `run-model?scene=started` and for the started run's job URL, while every other route leaves it alone so a click on Run survives the move to the project page. Source: PROTO-005 (model runs and jobs over fake data).

## Committing without the shared index

Several agents stage into the one index of the shared working tree, so a commit can be built in a private index instead: `GIT_INDEX_FILE=<file> git read-tree HEAD`, `git add` your own files and `git update-index --cacheinfo` with `git hash-object -w` for a shared file built as `HEAD` plus your change, then commit with the same `GIT_INDEX_FILE` and run `git reset -q -- <paths>` in the shared index. When `main` on origin moved, replay your commits in a detached worktree, push from there, then move the shared `main` with `git update-ref`, reset the index for every path that changed, and check out the new version only of paths whose working copy still equals the old commit. In zsh a `$VAR` holding several paths is not split into words, so pass path lists through `xargs -0` or a loop. Source: PROTO-005 (model runs and jobs over fake data).

## The slide still in prototype screens

Until the viewer tasks put Viv in the review screens, `apps/web/src/screens/review/slide-still.tsx` draws the mock's `overview.jpg` (1400 by 1924) or `hpf-40x.jpg` (1600 by 1000) in an SVG whose viewBox follows a camera of centre and scale, with drag and wheel zoom. `slide-geometry.ts` holds the region outlines in overview pixels and the 50 sampled cells' centres and outlines in 40x pixels, read from the frozen mock's `regions[i].d` and `cells` arrays. The cells panel crops come from the same 40x image at 1.4 times. Object ID tags and the minimap are HTML placed from the camera, so they keep their size at any zoom. Source: PROTO-007 (guided review over fake data).

## Committing from a clean worktree

When shared files carry other agents' edits, PROTO-009 (admin, sign-in, sign-up, invite and first-run setup) committed from a detached worktree instead of the shared tree, so lefthook's `stage_fixed` only ever saw its own content. Copy your files into the worktree, write each shared file as `git show HEAD:<path>` plus your own change, run the checks and the E2E there on another port, and commit there. Then move `main` in the shared tree with `git update-ref refs/heads/main <new> <old>`, which refuses when someone committed in between, and run `git reset -- <paths>` for the paths of your commits so the shared index matches the new `HEAD` while everyone's working copies stay as they are. Three hooks surprised it. betterleaks reads `token: "<text>"` in a seed and a string such as `"Show the password"` as secrets, so name seed keys and labels without those words. oxlint fails a commit whose only staged file is `apps/web/src/routeTree.gen.ts`, because it ignores that file and then finds nothing to lint, so commit the route tree together with the routes. Source: PROTO-009.

## Worktrees share the Playwright port

`apps/web/playwright.config.ts` serves the app on port 5183 and sets `reuseExistingServer` outside CI, so a local run in one worktree quietly tests whatever dev server another worktree already has on that port. On 2026-11-01 this made `flow-map.spec.ts` and `project-upload.spec.ts` fail in the PROTO-016 (settings) worktree while they passed on a clean `main`. When several agents work at once, run the web Playwright tests with `CI=1`, so Playwright starts its own server and `--strictPort` fails loudly when the port is taken. Source: PROTO-016 (settings, shortcuts and developer mode over fake data).

## A scene that shows a server's answer is fake server state

When the mock moves to a result scene from a button, such as Test connection going to `admin/addtested`, the result is not a mutation's answer kept in the screen, because a cold deep link to that scene must show it with no click. PROTO-015 (Connect a model over fake data) reads the answer through a draft query, `getLabModelConnection`, and keeps what it answers in `packages/api-client/src/fake/connect-model-scene.ts`. `apps/web/src/fake-api/connect-model-rules.ts` maps the `/admin` scene onto it, and `applyFakeState` in `start.tsx` resets the queries when it changes, so the buttons only change `scene`. The reset drops the query's data for a moment and the screen draws a loading page meanwhile, so the steps under it unmount on every scene change. State that must survive a step, such as the form's fields and the sample tile shown, lives in the component that calls the query. State kept in a child is lost, such as whether the token field shows what was typed, which is acceptable there. Source: PROTO-015.

## One route can carry several mock screens

The full viewer route `/projects/$projectId/slides/$slideId` holds the mock's `case`, `layers` and `findings` screens (the mock's name for the slide view). Its `scene` key is `z.enum([...mockScenes.case, ...mockScenes.layers])`, which works only because the two lists share no key, and `apps/web/test/full-viewer.test.ts` fails if they ever do. The `findings` scenes would clash (`findings/open` against `case/open`), so they are the `object` key instead (T5, T2, T6⁺). `apps/web/test/issue-states.test.ts` checks that every built screen's issue link keeps its scene in the `scene` search key, so a screen that adds itself to `built-screens.ts` must answer `issueTarget` with that key, even when it shares a route with another screen. A search key with a Zod `.default()` is written into every URL by the router, so keys that a prototype link never sets, such as the camera's `x`, `y` and `z`, are optional without a default. Source: PROTO-018 (full viewer with Objects, Display and Visualize).

## Drawing a Visualize view on the slide still

`SlideStill` in `apps/web/src/screens/review/slide-still.tsx` draws in the mock's overview pixels, so a view adds its layers through `underlay`, which renders inside the SVG after the image and before the outlines, with the camera and size so it can turn a screen position into slide coordinates (the swipe's split line). `regionStyle` restyles or hides each outline (`stroke: "none"`), and `tags` places the ID tags with their score in HTML at whole slide, so they keep their size. The mock's added region T6⁺ is the sixth outline, `T6`, in `slide-geometry.ts`, and `shapeKey` and `objectOfShape` map between the two names. `apps/web/src/screens/viewer/layer-views.tsx` builds one drawing per view. Source: PROTO-018.

## A scene link without a scene keeps the fake server state

PROTO-008 (disagreements, sign-off and the evaluation report) shares one piece of fake server state across three routes: the stage of RT-14's queue in `packages/api-client/src/fake/queue-scene.ts`. `apps/web/src/fake-api/queue-scene-rules.ts` returns `null` for the disagreements and sign-off routes when the URL has no `scene`, and `start.tsx` then leaves the state alone, so decisions and sends made in the queue are still there when Go to sign-off opens the modal. A prototype link with a scene sets the canonical state, and every other route resets it. The evaluation route maps its report, arrange and PDF scenes onto the same state, so moving between them does not reset the queries, which would unmount the page and lose an arrangement. Source: PROTO-008.

## A route can leave the global shell for some scenes

The adjudicator view is the `adjudicate` and `adjdone` scenes of `/tasks/$taskId/disagreements`, the same route as the researcher's queue, but it has the review layout without the global shell. `inGlobalShell` in `apps/web/src/shell/shell-routes.ts` reads the match's search, and `outsideShellScenes` names the scenes of a shell route that render without it. Source: PROTO-008.

## The slide still needs a sized parent

`SlideStill` sizes itself with `flex-1` and measures its box, so inside a block that is not a flex container it measures zero height and its viewBox becomes NaN, which the browser logs as an error. Give it `className="h-full"` in a fixed-height box, or put it in a flex container. Source: PROTO-008.

## Keys from names that load later collide

A table that keys its columns by a person's name renders before `listTenantMembers` answers, when every name is still empty, so React sees duplicate keys and can keep stale cells after the names arrive. Key such cells by their position or by the user id. Source: PROTO-008.

## One test per scene in a smoke spec

A Playwright test that opens 19 scenes in a loop needs more than its 30 s under three workers, so the smoke specs give each scene its own test. Source: PROTO-008.

## Unit tests cannot import a .tsx file

`node --test` strips TypeScript types but does not compile JSX, so a test that imports a `.tsx` module fails with `ERR_UNKNOWN_FILE_EXTENSION`. Put the pure maths a test needs in a `.ts` file next to the component, as PROTO-019 (viewer tools) did with `packages/ui/src/lib/minimap-box.ts` and `apps/web/src/screens/viewer-tools/tool-maths.ts`, and let the component import it. Source: PROTO-019.

## A scene name that clashes moves the screen to its own route

The full viewer route takes the scenes of several mock screens on one `scene` key, so a new screen's scenes can join only if no name is taken. PROTO-019 (viewer tools) put the navigator and compare scenes there and gave annotate its own route, `/projects/$projectId/slides/$slideId/annotate`, because its `models` scene is also a Visualize scene. Screens without scenes, such as measuring, focus mode and the peek, are their own search keys (`tool`, `focus`, `peek`), which can combine. Source: PROTO-019.

## Tool stills: the 10x look and a clamped home camera

`SlideStill` takes `look` (`overview`, `mid` or `hpf`) to draw another image than its view implies, and `homeOf(size)` to place the camera, so a tool can show the mock's 10x crop at a given zoom. `coverHome` in `apps/web/src/screens/viewer-tools/tool-maths.ts` covers the canvas and clamps the centre, so the image never leaves an empty band at an edge. The mock's own fit leaves such bands. The minimap turns a camera into overview pixels through the crop centres of the 10x and 40x images in `tool-geometry.ts`, read from the frozen mock. Source: PROTO-019.

## A button around an SVG with text fails axe's name check

A button whose aria-label is "Open the whole slide" but which holds an SVG with `<text>` badges fails `label-content-name-mismatch`, even when the SVG is `aria-hidden`. The smart minimap draws the map beside the button and lays the button over it with `absolute inset-0`. Source: PROTO-019.

## Showing an ApiError to the user

Turn an `ApiError` into words with `describeApiError` from `@parfocal/ui/lib/api-error` and show it in `ErrorToast` from `@parfocal/ui/components/error-toast`. Each kind has fixed copy, a tone and an action (`retry`, `sign-in`, `reload` or none). The server's `detail` replaces the message only for `bad-request`, `forbidden`, `not-found` and `conflict`, because the API sends a detail only when it is safe to show ([knowledge/api.md](api.md)). The problem's `title`, the error's message and its stack are never shown. For a 422, `fieldErrorsByName` maps each location onto a name without its `body`, `query` or `path` part, so `["body", "reviewers", 0, "email"]` becomes `reviewers.0.email`, and its message goes into `FormField`'s `error`. The module imports only types from `@parfocal/api-client`, which is a dev dependency of the kit. Source: FOUND-019.

## The idle lock and the camera in the slide's search keys

`apps/web/src/session/session-lock.tsx` wraps every route in `__root.tsx` except sign-in, sign-up and invite. It sends `recordActivity` on keyboard, pointer and wheel input at most once a minute, asks `getSession` once the workspace's idle time has passed without input, and shows the kit's `LockCard` over the mounted view when any query, mutation or check answers 401 `session-locked`. The view stays mounted but `inert`. Unlock and the passkey button go to `/api/auth/login?reauth=true&return_to=<path and query>`, which reloads the page, so anything that must survive the lock lives in the URL. The full viewer mirrors its camera into the slide route's `x`, `y` and `z` keys 250 ms after it settles, as the centre over the still's image size and the scale (`screens/review/camera-search.ts`), and reads them back when it starts. In fake mode `packages/api-client/src/fake/session-lock.ts` locks every `/api/*` call after the scenario's 15 idle minutes on the page's clock, and answers `/api/auth/login` and `/api/auth/logout` with a redirect, because MSW 3 also serves navigations. `e2e/session-lock.spec.ts` drives this with `page.clock`. An error toast should skip `session-locked`, because the lock screen already answers it. Source: IAM-021 (lock screen that returns to the same view).

## A menu trigger takes the data-slot of the menu

`DropdownMenuTrigger` sets `data-slot="dropdown-menu-trigger"` and Base UI merges it over the element passed in `render`, so a kit button keeps its own slot only when the trigger gets it, as in `<DropdownMenuTrigger data-slot="workspace-switch" render={<WorkspaceButton … />} />`. Source: IAM-008 (workspace switcher).

## Read the route from latestLocation inside a mutation callback

After a client navigation to a project page `router.state.matches` can still hold the old matches while the router status is `pending`, so a callback that asks which page is open reads `router.getMatchedRoutes(router.latestLocation.pathname)`, whose second item holds the params. The older `matchRoutes(location)` signature is deprecated and fails oxlint. The workspace switcher does this to go home before it resets every query, because a project, task or slide id from the old workspace means nothing in the new one. Source: IAM-008 (workspace switcher).

Undo toast. `createUndoToaster` in `@parfocal/ui/lib/undo-toaster` is the one place that decides what an undo toast does: one toast at a time, a 4 second window (`undoWindowMs`), `undo(id)` runs the restore once and only while that toast is still shown, and a newer toast replaces the older one, so the older action stays done. The caller captures the state before the action in the closure it passes as `undo`, which is what makes Undo restore the exact earlier state. `UndoToastHost` in `@parfocal/ui/components/undo-toast-host` draws it fixed at the bottom edge, centred and 24 px up, never over the middle of the slide. In the web app `showUndoToast({ message, undo? })` from `apps/web/src/shell/undo-toasts.tsx` is the entry point, mounted once in `main.tsx`, and `useJobsTray().notify` and the guided review use it. The older `UndoToast` still self-times for the screens that keep a local toast (full viewer, annotate, Team, onboarding), and now reads `onExpire` through a ref so a re-render no longer restarts its 4 seconds. Tests: `packages/ui/test/undo-toaster.test.ts`, `packages/ui/e2e/undo-toast.spec.ts` and the Undo specs in `apps/web/e2e/guided-review.spec.ts` and `model-runs.spec.ts`, which use `page.clock`. Source: DS-021 (undo toast).

## The annotation document is immutable and keeps model runs apart

`apps/web/src/annotations` holds the client annotation model (ANN-001, the annotation document model). `document.ts` has pure functions that take an `AnnotationDocument` and return a new one, so undo and React stores can keep snapshots. Editable `Shape`s (nine kinds, one `points` array plus `ringStarts`, so a brush region has several rings) live in `shapes`. A `ModelRun` is columnar and read-only, and a piece id is its index in the run. `promoteRunPiece` copies one piece into a polygon shape with model, version, run, piece and confidence as provenance, records it in `promoted` so `openPieces` skips it, and returns the same shape when asked twice. Deleting that shape makes the piece open again. Moving or reshaping a promoted shape sets `edited` on its provenance. Shape and group ids are local counters that never go back, and the object IDs of ADR 0071 (the object ID grammar) are assigned by the server on save. Thread links are plain string ids on the shape.

`classes.ts` (ANN-011, classes and keys 1 to 9) has one `pickClass` that the class swatch and the `aclass` key action both call. With nothing selected it sets the class for new shapes. With a selection it re-classes every selected shape that takes a class (not ruler, arrow or text, not in a locked group). In a review context a model shape is also marked agreed or disagreed and a changed class comes back as a `TeachExample`. The class keys live only in the annotate scope, so the review workspace, which binds `decisionKeyActions` and the review tools by `only`, keeps its digits for the decision answer.

`select-tool.ts` (ANN-004, the select tool) is a pure state machine over the engine's `PointerInput` and `DoubleClickInput`, so a test replays a gesture as trace-format events with no DOM. `select-layer.tsx` binds it to the stage in the capture phase like the ruler layer, and `hit-test.ts` and `reshape.ts` hold the geometry. A press under 3 px is a click: it selects, Shift toggles, empty space clears. Past 3 px a press on a shape moves the selection (Shift locks the dominant axis), a press on empty space draws a marquee that selects every shape whose bounds touch it (Shift adds), and with one shape selected a press on a vertex handle moves that vertex and a press on an edge moves both its vertices. For vertex drags Shift snaps the segment from the neighbouring vertex to 45 degrees, for edge drags it snaps the drag direction. A double click on an edge of a closed shape adds a point, on a point removes it down to three, and a ruler or arrow keeps its two. Outline tolerance (6 px) and handle grab radius (8 px) are in screen pixels. Hidden and locked shapes cannot be picked. Every finished gesture calls the optional `commit(before, after, label)` once, which is the hook ANN-013 (undo and redo) will take, and Escape or a cancelled pointer restores the document from before the gesture. The ruler is the only shape the app draws yet, so the browser spec selects, moves and reshapes rulers.

The polygon tool (SKEL-007, draw and save one polygon) is armed by P or the rail button. A click adds a vertex, and a click within 8 screen px of the first vertex, a double click or Enter closes the shape once it has three. A press that moves more than 3 px adds nothing, and Escape drops the draft, then leaves the tool. `use-saved-annotations.ts` loads the slide's `region` annotations when the stage is ready and posts each closed polygon as a GeoJSON ring in level-0 pixels, so a reload shows it again. Moves, reshapes and deletes are not sent to the API yet. The fake API keeps saved annotations in `sessionStorage`, so a browser spec can reload.

The click tools (count marker, text and comment pin) bind the stage through `click-press.ts` (ANN-034, harden the marker tools). It stops the engine seeing the press, captures the pointer on the stage, treats a release within 3 px as a click at the release point, hands a longer press to the engine as a real pan through `startDrag`, `dragTo` and `endDrag`, and swallows `dblclick` so a quick pair of drops never zooms the view. The arrow and ruler layers swallow `dblclick` the same way. Every overlay layer takes its screen rect from `useStageRect` in `stage-size.ts`, which follows a ResizeObserver, because the camera does not change when the stage resizes and a layer that reads `clientWidth` only at render time leaves its points where they were. The ruler layer adds through `saved.apply` like the arrow, so a ruler undoes and redoes. Only polygons and point markers are saved to the API; rulers, arrows and text live in the document and history alone.

## A slide with no tumor flagged gets a systematic scan

When the staging template finds no tumor areas, the staging card shows a "Needs review" chip, never a negative result, with a coverage bar and a "Start systematic scan" button (CASE-006, the no tumor flagged state). `packages/ui/src/lib/systematic-scan.ts` tiles the tissue mask's extent with 10x fields, keeps every field that touches tissue in reading order, left to right and then down, and measures coverage as the share of tissue area inside the fields seen so far. Each press of "Next field", or the next area key `]`, moves one field. Until a real tissue mask comes from the API, `apps/web/src/screens/review/tissue-mask.ts` holds a 50 pixel grid traced from the mock's `overview.jpg`, and the 10x field is the default still frame of 970 by 835 divided by the overview scale at 10x.

## Mark every element that shows a name, label or file name with data-phi

The feedback screenshot of PILOT-007 (in-app feedback with a blurred screenshot) is redacted in the browser before anything leaves it. `apps/web/src/feedback/phi-areas.ts` lists what gets redacted: every canvas, image and video, inputs, tables, dialogs, menus, status and alert notices, breadcrumbs, `h1`, slide rows, gallery tiles and any element with `data-phi=""`. In the cloned page those elements lose their text and pixels, scroll containers keep their scroll offsets, media become flat grey boxes, and the final image gets a 16 pixel mosaic over each of their boxes. A new element that shows a slide label, folder name, file name or any text a person typed outside those defaults needs `data-phi=""`, or it will be readable in the screenshot. Feedback is stored as `feedback/{tenant}/{id}/feedback.json` and `screenshot.png` in object storage with a `feedback.sent` audit event and no table. It names the matched route id, such as `/shared-reports/$token`, never the URL, because some URLs carry tokens, so the team lists that prefix in the bucket.

## In-app drags go through Pragmatic drag and drop with a custom preview

A native `draggable` table row makes Chrome snapshot the row's box with the header and sidebar painted over it, so the drag picture shows half the page. Use `@atlaskit/pragmatic-drag-and-drop` as ADR 0149 (command palette, drag and drop and hotkey registry) says, and draw a small preview with `setCustomNativeDragPreview`, as `apps/web/src/screens/project/slide-drag.ts` does. Playwright's `dragTo` still works with it. Source: PROTO-248.

## UI patterns the owner has rejected

Check a new or changed screen against this list before you hand it back, and add to it when the owner rejects something new.

- No coloured stripe on the side of a card, row or panel.
- No table, toolbar or filter styled for one page. Use `TableCard` and the shared filter controls.
- No skeleton whose size or shape differs from the content that replaces it, and no page that loads with an empty table or nothing.
- No footer that sits in the middle of the page, and no text, list or button that is cut off or overlaps.
- No crammed dropdown rows, and no arrow pressed against the border of a select.
- No long row of action buttons on a table row. Keep the main one and put the rest in a three-dot menu.
- No button that waits silently for the server. Show the result at once and save in the background, or show a spinner.
- No layout invented for one screen when a similar screen already has one, such as a vertical step rail in Edit task.

Source: the owner's reviews from 2026-12-02 to 2026-12-18.

## Every list table sits in a TableCard

`TableCard` in `packages/ui/src/components/table-card.tsx` is the one frame for list tables, as Gemini 4 Carbon advised and the AI runs page already looked. One bordered `bg-surf-panel` card holds an optional title row (`title`, `sub`, `end`), the toolbar (`toolbar`, inside the card above a keyline), the edge to edge table with 14 px outer cell padding, and one footer (`footer`) with counts on the left and totals or Show more on the right. Loading is `SkeletonTableRows` and empty is `TableEmpty`, both inside `TableBody` so the header stays. `fill` makes the card take the rest of the page and scroll its rows under a sticky header, so tests that measure the scroller read `[data-slot="table-container"]` inside it. Stacked admin tables use the titled card, and `Zone` stays for forms, settings and stats. The card clips with `overflow-clip`, not `overflow-hidden`, so a virtualised table still finds the page as its scroll parent. Source: PILOT-088.

## Typecheck apps/web with npm run typecheck

`apps/web/tsconfig.json` holds only project references and an empty `files` list, so `tsc --noEmit -p .` passes without reading a single source file. A missing import shipped past it once and crashed the admin Security section while it loaded. Run `npm run typecheck`, which checks `tsconfig.src.json`, `tsconfig.test.json` and `tsconfig.node.json`. Source: PILOT-089.
