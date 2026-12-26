# Result: the path of a slide from upload to its first AI result, reread

- Date: 2026-12-26
- Backlog: PILOT-132 (the path of a slide from upload to its first AI result is reread)
- Kind: baseline, a code reread with tests that stop a step in the middle
- Commit: read at `5aca5e66`, fixed in the commit that adds this file and the one before it
- Environment: MacBook, local Postgres on port 5432 and local MinIO, no cloud service touched, no GPU run started
- Data: the synthetic fixture slide `synthetic-jpeg.tiff` and made-up result files

## Question

Modal stops containers at any moment and starts the function again with the same input. Is every step from choosing a file to the first AI result safe to stop and safe to run twice, does somebody notice, and does the person see what to do?

## The path, step by step

The columns describe the code after this task. "Before" says what was different.

| Step | Code | State is saved in | What starts the next step | Stopped in the middle | Who notices | What the person sees |
|---|---|---|---|---|---|---|
| Choose a file, open the upload | `create_upload` in `uploads.py`, `engine.ts` in the web app | `uploads` row (`open`) and a multipart upload in storage | The browser | Storage may hold an empty multipart upload with no row. The R2 rule aborts it after 1 day | The R2 lifecycle rule | The file row offers another try |
| Send the parts | `sign_upload_part`, `list_upload_parts` | Parts in storage, `last_activity_at` | The browser | Choosing the same file again goes on from the stored parts | The browser. After 24 idle hours `abort_stale_uploads`, which now runs every 6 hours. Before, nothing ran it in the deployed app | "Connection lost. Trying again" |
| Complete the upload | `complete_upload` | The joined object, then in one transaction the `completed` row and the queued `ingest` job | `enqueue` wakes the `ingest` function | Storage has the whole file and the row is still open. The next try finds the file, checks its size and goes on. Before, it answered "expired in storage, start it again" and the whole file was sent again | The browser retries | Nothing, the retry works |
| Import from a link | `link_fetch.py` | `uploads` row, a source note in storage, the `link-fetch` job | Closing the upload queues `ingest` in the same transaction | The file is fetched again from the start. After the row is closed the rerun ends as done. Before, it ended as failed with "no longer in storage" | The next worker, when the lease ends | Uploading, then the check |
| Check, read, convert, index, thumbnail | `workflow.py`, seven steps | `job_steps.result`, `job_units`, files under the slide's prefix | The next step in the same worker | Done steps and units are kept and the stopped step runs again. A converted slide is converted again when the validate step did not finish | The next worker, when the 60 s lease ends | The step list stands still for up to about a minute |
| Publish the slide | `publish_slide` | Slide row, audit entry and notification in one transaction, after the copy | Waiting result files are queued in the same transaction | The copy is kept when its size is right, and a published upload is not published twice | The next worker | Ready |
| Import a result file | `result_import.py` | Result set, numbers, chunks rows in one transaction with the upload row locked | The set is `ready` | The transaction rolls back and the file is read again | The next worker | Processing |
| Start an AI run | `start_model_runs`, `run_keys.py` | Job, `model_runs` row and importing result set in one transaction | The API spawns the GPU pool | Nothing is stored, or everything is. A second try with the same key returns the first runs | The person | An error line that says a second press pays nothing twice. Before, no message at all |
| Run the model | `nuclei_run_worker.py`, `tumor_map_worker.py`, `lab_model_worker.py` | One `job_units` row per tile, written after the tile file | The next stage in the same worker | Finished tiles are kept, only the tile in work is paid again | The restarted container waits for the lease. Every 6 hours the schedule wakes a pool whose runs wait. Before, nobody did for a run that had started | Running, then going on |
| Write the result | `run_result_set.py`, `tumor_map_job.py` | Numbers, chunk rows and the unit mark in one transaction | Sealing the set as `ready` | Rolled back and written again under the same keys | The next worker | The result appears once |
| Retry, resume or cancel a run | `control_run`, `move` | Job status under a row lock | The API spawns the pool | The transaction holds or not. A second press gets 409 | The person | The new status |
| Delete a slide | `slide_deletion.py` | `deleted_at`, and its waiting and running AI runs are cancelled in the same transaction. Before, a paid run went on | The worker reads the status before each tile | The transaction holds or not | The worker, before the next tile | The slide is gone, and an owner can restore it for 30 days and resume the run |
| Remove the files | `retention.py` | `parfocal_retention_purge()` and the files in one transaction | Nothing in the deployed app starts it | Rolled back, and the next run deletes the rest | Nobody yet, see the open question | Nothing |

## Findings

Each fix has a test in `apps/api/tests/test_slide_path.py` or `apps/api/tests/test_run_path.py` unless another file is named. The tests of 18 fixes were seen red by undoing that one fix and running them again.

### Serious

| Finding | How to repeat | Fix | Test |
|---|---|---|---|
| Two containers had the same worker name. The name was host name and process number, and Modal names every host `modal` (`modal:2` is recorded in [the deployed pool check](2026-11-25-deployed-gpu-pool-and-empty-run-checks.md)). `claimed_by` could not tell a worker that lost its job from the one that took it over, so both wrote and both could pay for GPU time | Claim a job in two containers after the first lease lapsed | The name carries the Modal task and a random part | `test_two_workers_in_containers_with_one_host_name_and_pid_have_two_names` |
| One database error ended the heartbeat for good. The lease then ran out while the worker went on, and a second GPU container could start the same run | Let the first renewal fail | A failed renewal is logged and tried again after at most 5 s | `test_the_heartbeat_outlives_a_database_error` |
| A restarted container gave up before the lease of its stopped self ended. It waited 30 s and the lease is 60 s, so the job stood still until something else woke a worker, up to 6 hours for a check and without an end for a GPU run | Claim, stop, start a new worker at once | An idle worker stays while a lease it saw can still lapse, at most one lease. It leaves as soon as the owner renews | `test_a_restarted_worker_waits_for_the_lease_its_stopped_self_left`, `test_an_idle_worker_leaves_a_job_whose_worker_is_alive` |
| Modal stops a container after 3600 s, also in the middle of a queue. One press may start 200 slides, and the runs left over had no worker | Queue more work than one hour holds | A worker takes no new job after 15 minutes (`ingest`) or 30 minutes (GPU pools) and starts its successor only when jobs wait | `test_a_worker_out_of_time_hands_the_waiting_jobs_on`, `test_a_gpu_container_out_of_time_asks_for_the_next_one`, and tests in `test_modal_app.py` and `test_modal_pool.py` |
| A crash in one run ended the whole GPU container, and the run stayed "running" with nobody to take it | Raise in the model once | The crash is logged, the run waits 30 s and the same container tries again, 3 times at most | `test_a_crashed_gpu_run_is_tried_again_by_the_same_container` |
| A finished upload could not be completed when the answer was lost | Stop the API after storage joined the parts | The API finds the whole file by its size and goes on | `test_a_finished_file_whose_answer_was_lost_is_completed_on_the_next_try` |
| Run a model sent no key, so a press after a half failed start paid for the first run twice, and the failure had no message | Tumor regions start, cells fail, press Run again | Each run of the window keeps its key until the window closes, and the window says what happened | `apps/web/test/start-planned.test.ts` |

### Medium

| Finding | How to repeat | Fix | Test |
|---|---|---|---|
| Deleting a slide left its paid runs going | Start a run, delete the slide | The runs are cancelled and audited | `test_deleting_a_slide_stops_its_paid_runs` |
| A worker that had lost its job could still refuse the upload, which told the person "refused" about a ready slide and deleted a converted slide's served file | Let the successor finish first | A refusal needs the job to be held | `test_a_worker_that_lost_its_job_does_not_refuse_the_upload_of_its_successor` |
| Two workers on one link import queued two checks, and an upload cancelled in the last moment came back | Complete or cancel between the last part and the commit | The row is locked and must still be open | `test_two_workers_on_one_link_import_queue_one_check`, `test_an_upload_cancelled_while_its_link_is_fetched_stays_cancelled` |
| A link import stopped after its file arrived ended as failed and left the source note, which can hold a signed address | Stop before the note is deleted | The rerun deletes the note and ends as done | `test_a_link_import_stopped_after_its_file_arrived_ends_done_on_the_rerun` |
| A link import whose worker stopped three times showed "uploading" for ever | Fail the job with `too-many-claims` | The status reads the job for every upload that is not complete | `test_a_link_import_whose_worker_stopped_three_times_is_failed_not_uploading` |
| Two workers on one result file: the late one wrote over the files and crashed on the row | Let the successor finish during the download | The late one sees the stored set under the lock and ends | `test_two_workers_on_one_result_file_make_one_result_set` |
| The status of an upload whose slide was deleted said "processing", and the page asked every 2 s without an end | Delete the slide with the upload page open | The status is failed with `slide-deleted` and names the way back | `test_the_status_of_a_deleted_slide_ends_instead_of_processing_for_ever` |
| A check stopped three times said only "Parfocal could not take this file in", counted as permanent, and left its file in quarantine | Stop a check three times | The message says to upload again, and the file is dropped after a day | `test_a_check_stopped_three_times_says_what_to_do_and_leaves_no_file` |
| The clean-up of idle uploads never ran in the deployed app | Read `run_events` | It runs in the 6 hourly schedule | `test_the_hourly_event_run_also_sweeps_the_remote_tile_caches` in `test_modal_app.py` |
| In the 6 hourly schedule one failing part stopped all later ones, the study backup included | Raise in the first part | Each part runs, and the function fails at the end with the names of the failed ones | `test_a_scheduled_part_that_fails_does_not_stop_the_later_ones` |
| A dropped connection to storage crashed a step and used one of its 3 tries | Reset one connection | Requests that are safe to repeat are tried 4 times. Starting or completing a multipart upload is not repeated | `packages/py-common/tests/test_object_store_retries.py` |
| A link fetch could run 3600 s, exactly the life of its container, so its "took too long" message could never appear | Compare the two settings | The fetch ends after 2400 s, which with the 900 s of claiming stays under 3600 s | `test_the_longest_link_fetch_ends_before_modal_stops_the_container` |
| A tumor map reported its GPU time only at the end, so a stopped run cost nothing on the AI runs page | Stop a map in the middle | It reports every 20 s, as cell runs do | `workers/ml/tests/test_tumor_map_metering.py` |

### Small, fixed

- Cancelling an upload, or its expiry, also deletes a file storage had already joined.
- A result import stopped after its set was stored deletes the sent file on the rerun.
- 13 failure codes of AI runs now read as a sentence in the jobs tray instead of the bare code.

### Small, not fixed

- `claim` ends an abandoned job in one transaction and closes its result set in the next. A stop between the two leaves the set "importing" under a failed run. A retry of the run repairs it.
- A run that is stopped three times fails even when it made progress each time. The person can retry, and finished tiles are kept.
- One job that needs longer than what is left of the 3600 s is stopped by Modal. It goes on from its last step or tile at the next wake, at the latest after 6 hours.
- No notification is sent for an upload whose check stopped three times. The upload page shows it.
- `download` starts a large file from the beginning after a dropped connection.
- The upload page asks for the status every 2 s while a result file waits for a choice, and the jobs tray every 5 s while a run is paused.
- Closing the tab during an upload gives no warning. Choosing the same file again goes on from the stored parts.
- `inspect` of a slide read in place writes a second "slide published" audit entry when it runs twice.
- `startTumorMap` takes no idempotency key. No screen calls it, the app starts tumor maps through `startModelRuns`.

## Paid paths and their caps

| Path | Cap |
|---|---|
| Everything on Modal | Usage limit $30 a month and spend limit $0, a hard cap ([platform](../knowledge/platform.md)) |
| GPU pools | 0 containers when idle, 2 for each detector pool, 1 for the others, 3600 s per call, less than $5 an hour per pool, checked by `validate_pools` |
| One press | 200 slides, one key per run |
| One run | 3 claims, then `too-many-claims` |
| A chain of containers | A successor starts only when a job waits that no worker holds |
| Lab models | A CPU pool of 1 container |

There is no cap per workspace or per person inside the app.

## Numbers

| Measure | Before | After |
|---|---|---|
| Idle wait of a restarted worker against a 60 s lease | 30 s, the job is missed | 30 s, then up to the end of the lease it saw |
| Longest wait of a stopped GPU run without a person | No limit | 6 hours, and about a minute when Modal restarts the container |
| Longest wait of a job left by a container that ran out of time | 6 hours for `ingest`, no limit for a GPU run | A new container at once |
| Longest link fetch | 3600 s | 2400 s |

These come from the settings and the tests, not from the deployed app. No slow step was timed, and no memory was measured. Reading the code found no file read whole into memory on the way of a slide: downloads, hashes and copies go in chunks of 1 MiB, parts of 16 MiB or copies inside storage. A result file is parsed in the isolated process with a 3072 MiB limit.

## Open question

`python -m parfocal_api.retention` deletes the files of slides that were deleted longer ago than the workspace's own policy allows. Nothing starts it in the deployed app, so files of deleted slides stay in storage. It deletes for good, so this task did not switch it on. TODO: the lead or the owner decides whether it joins the 6 hourly schedule.

## Files read

Whole: `jobs.py`, `ingest.py`, `object_store.py`, `warm_gate.py`, `tumor_maps.py` in `packages/py-common`. `uploads.py`, `slide_ingest.py`, `result_imports.py`, `retention.py`, `stale_uploads.py`, `scheduled_sweeps.py`, `remote_cache_sweep.py`, `slide_deletion.py`, `run_waits.py`, `run_keys.py` in `apps/api`. `workflow.py`, `link_fetch.py`, `remote_inspect.py`, `sending.py`, `settings.py`, `__main__.py` in `workers/ingest`. `modal_app.py` in `workers/deploy`. `modal_pool.py`, `gpu_pool.py`, `run_result_set.py`, `tumor_map_job.py`, `tumor_map_worker.py`, `nuclei_run_worker.py`, `stored_slides.py` in `workers/ml`. `tiles.ts` in `apps/edge`. `engine.ts`, `use-slide-states.ts`, `progress-step.tsx` in `apps/web`.

In part, the functions that start, store or stop something: `project_uploads.py`, `link_imports.py`, `bulk_import.py`, `import_sources.py`, `remote_slides.py`, `source_watches.py`, `model_runs.py` (API and common), `my_jobs.py`, `tumor_maps.py`, `event_delivery.py`, `result_import.py`, `isolation.py`, `parse_jobs.py`, `pyramid.py`, `pyramid_tiff.py`, `conversion.py`, `parse_sandbox.py`, `lab_model_stage.py`, `lab_model_worker.py`, `whole_slide.py`, `gpu_usage.py`, `live-wizard.tsx`, `run-model-window.tsx`, `job-window-screen.tsx`, `model.ts` and `ai-runs-screen.tsx`.

PILOT-133 (the files that the two rereads did not open) read the rest, see the next part. `room.ts` in `apps/edge` was read whole there too. The other edge files are named in [the access reread](2026-12-26-access-code-reread.md).

## Second part: imported results, AI runs and the rest of the screens

- Date: 2026-12-26
- Backlog: PILOT-133 (the files that the two rereads did not open), half A
- Commit: read at `c4028adb`, fixed in `19231459`, `b899b042` and `a6dc68cb`
- Data: made-up result files and a test database with made-up runs, no slide or result of a person

### How the place of an imported object was checked

`workers/ingest/tests/hand_reading.py` reads a result file a second time without the import code. It takes the numbers from the JSON or CSV text, computes area and centre with the shoelace formula, subtracts holes, and counts the pixels of a mask. `test_import_places.py` compares kind, class, count, area and centre of every object with what the import made.

| Format | Cases | Before | After |
|---|---|---|---|
| GeoJSON in level 0 pixels | Holes, a multipolygon, a third coordinate, points, odd class names | Same as by hand | Same |
| Parfocal JSON with no `coordinates` | The same shapes | Same as by hand | Same |
| Parfocal JSON with `level`, `scale` or `offset`, before or after the objects | Scale 4, scale 1.5 with a shift, a shift alone | Wrong place and size, no message | Same as by hand |
| CSV and TSV in pixels, with comma, tab and semicolon | Odd class names, a byte order mark | Same as by hand | Same |
| CSV and TSV with `Centroid X µm` | 0.25 µm across and 0.5 µm down | Micrometres read as pixels, 4 and 2 times too close to the corner | Same as by hand, each axis with its own pixel size |
| Class mask | A ring, touching squares, an object at the edge | Hole filled, outline half a mask pixel too small on each side | Within 1% of the pixel count, the hole stays |
| Instance mask | Objects of 1, 4, 5 and 100 pixels | 100 pixels gave 81, objects of 1 pixel or one pixel wide were lost | Exact for these |

No reader of a slide applies a rotated or mirrored orientation, and no import does. The tiles and the results are both in the stored pixels of the file, so they agree. There was nothing to compare.

### Serious, fixed

| Finding | How to repeat | Fix | Test |
|---|---|---|---|
| The import ignored `coordinates` of a Parfocal JSON file, which the published format offers for a level, a scale and a shift | Import a file with `"coordinates": {"level": 2, "scale": 4}` | A position becomes `position x scale + offset`. A level above 0 without a scale is refused with `result-scale-missing`, and values that cannot be read refuse the file. The preview does the same | `test_parfocal_json_follows_the_positions_it_states`, `test_positions_that_cannot_be_followed_are_refused` |
| Micrometres in the default QuPath table columns were taken as pixels | Import a QuPath detection table | Each axis is divided by its own pixel size. A slide with no pixel size refuses the table with `result-slide-scale-missing`. The preview says that it cannot draw it | `test_a_table_in_micrometres_uses_the_pixel_size_of_each_axis` |
| Holes of a class mask were filled, against [ADR 0070](../adr/0070-result-file-parsers.md) (result file parsers), which keeps them. Cells in the hole counted as cells of the region | Import a ring | Holes are traced | `test_a_class_mask_keeps_its_place_its_area_and_its_holes` |

### Medium, fixed

| Finding | How to repeat | Fix | Test |
|---|---|---|---|
| Outlines from a mask ran through pixel centres, so every object was too small, and one pixel wide objects vanished without a notice | A 10 by 10 pixel object | Outlines follow the outer edge of the pixels | `test_an_instance_mask_keeps_the_area_and_the_count_of_small_objects` |
| A mask up to 5% off a level size was snapped to the level without a question. At 3% the far edge of a 100,000 pixel slide is 3,000 pixels off | Mask of 97,087 pixels on that slide | A size more than one mask pixel off asks, with the exact scale first and every level after it | `test_a_mask_near_a_level_size_is_asked_instead_of_drifting` |
| "Leave them out" for objects outside the slide imported them anyway | Import a table with a row far outside, choose "Leave them out" | They are left out | `test_objects_outside_the_slide_are_left_out_as_the_choice_says` |
| `nan` or `inf` in a table was read as a place, and one probability without a number refused a whole GeoJSON file | See the tests | The row is listed as unreadable, the probability is skipped | `test_numbers_that_are_not_finite_are_not_read`, `test_a_probability_that_is_no_number_leaves_the_rest_of_the_file` |
| The run list read the newest 5,000 slides. Totals and cost of a larger period were too low without a word, one run was cut in two, and older runs could not be found | 1,000 runs of 20 slides showed 246 runs and $400 of $1,624 | The cap is 50,000 slides | `test_the_totals_and_an_old_run_do_not_stop_at_the_newest_five_thousand_slides` |
| "Show more runs" asked for 125 runs, over the limit of 100, so the list failed at the fourth press | More than 100 runs | The list loads page by page | `import-and-run-gaps.spec.ts` |
| A copied link to a run outside the first page or older than 30 days opened nothing | Copy a link, open it a month later | The screen asks for that run by `launch_id` | The same file and the API test above |
| Every slide without results was picked for a new run, but one run takes 200. The start was refused and the window said "Press Run again" | A project with 201 such slides | 200 are picked, and more are named before the start | `test_the_slides_picked_for_a_run_fit_one_run`, `run-outputs.test.ts` |
| A refused link, an import that did not start and a watched folder that could not change showed no reason | Check a link that does not answer | The reason of the server is shown | `import-and-run-gaps.spec.ts` for the link |
| "What files work?" did nothing in the real upload | Press it | The list opens over the upload, without the mock parts | `import-and-run-gaps.spec.ts` |

### Small, fixed

- The run list never asked again while a run was going. It now asks every 10 s, only while a listed run goes on.
- The Running filter missed runs that wait for their first slide.
- With grouping off, a slide being cancelled or imported had no known status, and each slide of a lab run showed the estimate of the whole run.
- A retry, cancel or resume that failed gave no message. Now a line tells it.
- A file taken out of an upload and chosen again stayed out, and a whole copy did not replace an empty file.
- "Check again" on a link did not ask again.
- Wrong words: "1 runs", "1 minutes", "2 classs mapped", "1 object" for a scale question, and "Two jobs" for three or four.
- The error report named 200 places and did not say that there were more.

### Small, not fixed

- A score column in percent is cut to 1.0 without a word. TODO for the owner: ask, or read 0 to 100 as percent.
- `Centroid X px`, which QuPath writes for a slide with no pixel size, is not guessed, so that table is refused with "could not find the x and y columns".
- The offered levels of a mask or heatmap assume halves ([ADR 0141](../adr/0141-result-imports-stop-for-choices-after-a-check.md), a result import stops for choices). An SVS file with steps of 4 shows "Level 1, scaled by 2". The scale is shown, so the place is what the person picks.
- An imported cell keeps only its outer ring, and the largest part when it has several.
- A PNG mask over about 179 million pixels is refused as unreadable instead of too large. A mask or heatmap is read whole into memory, inside the isolated process.
- A file with more than 200 unknown classes cannot be mapped, because one request takes 200 mappings.
- A run where some slides are done and the rest cancelled reads "Done".
- The run list has no cost of slides deleted later, because their runs are hidden with them.
- The CSV of the run list has no column for the external estimate of a lab run.
- The job window shows nothing for a job that is not in the person's own list.
- `viewing:` entries in `room.ts` have no end date, so a name can stay on a project page when a slide room ends without closing its connections.

### Numbers

| Measure | Value |
|---|---|
| Run list, 1,000 runs with 4,000 slides, first page | 0.4 to 0.5 s |
| Run list, 1,000 runs with 20,000 slides, cap of 5,000 | 0.7 s, wrong totals |
| Run list, the same with the cap of 50,000 | 0.9 to 1.2 s, right totals |
| Tracing 10,404 objects of 317 pixels in a 4096 by 4096 mask | 0.6 s |

Measured once through the API test client on the local Postgres and in one Python process on the MacBook. Every index the list needs exists.

### What changes for results that are already there

Nothing is recomputed, because an imported set does not change. Sets from a Parfocal JSON file with `coordinates`, from a QuPath table in micrometres, or from a mask before this task hold wrong places, sizes or holes. Import those files again.

### Files read in the second part

Whole: `results.py`, `result_import.py`, `cell_import.py`, `import_checks.py`, `mask_import.py`, `json_stream.py`, `result_wire.py` and `tile_index.py` in `workers/ingest`. `ai_runs.py` and `import_checks.py` in `apps/api`. `room.ts` in `apps/edge`. In `apps/web` all files of `screens/ai-runs` and `screens/jobs`, all files of `screens/upload` that the first part left, and `results/table-preview.ts`, `file-preview.ts` and `geojson-placement.ts`.

No fault was found in `tile_index.py` and `json_stream.py`. `upload-page.tsx`, `files-step.tsx`, `check-step.tsx`, `viewer-flow.tsx` and `overlays.tsx` hold mock steps that only the fake data build opens. The live upload takes its row, zone and folder parts from them.
