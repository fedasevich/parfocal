# Contract of the counting task

Working contract between the server and the screen for ADR 0463 (counting is its own kind of task). The generated client replaces it once the server is in.

## Task

- `TaskKind.COUNT = "count"`. `TaskDraft.count: {way: "together" | "own", cutoff: number = 0.2, undefined: number = 0.03} | null`, required for `count` and refused for other kinds. `ReviewTask.count` returns the same.
- A count task needs a finished result set for every slide, as a review task does. `only_inside` is allowed.

## Count of a task, prefix `/api/review-tasks/{task_id}/slides/{slide_id}/count`

| Method and path | Operation | Meaning |
|---|---|---|
| `GET ""` | `getTaskCount` | `CellStainState` plus `way`, `submitted_at`, `submitted_by`, `waiting_for` (people who have not submitted), `inside` (region names) |
| `POST "/measure"` | `measureTaskCount` | asks for the stain values, as `measureCellStain` |
| `PUT "/rules"` | `changeTaskCount` | `StainCountChange`, 409 `stain-count-changed` when stale |
| `GET "/marks"` | `listTaskCountMarks` | `AllStainMarks` |
| `PUT "/marks"` | `changeTaskCountMarks` | `StainMarkChanges`, answers what was there before |
| `GET "/cells/{cell}"` | `getCountedCell` | `{cell, mark, marked_by, marked_at}`, null when the cutoff decides |
| `GET "/edits"` | `listCountEdits` | `[{id, kind: "add" or "merge" or "reshape", outline: number[], hides: number[], state: "positive" or "negative", darkness: number or null, by, at}]` |
| `POST "/edits"` | `addCountEdit` | makes one, returns it |
| `DELETE "/edits/{edit_id}"` | `removeCountEdit` | undoes one |
| `POST "/submit"`, `POST "/reopen"` | `submitTaskCount`, `reopenTaskCount` | lock and open again. Submit takes `{not_countable: string or null}`, and `getTaskCount` returns it |
| `GET "/table"`, `GET "/table.csv"` | `getTaskCountTable`, `downloadTaskCountTable` | `StainTable`, whole row counts only cells inside `inside`, with `share_low` and `share_high` |
| `GET "/agreement"` | `getCountAgreement` | only for `own` and once `waiting_for` is empty, else 409 `counts-still-open` |

The browser reads the stain values from the existing `/api/result-sets/{id}/stain/cells`.
