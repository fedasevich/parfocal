# Agent workflow

The procedures [AGENTS.md](../../AGENTS.md) points to. Read a section only when you do that thing. The cost numbers behind these rules are in [ADR 0136](../adr/0136-lean-agent-workflow.md) (a lean agent workflow).

## Reading the big docs

`docs/BACKLOG.md` (about 840 KB) and `docs/log.md` (about 1.2 MB) are never read whole. A hook in `.claude/settings.json` blocks `cat`, `head`, `tail`, `less` and wide `sed` ranges on them.

| Need | Command |
|---|---|
| What is going on | `python3 scripts/board.py brief` |
| A task with its refs, trees, docs and log | `python3 scripts/board.py show ID` |
| Find a task | `python3 scripts/board.py find WORDS` or `grep -n` |
| Lessons for a topic, without opening a knowledge file | `python3 scripts/board.py know WORDS` |
| Recent work | `python3 scripts/board.py recent 10` |
| Free tasks | `python3 scripts/board.py ready [--epic X]` |
| Tasks and ticks in total, per milestone gate and per epic | `python3 scripts/board.py counts` |
| Log a finished task | `python3 scripts/board.py note "ID (name) ..."` |
| Tick a task | `python3 scripts/board.py tick ID` |

`board.py show ID` also lists up to four knowledge lessons whose heading matches the task title. Before this, almost no agent opened a topic knowledge file, because tasks rarely link one. The same hook refuses whole reads of any `docs/results/*.md` over 20 KB. Read its first 60 lines, `grep -n` for the finding and read only that part.

## Output budget

Every word written is paid for again by every later reader.

| What | Limit |
|---|---|
| Log entry | 1 to 3 sentences: what, where, anything surprising. Detail goes in the commit body or a knowledge file |
| Claim note | One sentence |
| Hand-back from a subagent | Only: done or not, commit, what is left, questions |
| Chat report to the owner | At most 10 lines plus questions |
| ADR | About one page. Options as a short table |
| `docs/decisions.md` item | Two sentences of context, one line per option |
| README "Where we are now" | At most 15 lines. "Next up" at most 8 one-line items |
| Knowledge entry | A heading and 2 to 5 lines |

Name a group of tasks by its epic or purpose ("the PROTO screen tasks") instead of listing every ID.

## Subagents

- One task per fresh subagent, using `.claude/agents/task-runner.md`. Pass a different model when the table below says so. Never fork the main session for task work, because a fork carries its whole context.
- One task agent alive at a time since the owner moved to the Pro plan (2026-11-30). Short read-only Haiku reviews may run two at once.
- Keep turns few by batching, and let the agent finish its task, across a 5-hour reset if needed. The owner prefers one agent finishing over leftovers split into new tasks (2026-11-24). An agent hands back unfinished, naming the next step in the hand-back, only when something outside its reach blocks it.
- An agent sends independent reads and searches as several tool calls in one message. In the sessions of 2026-11-19 to 2026-11-23, 85% of subagent turns made a single call, and every turn re-reads the whole context.
- Keep absolute paths out of a brief. An agent that copies one into `cd path && ...` is refused by the worktree guard, which happened 126 times in those sessions.
- The main session only picks tasks, spawns, relays questions and merges. End it after one epic or about three tasks and start fresh.

| Work | Model |
|---|---|
| Routine UI, routine backend, tests for existing code | Sonnet, medium effort, the task-runner default |
| ADRs, research checks, UI or backend design, security, tricky bugs | Opus |
| Board moves, index rows, log lines, simple doc edits | Haiku |
| Second opinion | Gemini 4 Carbon through agy, as the next section says |

## Carbon as advisor

Since 2026-12-03 any agent may ask Gemini 4 Carbon, Google's strongest model, for advice through the `agy` CLI (Google Antigravity), and decides itself when that is worth it. Carbon spends the owner's Antigravity quota, not the Claude plan, and it is a different model family, so it catches what a Claude agent misses.

- Ask before an ADR or any other choice that is costly to undo.
- Ask when a bug survived two fixes, or a result looks wrong and you cannot say why.
- Ask when the change touches security, tenancy, auth or data loss.
- Ask a technical question you would otherwise put in `docs/decisions.md`. Product choices still go to the owner.
- Ask before handing back design-heavy work you want checked.

Do not ask for routine edits, for anything a test or a doc answers, or every turn. Ask at most twice per task.

Never put PHI, secrets, tokens, production data or `.env` contents in the prompt, because it goes to Google. Send the question, the relevant code or diff, and what you already ruled out.

Run it from the repository root. Check the quota first and skip the call when the Gemini group has less than 15% left:

```bash
agy usage
PROMPT=$(cat <<'AGY_PROMPT_EOF'
This is a read-only consultation. Answer directly in your reply. Do not write an implementation plan, create files or ask for approval.

<question, context, code or diff>
AGY_PROMPT_EOF
) && agy -p "$PROMPT" --model gemini-4-carbon-high --mode plan --dangerously-skip-permissions --output-format text --print-timeout 600s
```

Keep the first line of the prompt, because without it Carbon answers plan mode with a plan and a request for approval. Use `gemini-4-carbon-medium` for a narrower question. Never pick a Claude model in agy, because its third-party limit is too small (owner, 2026-12-10). In Claude Code the `agy` subagent runs the same steps and checks the quota itself. Carbon's answer is advice, not a decision. When it changes what you do, say so in the task's log line.

Google's Antigravity terms allow only the official `agy` command, run headless or called as a tool. Never reuse its sign-in token, never put it behind an API for another tool, and read the quota only with `agy usage`. Run one agy task at a time, because one user running several agents through agy was suspended in November 2026. Stop and tell the owner if agy ever shows a terms or account warning.

## Plan usage limits

The owner's Claude plan is Pro since 2026-11-30, with a 5-hour and a weekly limit, and one turn with a large context can use about half a percent of the 5-hour limit. `scripts/guard_usage.py` runs as a hook in this project after every prompt and tool call and reads `~/.claude/usage/latest.json`.

- The desktop app runs no status line, so the hook records a reading itself whenever an agent calls `mcp__ccd_session_mgmt__get_usage`. When the reading is over 5 minutes old, or 2 minutes once usage passes 70%, the hook asks for that call. A CLI session's status line still records readings too. A reading whose window has reset counts as 0%.
- Run `python3 scripts/guard_usage.py` before spawning an agent or starting a long task to see both limits and any override.
- At 70% the hook asks for cheap actions. At 85% finish the current step, start no new task and write the next step down.
- At 92% of the 5-hour limit, with the weekly limit below 92%, the task pauses instead of stopping, so one big task can use the end of one window and the start of the next. A subagent commits its work in progress on its own branch and hands back with the first line `PAUSED for usage until HH:MM` and the next step. The main session runs `python3 scripts/guard_usage.py wait` in the background, which exits a minute after the reset, ends its turn, and when the wait exits calls `get_usage` and goes on, resuming a paused agent with SendMessage so it keeps its context. Waiting costs no usage.
- At 92% of the weekly limit stop, because no wait helps: note where you stopped with `board.py note`, commit and push only green work, tell the owner and end the turn.
- Only the owner turns on the override, by typing `! python3 scripts/guard_usage.py override [hours]` in the prompt. Without a number of hours it lasts until the 5-hour window resets, and `off` ends it. A hook blocks agents from running it or writing the override file, so never try to get around that. The override file lives in the main checkout's `.claude/`, so `guard_usage.py` inside an agent's worktree always prints "No override". Agents in a run with the override on check usage with `cd <main checkout> && python3 scripts/guard_usage.py`, and the lead's prompt says so.

An agent must not judge its own size with `get_usage`, because the "context" part shows the lead's session. Two agents stopped half way on 2026-12-25 for this reason. Say so in the brief and give a limit in tool calls instead.

## Picking the next task

Take the first ready task that passes, in this order:

1. A task that closes an epic or a milestone.
2. An open task that such a task depends on.
3. Else the highest "unblocks" count from `board.py ready --agent-only`, the smaller `Size` winning a tie.

The annotation path and the evaluation tasks that used to come first are done. OPS-005 (continuous deployment), SKEL-009 (CI deploys main to production) and PILOT-004 (pilot data onboarding) are on hold until the owner resumes them. Releases are still tagged and deployed by hand, which needs no question.

`Idea:` tasks and tasks marked `(moved)` or `(dropped)` stay in the backlog but are filtered out: `board.py counts`, `brief` and `ready` leave them out of every total, `ready --ideas` lists them, and the board shows them only with "Show ideas" ticked. The owner picks an idea before an agent builds it. At most one task that adds a migration runs at a time.

## Parallel runs

The way the owner runs a batch of tasks, used for the overnight run of 2026-11-02 (51 tasks) and after. When the owner says "run N tasks" or "use the limit until the reset", follow this without asking.

How many agents and which model:

- Routine frontend and backend tasks go to Sonnet, design-heavy UI or backend tasks to Opus with medium effort, and small mechanical follow-ups, such as applying an answered decision to one file, go to Sonnet.
- One agent at a time on the Pro plan (owner, 2026-11-30). When the owner asks to use up a limit, run two at once until the window the owner names reaches 92%, and go back to one as soon as the 5-hour usage passes 60%. A run of tasks spans 5-hour windows by the pause in [Plan usage limits](#plan-usage-limits) rather than by more agents.
- In such a run prefer tasks that close an epic or a milestone: run `board.py counts` and pick the last open tasks of the nearest complete epics.
- Remove finished worktrees. A merged agent worktree is dead weight of 1 to 3 GB, and deleting many at once makes WebStorm and fseventsd use several cores, so prune after every push rather than in one big batch. Pause the agents' test runs while a large cleanup runs. Branches stay, so a removed worktree can be recreated with `git worktree add`.
- At most one task that adds a migration runs at a time. Never run two tasks that touch the same screen or fake API store, such as the bell and mentions, at once. Hold the second until the first merges.
- Pick tasks by [Picking the next task](#picking-the-next-task), quick wins and high "unblocks" counts first.
- Do a follow-up in the same agent or the very next one (owner, 2026-11-15). When a hand-back leaves a small gap, send it back to that agent with SendMessage while it still holds the context. When the gap becomes a new backlog task, give it to the next agent the lead starts, ahead of the usual order.

Stopping:

- When the owner names a stop time, such as "stop by 2 am" so the next 5-hour window starts when they need it, start no new agent that cannot finish before it, merge what hands back, push and stop.
- Otherwise follow [Plan usage limits](#plan-usage-limits). The lead starts no new agent past 70%. A task already running pauses at 92% and goes on after the reset, and the lead starts the next task only in the new window.

The lead worktree and its scripts, in `scripts/lead/`:

- All merges, notes, ticks and pushes happen in one detached lead worktree at `../parfocal-wt/lead`, which `env.sh` creates on first use. The main checkout only fast-forwards, so another session's uncommitted files there stay safe.
- `claim.sh ID...` claims in the lead and commits without pushing.
- Each agent runs with `isolation: "worktree"` and commits only on its own branch.
- `merge.sh ID BRANCH "log text" [review note]`:
  - It merges the branch, numbers any `XXXX-*.md` ADR, runs `pnpm install` and `pnpm -s verify`, writes the note and ticks the task. With a fourth argument it moves the task to review with that note instead.
  - It commits, removes the agent's worktree and branch, and prints `MERGED-OK`.
  - It stops with `MERGE CONFLICT` or `VERIFY FAILED` and leaves the fix to the lead.
- `push.sh` pushes. `merge.sh` calls it after every third merge, so CI runs in batches and failure emails stay few. Run `push.sh` before ending a run.

The agent prompt always says:

- Read the task with `board.py show ID` and only the docs it lists. Grep for what already exists and build on it.
- Run `pnpm install` first, and `uv sync` when Python is touched.
- Build the tests that the "Done when" line names, compare screens by number, and open one final image of every screen you changed.
- Name new ADRs `docs/adr/XXXX-short-title.md`, with a `# XXXX. Title` line and the `- Date:`, `- Status:`, `- Deciders:` and `- Backlog:` lines.
- Do not edit `docs/BACKLOG.md`, `docs/log.md`, `docs/decisions.md`, `docs/board/` or READMEs (except the results index). Do not claim, note, tick or push.
- Never use the word "verdict", and write no code comments.
- Use a distinct `PARFOCAL_E2E_PORT` from 5190 to 5199 and stop the dev server before finishing.
- Run `bash scripts/verify-changed.sh 2>&1 | tail -40` at most three times, fixing the cause between runs, and also run the browser specs the task touched. Hand back a run that still fails with its output. The lead's merge and CI run the full `pnpm -s verify`.
- Commit as `feat(ID): ...` and hand back in at most 10 lines with a log line.

What the lead does with a hand-back:

- If the "Done when" line is met, tick. If only CI or a deploy is missing, move the task to review or blocked with a note naming the wait.
- A real product choice goes into `docs/decisions.md` with a recommended option.
- Watch `main`'s CI between merges with `bash scripts/lead/ci.sh`, which prints every workflow of the pushed head and the last finished `ci` run, and fix a red run before starting more agents. On 2026-12-13 every push to `main` still cancelled the `ci` run in progress (runs for b893d935, c8c901aa and cd962fc2 each ended cancelled), so push only after the running run ends, and the docs checks are a job under `ci-ok`. `scripts/lead/push.sh` does not wait, and a second push during one run still replaces a queued run, so push once per finished `ci` run: when `ci.sh` prints `WAIT ci`, wait before the next push.
- Before `merge.sh`, merge `origin/main` into the agent's branch in its worktree, resolve `docs/log.md`, `docs/results/README.md` and `docs/adr/README.md` by keeping both sides, and commit `chore(ID): Merge main`. Parallel branches always collide there.
- Agents that number their own ADR or decision collide. Before merging, check the number against `main`, renumber the file, its title line, the index row and every link, and keep the index in order.
- Agents name a new ADR `XXXX-*.md`, and `scripts/lead/number_adrs.py` numbers it at merge. It also rewrites links outside `docs/`, such as `perf-budgets.json` and package READMEs, so stage every file it touches, not only `docs/`. On 2026-11-15 an unstaged budgets file sent main red.
- Merge the lead's HEAD into an agent's branch, not `origin/main`, when the lead is ahead, or the same conflicts come back at the lead merge.
- Timing tests flake when five agents share the Mac: the sidecar open check in `tile-index.test.ts` and the quadratic matching checks in ingest failed on most merges of 2026-11-15 and passed alone. Rerun the one failing test alone, then finish the merge, and TEST-043 (the sidecar open check does not depend on machine load) replaces the wall time.
- A locked Mac screen makes Chrome report every tab hidden, so headed checks that need a visible tab wait for the owner, while GPU timings still run.
- `scripts/lead/ship.sh COMMIT` is the release check. `scripts/lead/affected.py` picks at most 30 browser files, by the test IDs of the changed components, and at most 30 database files, by the changed modules they import. Changed tests always run. Checks run side by side with four workers each, and it stops below 12 GB of free disk space. A part that passed is not repeated for the same changes when a run is started again after a fix. `--check-only` skips the release. The real server tests and the full suite run in CI, so look at `ci.sh` after each release.
- `verify-changed.sh` checks only the changed packages, so a night of green branches can still leave `main` red. Check `ci.sh` after each push, and when `ci` fails give the fix to one agent before anything else.
- Push the lead before briefing a lane's next task. Agent worktrees branch from `origin/main`, and on 2026-11-25 PROTO-181 started without the PROTO-180 work it needed and had to merge main itself.
- Never pipe `merge.sh` through `tail` into `push.sh`, because the pipe hides a failed verify. On 2026-11-25 that pushed a 1202 line `slide-stage.tsx` past the file length guard. Push only after `grep -q MERGED-OK` on its saved output.
- Resolve a `.po` catalog conflict by regenerating with `pnpm -s i18n:extract` in `apps/web`, not by hand. A hand merge on 2026-11-25 left one entry inside another.
- Briefs say never to quit Docker and never to run another agent's scratchpad scripts. Both happened on 2026-11-25 and stopped another agent's tests.
- A generated file that a test compares byte for byte, such as the web permission matrix, must be in biome's `files.includes` exclusions, or the formatter rewraps it on commit and the test fails at the lead's merge (EXP-023, 2026-11-26).
- Commit the lead's own `board.py note` lines before `merge.sh`, which stops with MERGE CONFLICT when the lead has uncommitted changes, as on 2026-11-30.
- A new guarded route's permission matrix and isolation suite entries need a task or object of their own in the shared test world, because the matrix runs every operation for every seat against one world and another route can change shared rows first. On 2026-12-13 removeTaskSlide removed a slide that reorderTaskSlides then had to list, and main failed with 400 until the reorder got its own task.
- Cut the release right after a code merge, so the main `ci` run you watch is the release commit's, because every later push cancels the running one. Hold log commits until that run ends.
- A push to main that changes only `docs/` skips the code jobs, so it cannot be the second green run a CI repair needs. Rerun every job of the green run with `gh run rerun RUN` instead.
- When the run ends, consolidate the docs memory ([Consolidation](#consolidation)), push and only then report. The README went three weeks without it once, while the board more than tripled its ticks.

## Runs from OpenCode

Used since 2026-12-03 for the ADAPT tasks of [ADR 0450](../adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders), when the owner pays per token and an agent can be cut off at any time.

- The lead makes the worktree with the `worktree_create` tool, switches it to a branch `agent/<id>` from the lead's HEAD, and claims the task with `board.py claim ID --branch agent/<id> --note` naming the worktree path.
- The agent is a `general` subagent on the model the owner names, such as `anthropic/claude-opus-5-5#medium`. Its session starts in the main checkout, so the brief gives the worktree path and says every command and file edit happens there.
- The agent commits a checkpoint after each finished step, `chore(ID): Checkpoint, what is done`, with the next steps in the body and `--no-verify` allowed. When the task is done it squashes them into one commit that passes the hooks.
- A cut-off agent loses nothing: the next agent gets the same brief plus "continue from `git log` on the branch". The claim note in `docs/board/active/` tells a new lead where the work is.
- Merging, ticking and pushing stay with `scripts/lead/merge.sh` and `push.sh`.

## Tasks in review

Review is for what only the owner can give. A task "waiting for a green CI run on `main`" is ticked by the next session that sees a green `ci` run on `main` after the task's commit, with no owner step. A task waiting on another task goes back to waiting with a claim note naming it. Only a real choice goes to `docs/decisions.md`.

## Checks and output

- While working, run only the test file you touch. Before committing, run `bash scripts/verify-changed.sh 2>&1 | tail -40`, which lints the changed files and runs typecheck and tests only for the changed packages and their dependents. Run it at most three times per task. `scripts/guard_checks.py` pauses the fourth verify and the eleventh Playwright run of an agent once, and then every third verify and every tenth Playwright run, and the same command sent again runs. Leave the full `pnpm -s verify` to the lead's merge and CI.
- In a worktree agent, use one plain command per Bash call and never start it with `cd`, because the shell already starts in the worktree. Put anything with a heredoc, loop, `$(...)`, `;` chain or `sed -i` in a scratchpad script and run it as `bash path`, and change files with Write or Edit, because the harness refuses compound commands there.
- To wait for background work, use a Bash `until` loop or load Monitor with ToolSearch first. Never `sleep`. The tool name is `Bash`, capitalised.
- Commit headers are at most 100 characters, or commitlint fails the commit. `lefthook.yml` prints only failures, so a clean commit is quiet.
- The owner's user settings set `autoCompactWindow` to 500000, so a session compacts as it nears 500k tokens. A long lead run keeps its state in the run plan and heartbeat, so compaction loses nothing.
- The app is English only for now, by owner order on 2026-12-08. Run `pnpm -s i18n:extract` so the catalogs stay in step, but never write Czech or other translations and never list untranslated strings as open work.
- Pipe long output through `tail`, `head -50` or `grep`. Never print whole generated files, lockfiles or full diffs. Use `git diff --stat` first.
- Before ticking a task that changes `workers/ml` or a model graph, the lead runs `pnpm --filter @parfocal/ml test:accuracy` on the owner's Mac, one such run at a time because of the Mac's memory. It runs every `workers/ml` test, the `weights` ones included, with `PARFOCAL_REQUIRE_WEIGHTS=1`, so a missing weight, ONNX graph, dataset or POC cache fails instead of skipping. CI has none of these files, so this run is the only check of the accuracy numbers. Source: TEST-028 (model accuracy tests that cannot be skipped unseen).

## Screenshots

An image costs a lot and stays in context for every later turn, so take few screenshots. Still look at the finished screen once. In December 2026, 37 of 43 agents that edited screens opened no image, and the owner then found cut-off footers, crammed dropdowns and skeletons that did not match the page.

- Read the code and the Storybook stories to know what a screen should show. Don't screenshot to find out.
- Compare by number: `pnpm --filter @parfocal/web shot APP_URL out.png --against URL_OR_PNG` shoots the app at 720 by 450 and compares it with another page or an earlier image, such as the same screen on `main` or a shot taken before the change. It prints the share of pixels that differ and writes a diff image. `--theme dark` shoots the dark theme. Without `--against` it only writes the screenshot.
- While working, look at a screen only when its number is far above what the change explains or jumps after a change.
- Before handing back, open one final image of every screen you changed and check it against [the UI patterns the owner has rejected](frontend-ui.md#ui-patterns-the-owner-has-rejected).
- A hook in `.claude/settings.json` lets each agent open at most 5 images. After that it refuses, and the owner can raise `PARFOCAL_IMAGE_LIMIT` for a session.
- Leave differences of a pixel or two to the owner's review, but fix anything cut off, overlapping, crammed or unlike the same element on other screens.

## Starting and finishing a task

`/start ID` and `/finish ID` in `.claude/commands/` do these steps. By hand:

1. `board.py show ID`, check that "Depends on" is ticked, and read only the ADRs, knowledge files and POC refs it lists.
2. `board.py claim ID --by NAME` and commit the claim file with the first change.
3. Write the code and the tests the "Done when" line names, then run `bash scripts/verify-changed.sh`.
4. `board.py note`, then `board.py tick ID` if "Done when" is fully true, or `board.py move ID review --note "..."` if it waits on the owner.
5. An ADR if a real choice was made, a result file if something was measured, a knowledge entry if a later session would trip on it. Update README "In progress" only if it changed.
6. Stage files by name, commit, push.

When stopping mid-task, leave the claim with a `note:` naming the exact next step and any broken or uncommitted state.

A UI task that adds a screen adds at least one `@real` spec for it in `apps/web/e2e`, as [ADR 0295](../adr/0295-ui-first-on-fakes-then-switch-each-area-to-the-real-api.md) (UI first on fakes, then each area switches) asks. Tag it with `realTags(area.x)` from `e2e/real.ts` and keep it to what the real API will do. Sign in with `signIn`, find IDs through the API with `ok` or `sampleTask` instead of fixed fake IDs, and assert stored state or plain UI states, never faker text or `?scene=` screens. It runs on the fake in the web browser job. When its area is in `switchedAreas`, `pnpm test:e2e:real` also runs it against the stack from `pnpm stack:up`, with `PARFOCAL_PUBLIC_FAKE_API=off`. The switch of an area adds its tag to `switchedAreas`. Source: TEST-026 (core browser specs against the real API).

## Decision records

Write an ADR only when the choice sets a rule that later tasks must follow, such as a contract, a data shape, a policy or a vendor. A choice that stays inside one task gets a log line and, when a later session could trip on it, a knowledge lesson. Thirty ADRs were written on 2026-11-17 alone and the median agent reads none.

Copy `docs/adr/0000-template.md` to the next free number. Status stays `Proposed` until the owner agrees. Never rewrite an accepted record. Write a new one and mark the old one `Superseded by NNNN`. If the ADR changes a backlog task, edit that task in the same change. Add a row to `docs/adr/README.md`.

## Results

Copy `docs/results/_template.md` to `docs/results/YYYY-MM-DD-topic.md`. Record the task, commit, environment and exact method, put raw numbers in tables, keep facts apart from interpretation and compare against the budget or the POC number. Add a row to `docs/results/README.md`. Never invent a number. Write `TODO` and say what would measure it.

A result that lists findings, such as a deployed walkthrough, starts with a findings table inside its first 60 lines: one row per finding with a number, one line of what is wrong, and the task it became or `none`. The lead puts each finding's own text into the task that fixes it, so the fixing agent never needs the whole file.

## The owner's decisions file

`docs/decisions.md` holds only what is open for the owner, short enough to read without scrolling: today's steps, later steps, open questions and what the review column waits for.

- Each question has a numbered heading with a plain title, two sentences of context, options A, B and Other with the recommended one in bold and a few words why, then a blank `Your choice:` line.
- Each owner step names the page or the exact command, what it costs and what it must leave alone.
- When the owner answers, apply each choice, log it, and move the question with a line on what changed to the top of `docs/decisions-answered.md` under that day's heading. Nothing answered stays in `decisions.md`.
- When two branches both add items, keep both and renumber.

## Consolidation

The lead does this at the end of every parallel run, after the last `push.sh` and before the report. `push.sh` prints `CONSOLIDATE DUE` when "Last consolidated" in `docs/README.md` is more than three days old. Also do it when a milestone closes or when the owner asks. `/consolidate` runs it.

1. Read the log since the last consolidation with `board.py recent`.
2. Rewrite "In progress", "Where we are now" and "Next up" from scratch within the output budget. Write no task count by hand in `docs/README.md`, the roadmap or the risks. `board.py counts` prints them, and its per-epic lines say which milestone has started.
3. Move repeated or costly lessons into `docs/knowledge/`, merging into an existing topic file. Give each lesson a `## ` heading that names its subject in plain words, because `board.py show` and `board.py know` match on headings.
4. Update `docs/project/roadmap.md` and `docs/project/risks.md`.
5. Check that ticks and log entries match, that every ADR and result is indexed, that every task, decision and risk the README names still exists and is open, and that no `Proposed` ADR has been overtaken.
6. Resolve or re-file stale `TODO`s, set "Last consolidated" to today and log it.
