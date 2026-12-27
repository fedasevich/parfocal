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

## Added while building the server

- `getTaskCount`, `listTaskCountMarks`, `getCountedCell`, `listCountEdits`, `getTaskCountTable` and `downloadTaskCountTable` take `?user_id=` to read another person's own count. Before everyone on the slide has submitted it answers 403 `other-count-hidden`. A reader who has no count and names nobody gets 409 `counts-still-open` while counts are open, and 400 `name-a-person` after that. `getTaskCount` instead answers with `user_id` null and the start values.
- `TaskCountState` also has `result_set_id`, `user_id` and `people` (`{user_id, submitted_at}`). `can_change` is false once submitted and for anyone not assigned. `can_lock` says that the reader may reopen.
- `GET "/inside"`, `listCellsInside`, answers `{cells: number[] | null}`, the model's cells inside `only_inside`, null for the whole slide. An edit has its own `inside`.
- `PATCH "/edits/{edit_id}"`, `changeCountEdit`, takes `{state}`. A cell that another edit already hides gives 409 `cell-already-edited`.
- Marks and edits do not raise the revision. Only `/rules` checks it.
- Writing to a submitted count gives 409 `count-submitted`. Writing without being assigned gives 403 `not-assigned`.
- `POST "/reopen"` takes `?user_id=` for an own count. Without it, the owner's own count is opened.
- `table.csv` of an own count holds one set of rows per person once everyone has submitted.
- `CountAgreement` is `{people, mean_share, lowest_share, highest_share, pairs}`. A pair is `{first_user_id, second_user_id, all, doubtful}`, each `{cells, same_share, kappa, kappa_cells}`. A shared count answers 409 `count-is-shared`.
- `ReviewTask.count` also has `started`. `TaskChange.count` is `{way?, cutoff?, undefined?}`, 409 `count-started` once anyone has counted. Changing the kind to or from `count` gives 409 `count-kind-fixed`.
- `MyTask`, `AssignedTask` and `TeamTask` have `kind`. `TaskStatus` has `submitted`, for a counting task that everyone has submitted, because it has no sign-off.
- `GET /api/result-sets/{id}/stain/finished-counts`, `listFinishedCounts`, lists the submitted counts of a result set with their numbers, for the plain viewer. It is empty while the reader has an open own count on that slide.
- `CellStainState.count_hidden` is true in the old result set route during that time, and the old marks and tables answer 403 `other-count-hidden`. The old routes that change or lock a count answer 409 `counting-moved-to-tasks`.
- `can_measure`, on `TaskCountState` and on `CellStainState`, says that the reader may ask for the stain measurement. On the old route `can_change` and `can_lock` are always false.
- A task with `way` `own` always answers `blinded: true`, whatever the draft said, so other people's comments and drawings stay hidden while they count.
- The darkness of a new or reshaped cell is measured once, after the count is submitted, because every measurement downloads the whole slide. `darkness` is null until then. The state that the person chose counts at once.
- A table, a mark, an edit or a submission before the stain is measured answers 404 `stain-not-measured`. Submitting as not countable needs no measurement.
- The generic submit, reopen, sign-off and report link routes of a task answer 409 `counting-task`, and review routes answer 409 `not-a-review-task`. A count route on another kind of task answers 409 `not-a-count-task`.
- Reopening a count that is not submitted answers 409 `count-not-submitted`. Reopening one count of an own slide hides everyone's counts again until all have submitted.
- An outline has 3 to 400 corners and spans at most 2000 pixels. A count holds at most 1000 edits, 409 `too-many-count-edits`, and a merge joins 2 to 20 cells. A crossing outline answers 400 `invalid-shape`.
- When the last person has submitted the last slide, the creator gets one `counts-submitted` notification with `payload.title`. It holds no number and comes once per task, also after a reopening.
