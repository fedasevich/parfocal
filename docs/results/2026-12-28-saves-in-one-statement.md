# Result: large saves send a fixed number of statements and take 4 to 10 times less local time

- Date: 2026-12-28
- Backlog: PILOT-200 (saving many things at once takes one statement, not one per thing)
- Kind: local benchmark
- Commit: 41b3ca4c (saves) and 40b219c1 (indexes), compared with 17823f03
- Environment: the local Compose PostgreSQL on a MacBook shared with a second agent, no added delay per statement
- Data: synthetic rows made by the tests, and a 200,000 row table set over 20 tenants for the indexes

## Question

Does each save send a number of statements that does not grow with the objects, how much faster is a save of 100 objects, and which of the suggested indexes gain anything?

## Method

`apps/api/tests/test_saves_statements.py` sends each save with 1, 10 and 100 objects and reads the statement count from the `server-timing` header. The time is that of the whole request with 100 objects in the test client, the median of 3 rounds that alternated the old and the new code. The repository has no way to add a delay per statement, so nothing here is measured with the 12 ms round trip of the deployed database.

For the indexes a copy of the test database got 200,000 rows in each of `review_decisions`, `review_edits`, `annotations`, `result_sets`, `jobs`, `model_runs` and `threads`. Each query ran 8 times as `parfocal_app` with the tenant set, under `EXPLAIN (ANALYZE, BUFFERS)`, without and then with all five indexes. The first run is left out of the median.

## Results

### Saves

Statements for 1, 10 and 100 objects, and the time for 100. The first object of a test can send up to 2 statements more than the tenth because it also signs the person in.

| Save | Statements before | After | Time before, ms | After, ms |
|---|---|---|---|---|
| Shared layer, new copies of AI objects | 18, 63, 513 | 19, 19, 19 | 217 | 24 |
| Shared layer, changed copies | 17, 53, 413 | 18, 18, 18 | 173 | 17 |
| Recount after "counts as" changes, with retypes | 23, 50, 320 | 25, 25, 25 | 138 | 17 |
| Batch of decisions | 19, 19, 19 | 19, 19, 19 | 43 | 37 |
| Batch clear of decisions with a new class | 17, 35, 215 | 18, 18, 18 | 83 | 16 |
| Final layer, per slide | 26, 62, 422 | 26, 26, 26 | 181 | 40 |
| Slide order of a folder | 16, 23, 113 | 17, 15, 15 | 40 | 10 |
| Folder deletion, per slide | 17, 24, 114 | 17, 15, 15 | 46 | 9 |
| Folder order | 8, 15, 105 | 8, 6, 6 | 33 | 5 |
| Model runs, per slide | 15, 69, 609 | 14, 14, 14 | 236 | 93 |

The batch of decisions was already one statement per step. A batch of 5,000 changes on the shared layer, the most the API takes, saves and saves again in at most 30 statements each.

The parts added and removed beside an AI batch still go one by one, because the API takes at most 26 of each. The recount of the queue decisions stays a loop over the 5 certainty answers.

### Indexes

Median time and buffers read or hit.

| Query | Without | With | Decision |
|---|---|---|---|
| Decisions of a person in the last week (Home) | 1.87 ms, 4,660 | 0.42 ms, 88 | `review_decisions (user_id, updated_at)` added |
| Newest decision, edit or drawn object of a person (Home) | 7.92 ms, 13,524 | 2.78 ms, 3,047 | gain of the three person indexes together |
| Newest edit of a person | 1.81 ms, 3,855 | 0.02 ms, 4 | `review_edits (user_id, updated_at)` added |
| Objects a person drew | 2.68 ms, 5,009 | 0.75 ms, 1,013 | `annotations (created_by_user_id)` added |
| Ten runs read back with their result sets | 2.61 ms, 4,342 | 0.08 ms, 117 | `result_sets (job_id)` added |
| All 2,000 runs of a project | 8.02 ms, 14,289 | 6.62 ms, 18,024 | no clear gain by itself |
| Threads of one layer of one slide | 0.15 ms, 205 | 0.03 ms, 13 | `threads (slide_id)` left out |
| Threads of ten slides | 0.88 ms, 276 | 0.44 ms, 84 | `threads (slide_id)` left out |

`threads (slide_id)` saves a tenth of a millisecond on deleting a painted map and moving slides, which are rare. The other thread reads name the project or the task and already have an index.

## Threats to validity

The data is uniform, with 1,000 rows per person, and the gains grow with the size of a tenant rather than of the whole table. The times of the saves are from a busy machine. The migration builds each index with `CREATE INDEX CONCURRENTLY IF NOT EXISTS`, so a build that fails half way leaves an invalid index that has to be dropped by hand before it is run again.

## Changed in review

The indexes are built in one transaction, as every earlier index of the project is, because a failed `CREATE INDEX CONCURRENTLY` leaves an invalid index that `IF NOT EXISTS` then skips. A table with much more data would need the slower way again. The final layers are written in parts of 50 slides, so that a large task does not send all its outlines in one statement. A task of 100 slides sends one statement more for it than in the table above.
