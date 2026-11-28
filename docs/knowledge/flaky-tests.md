# Flaky tests

A flaky test fails and then passes on a retry. Fix it at its cause first. Quarantine is the short-term fallback, never a place to leave a test.

## What CI does

- Playwright retries a failed test once in CI (`apps/web` and `packages/ui`). Other configs do not retry, so their failures stay red.
- In CI every Playwright config also writes a JSON report to `test-results/report.json`. After the e2e and browser jobs, `node scripts/flaky.ts extract` keeps only the tests that failed and then passed. They are printed in the job summary and uploaded as the `flaky-*` artifacts for 14 days. The job still passes, but the test is visible and counted.
- The `flaky-report` workflow runs every Monday. It downloads the artifacts of the last seven days of main, writes the report to its summary, checks the quarantine list and opens a GitHub issue with the table.

## Quarantine

1. Open a GitHub issue for the test.
2. Tag the test: `test("name", { tag: "@quarantine" }, async () => {...})`. Every Playwright config skips tests with that tag.
3. Add an entry to `flaky-quarantine.json` with the file, the exact title, the issue link, an expiry date at most 30 days away and the reason.

The guard tests in `scripts/flaky.test.ts` (run by `pnpm test:guards`) fail when an entry has no issue link, no reason, has expired, or does not match a tagged test, and when a tagged test has no entry. An expired entry therefore turns CI red until the test is fixed or the entry is renewed with a reason.

## Causes found so far

Timing and load, never bad logic: a minimap drag read once right after mouse up, an undo spec over its 30 second limit on a runner 1.6 times slower, a latency proxy check, an outline budget and a long-task assertion. Wait on an observable state with `expect.poll` or web-first assertions instead of reading once, and give timing budgets headroom for a slower runner.

A control that goes away on its own needs one step, not two. The undo toast lives 4 seconds, and two display panel tests waited for the toast and then clicked a bare Undo button, which was detached in between on a slow runner (TEST-029, display panel specs click the Undo of the toast they caused). Find the button inside the toast that names what was done and click it in the same locator, so Playwright retries the whole lookup. One step was not enough on a starved runner: the page is busy right after a preset switch and the 4 seconds count from the key press, so the same click was lost on both attempts of one ci run (TEST-036, display panel Undo tests repeat the key gesture when the Undo window is missed). When the control comes from a gesture the test made, wrap the gesture and the click in one `expect(...).toPass()` with a short click timeout, and make sure a repeated gesture leaves the same state to undo.

Before changing a flaky spec, check that its failing run is older than its last fix. On 2026-11-09 the `worklist-live` test and the `auto-region` long task budget each sat in one `flaky-*` artifact, and both runs came before the commits that had already steadied them (54be52fe and 663ab37f), so neither needed a second change.

A test at its limit turns main red on a slow runner even though nothing regressed. On 2026-11-10 the run on commit 71294ded failed on three web tests while every other job passed, with the web jobs taking 33 and 34 minutes against 23 and 25 (TEST-031, web specs at their time limit get room for a slow runner). A test that opens a slide needs 25 seconds for `data-state="ready"` and a test limit of 60 seconds, or 90 when it opens the slide twice. After `page.reload()` wait for the slide again before any other assertion. A test that loads six pages is three tests. A click whose effect must survive a reload needs an assertion on that effect before `page.reload()`, as the pinned strip test in `layout-settings.spec.ts` showed when it reloaded before the switch had changed.

An accessibility failure can look flaky when it is real. The axe fixture scans a route once per worker, after the first test that ends there, and the specs run fully parallel. The floating side panel tab broke a rule only while the panel was hidden, so the fault showed only when the hidden panel test reached the route first (TEST-032, the floating side panel tab is named by what it shows). Run the failing test alone before calling it flaky. The fixture now scans once per route and page state, where the state is the sorted set of visible `data-slot` and `data-testid` names, taken after the pointer is parked and the animations end (TEST-033, the axe scan of a route does not depend on test order). With the old tab label put back, `layout-settings.spec.ts` on one worker passed under the old key and failed under the new one. Two states with the same names can still share one scan, so a fault that shows only in a state no slot or test id marks can still depend on order.

A key press is one shot, so a key sent before the page listens is lost. The flow page adds its Enter listener in an effect after the step text is drawn, and the test pressed Enter as soon as it saw the text (TEST-034, the flow page Enter test presses until the page listens). Put the press and the check in `expect(...).toPass()` and press again only while the old state still shows.

A story address takes one `globals` parameter. With a second `&globals=theme:dark` Storybook keeps only the last one, so the theme applies but `a11y.manual:!true` is lost and the a11y addon runs its own axe pass after render. The small modal spec did that, and its scan threw "Axe is already running" whenever the two met (TEST-035, find why two axe scans fail on a first attempt). Join globals with `;`, as in `globals=theme:dark;a11y.manual:!true`. The colour contrast failure on the sign-up primary button in the same task came from a run older than the fixture's wait for finished animations and its parked pointer, so the scan caught the button between its disabled and enabled colours. It did not come back in the next 30 main runs.

`page.goto` on a story resolves before the story draws. The table Tab order test pressed Tab at once, and on a slow ci runner the first four presses left focus on the body before the table existed (TEST-030, find why the table Tab order test fails on its first ci attempt). Wait for the last element the test needs before the first key press.

A timing budget measured with software rendering counts frames, and the frame cost depends on the runner's CPU. The guided check decision took 51, 103, 140 or 205 ms on hosted runners, and an AMD EPYC 7763 or Intel Xeon 8370C job ran 1.4 times slower than a Xeon 6975P-C job on the same commit (TEST-061, the browser shards of main CI pass twice in a row, [result](../results/2026-11-28-decision-budget-on-hosted-runners.md)). Before changing such a budget, run the spec on several runner jobs per commit and print the CPU model, because one job on a slow class looks like a regression. Read old numbers from the budget step of past runs with `gh run view RUN --job JOB --log`. A workflow file with `on: push` to a throwaway branch runs without a pull request and can check out one commit per matrix job, by full SHA.

A stillness check must outlast the app's own delay. The overview map keeps its corner for 200 ms after the camera stops (`cornerRestMs`), and `stage-parts-overlap.spec.ts` called the stage still after two equal reads 100 ms apart, so it measured the map before it moved back. With 12 repeats on a runner it failed 34 of 48 times. Put the reads and the assertions in one `expect(...).toPass()` with an interval longer than the delay.

An optimistic write needs the refetch of the write before it out of the way. The side panel width was written to the settings cache, each write refetched the settings when it settled, and the answer to the first write put the old width back between two arrow key presses, so the second press started from the old width (`inspector-panel.spec.ts`, expected 320, received 340). `useInspectorLayout` now cancels the running read before it writes the cache and refetches only when no other settings write is running.

A test that takes the browser offline can end on the browser's own error page. A lazy chunk that fails to load fires `vite:preloadError`, and `stale-chunks.ts` answered every such failure with a page reload, which without a connection lands on `ERR_INTERNET_DISCONNECTED`. The guided review test of `issue-pages.spec.ts` then found no Agree button and no Connection is back toast. The error context file of the failed test showed the offline page. The reload now waits for a connection.

Read `test-results/*/error-context.md` first when a web spec fails on a runner. The web config records no trace in CI, and the page snapshot in that file showed the cause of two of these failures at once. To get it, add `--trace retain-on-failure --repeat-each=12 --retries=0` in a temporary workflow and upload `apps/web/test-results`.

A rule that corrects the address must wait for every list its answer depends on. For a read-only person the Comments tab exists only when the slide has comments, and the count read 0 while the thread lists loaded. When the rest of the panel settled first, `tab=comments` was corrected to Objects and the note a notification pointed at never opened (`comment-mention-reach.spec.ts`, 5 of 12 repeats on a runner, red twice on main). `useStageTabCounts` now says when the comment count is known and the correction waits for it.

When a spec fails on both attempts in every run, look for the feature commit before calling it flaky. `context-bar.spec.ts` still expected the class strip in the Smart select bar after PROTO-207 (hide the class chips in the Smart select bar while Typing is on) removed it by design.
