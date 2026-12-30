# Result: almost no copied code, and little of it is dead

- Date: 2026-12-30
- Backlog: follows TEST-066 (the old review screens go)
- Kind: code review
- Commit: 1bdb7f5e
- Environment: Mac, knip 6.59.0, jscpd 5.5.0, vulture on Python 3.14, all run from a scratch folder and not added to the repository
- Data: tracked source files only

## Question

The code grew from about 643,000 to 722,000 lines between 2026-12-24 and 2026-12-30. How much of it is dead or copied, and could be deleted?

## Method

- knip ran twice over the TypeScript workspaces, once with every test and story as an entry point and once on a scratch copy without them. The difference is code that only tests use. Every unused export of the web app and the packages was then looked up by name in all tracked TypeScript files.
- jscpd looked for exact copies of at least 60 tokens and 8 lines, and for functions of similar structure (0.85 and up).
- vulture ran over the Python code with and without tests. Functions with a decorator, such as API routes, were left out, and the larger hits were looked up by name.
- Each of the 513 API operations was searched for in the web app, edge, workers and scripts by its generated client name and by its path.

## Results

| Check | Finding |
|---|---|
| Exact copies, TypeScript app code | 2,011 of 272,086 lines, 0.74% |
| Exact copies, Python app code | 1,235 of 140,335 lines, 0.88% |
| Exact copies, TypeScript tests | 3,714 of 190,841 lines, 1.95% |
| Exact copies, Python tests | 933 of 94,857 lines, 0.98% |
| `packages/ui` exports whose name appears in no other file | 46 names, 488 lines |
| `packages/ui` exports that only stories or tests use | 54 names, 1,562 lines |
| `apps/web` exports whose name appears in no other file | 16 names, 56 lines |
| `apps/web` exports that only tests use (knip, not checked by hand) | 53 names, 443 lines |
| Python functions and classes that only tests use (vulture, larger ones checked) | 61 names, 858 lines |
| `packages/upload-spike`, a finished spike | 1,856 lines, one browser test still names it |
| `workers/ml/spike` | 4,322 lines |
| API operations with no caller found | 122 of 513 |

Vulture also listed 34 Python names (275 lines) with no use at all. Most of the larger ones are false, because workers start them by a name in a string.

## Interpretation

- Copied code is not why the repository is large.
- The safe deletions are about 550 lines: the exports that no other file names.
- The story-only components are a choice, because Storybook is a design source (ADR 0129, the React app and its Storybook are the design source).
- The 122 operations are candidates and not proven dead. The upload calls go through an upload library, and webhooks, service accounts and platform administration are meant for callers outside the web app. Others, such as legal holds, notification mutes and the single disagreement decisions, have an API and no screen that calls it.

## Follow-ups

- TODO: the owner decides what to delete.
