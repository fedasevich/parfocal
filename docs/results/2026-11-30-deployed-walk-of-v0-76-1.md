# Result: deployed walk of v0.76.1 on app.parfocal.eu

- Date: 2026-11-30
- Backlog: the deployed part of the "Done when" lines of PROTO-240 (fix what the deployed walk of v0.75.0 found), PROTO-233 (a model result set run in the app downloads as files) and PROTO-237 (Look offers Start a task with this slide)
- Kind: deployed check
- Commit: 5b5b2b9 (release v0.76.1, named by `/api/status`)
- Environment: Mac, headless Google Chrome through Playwright, 1440 x 900, signed in as the agent test account (Agent Tester) by `scripts/agent_session.py --out ~/.config/parfocal/walk0761-session.json` in the `cvut-biomedical` workspace. Checks read the DOM and the network, and the downloaded files were read by Python scripts with `zipfile`, `json`, `csv`, `struct` and `zlib`. No screenshot was taken
- Data: the sample project recreated by this walk (Sample · sentinel nodes, P05, 12 slides), the seeded "Sentinel node metastasis study" (P01) and "Scanner format comparison" (P03). No PHI

## Question

Does the deployed v0.76.1 show each of the six PROTO-240 fixes, the Heatmap PNG item of PROTO-233 and the one shown result set of PROTO-237?

## Method

PROTO-240 changed the sample seed, so the walk soft deleted the old sample P04 (`DELETE /api/projects/{id}` with its name, which sets `deleted_at`), opened `/setup?step=done` and pressed Open the sample project. The app moved to the new P05 after 7,812 ms, with 12 slides, 12 result sets (all ready, every slide with its size) and its review task RT-1 (Try a review, 4 slides). Every check then ran through the app's own screens. The one shape drawn for the audit check was changed and deleted through the API afterwards, and the new task form was left on its Slides step without sending. No model was run.

## Results

| Check | Result | Measured |
|---|---|---|
| PROTO-240 fix 1, no separate sign question | PASS | 0 nodes with that text, questions acceptable, main_error and comment, 1 required mark |
| PROTO-240 fix 2, audit names shape events | PASS | Drew, Changed and Deleted a drawn shape, each "on slide CMU-1.tiff" with P05 |
| PROTO-240 fix 3, Download all is one zip | PASS | 1 download event, `evaluation-data-files.zip` with 4 files, annotations.json among them |
| PROTO-240 fix 4, skeleton in Slide submitted | PASS | Skeleton for about 434 ms without delay, never "0 regions, 0 cells" in 14 snapshots |
| PROTO-240 fix 5, warning shown once | PASS | "no finished tumor map" 1 time in the Run a model window |
| PROTO-240 fix 6, sample test_065 offers tumor areas | PASS | Tumor areas checked, no warning, Run on 1 slide enabled |
| PROTO-233, Heatmap PNG | PASS | Offered in the row and the viewer, both files valid 1216 by 840 grey PNGs and identical |
| PROTO-237, one shown set | PASS | `resultSet=d2f7995d` with only PathoSAM shown, Slides step reads Run here 30 Nov |

PROTO-240 fix 1 (opinion form). On P05 RT-1 slide 1 (test_065) in Guided, one press of 4 decided its region and opened the form. It read the intro line, then "Is the AI result acceptable for this slide?" with Required and the five named steps from unusable to sign as is, Main error type (Optional) and Comment (Optional). The page had 0 elements with the text Would you sign this without changes?, 0 `[data-question="sign_unchanged"]` nodes, `data-question` values acceptable, main_error and comment, and 1 required mark. After picking good, Submit was enabled with the title "Send your decisions and answers on this slide". Slide 2 (JP2K-33003-1.svs) gave the same 0 `sign_unchanged` nodes, the same three questions and 1 required mark. Pass.

PROTO-240 fix 2 (audit names). On P05's CMU-1.tiff outside a task, a rectangle drawn in Annotate saved with 201 as T4+. The walk changed its outline with `PATCH` (version 1 to 2) and deleted it with `DELETE ...?version=2` (204). `GET /api/tenant/audit-events?target_id=...` gave annotation.created, annotation.changed (version 2) and annotation.deleted (version 3), each with `project_id` and `slide_id` in its details. The admin Audit log (`/admin?section=audit`) listed them as "Drew a shape on slide CMU-1.tiff", "Changed a drawn shape on slide CMU-1.tiff" and "Deleted a drawn shape on slide CMU-1.tiff", each with P05 in the project column, and the page held no "Annotation event" text. Three older rows at 01:08, most likely those of the v0.75.0 walk on the now deleted P04, read Drew a shape, Changed a drawn shape and Deleted a drawn shape with no slide named. Pass.

PROTO-240 fix 3 (one zip). On P01's Review tasks tab, the RT-2 row (Signed-off review) opened Data files, and Download all 4 files fired exactly 1 download event in 8 s, `evaluation-data-files.zip` of 4,727 bytes. `zipfile` found it sound and listed evaluation_v1_decisions.csv (572 bytes, 3 rows with the header), evaluation_v1_objects.csv (311 bytes, 2 rows), evaluation_v1_annotations.geojson (1,581 bytes, a FeatureCollection of 1 feature) and evaluation_v1_annotations.json (1,707 bytes, keys format, version, evaluation and slides). Every JSON file parses. The task is signed off: its `sign-off-summary` names evaluation version 1, and the annotations.json inside the zip reads version 1 with `signed` true and 0 changes after sign off. Its row on the tab reads "RT-2 · Signed-off review, 1 slide, 2 reviewers, No due date, Assigned", where Signed-off review is the task's name, so the row itself does not say that the task is signed off. This ran in headless Chrome, where the v0.75.0 walk had lost the fourth file. Pass.

PROTO-240 fix 4 (submitted dialog skeleton). A MutationObserver recorded every change of the dialog text from the Submit press. On slide 1 the walk delayed every API GET by 1.5 s after the press to widen the gap. The dialog first read "Slide 1 submitted, Next · slide 2 of 4" with `[data-slot="next-slide-loading"]` present and no slide name, for about 1.9 s, then "JP2K-33003-1.svs · H&E, 11 regions, 0 cells · about 3 min". On slide 2, with no delay, the skeleton showed from 335 ms to 769 ms after the press, then "OS-1.bif · H&E, 15 regions, 0 cells · about 4 min". Across both runs the 14 snapshots never held "0 regions, 0 cells" or a bare "OS-1.bif ·". Pass.

PROTO-240 fix 5 (warning once). Run a model on P05's CMU-1-Small-Region.svs, which has no result set, opened at the address of the Slides tab's Run a model link, with Cell outlines and Cell types ticked and Tumor areas chosen by default. The window held "A picked slide has no tumor areas yet, because it has no finished tumor map." exactly once, at the foot of the window above Cancel and Run, and Run on 1 slide was disabled. The other line under What happens, "Time and cost show once every picked slide has a finished tumor map.", is about the estimate. Pass.

PROTO-240 fix 6 (sample tumor map). The fresh sample's CAMELYON tumor model set on test_065 has a stored heatmap (`/heatmap` answers 1216 by 840 at downsample 64 and 14.484544 micrometres per pixel). Run a model on P05's test_065 offered Tumor areas, checked, with Whole slide beside it. There was no tumor area warning, and Run on 1 slide was enabled. The walk did not press Run. Both choices read "Time and cost are not known yet", with "The tissue of this slide is not measured yet, so time and cost show later." Pass.

PROTO-233 (Heatmap PNG). On P03's Slides tab with test_065 expanded, the Download menu of CAMELYON tumor model v1.0 map listed GeoJSON, CSV and Heatmap PNG ("The heatmap as a grey image, with its scale in slide pixels written inside") within 279 ms. In the viewer's Display tab the same set's Download menu showed the same three items within 785 ms, and the download ended with the toast "Saved test_065-CAMELYON-tumor-model-v1.0-map-v1.0.png". Both files are 39,426 bytes and identical by `cmp`. A Python decoder checked the PNG signature and every chunk's CRC, then inflated the pixel data to its exact size. Each is an 8 bit grey 1216 by 840 image whose rows all use filter type 0, with 37,212 non zero pixels of 1,021,440, and its text chunks carry the title, the source test_065, the run date 2026-11-28, downsample 64, level 6, 14.4845 micrometres per pixel and the result set ID. The sample's own CAMELYON tumor model set on P05's test_065 gave the same three items in the row and the viewer, and two 1,781 byte PNGs, identical by `cmp`, of 1216 by 840 with 382 non zero pixels. Its `parfocal:level` chunk is empty, matching `"level":null` in the set's `/heatmap` answer. Pass.

PROTO-237 (one shown set). On P03's CMU-1-Small-Region.svs, opened with no `set=` in the address, all four result sets were shown. The walk switched off Tumour detector v1, Cell typer v1 and InstanSeg v0.1.1 in Display, which left only PathoSAM + HoVer-NeXt v1.2 on, and the address read `?tab=display`. Start a task with this slide opened `tasks/new?step=kind&slide=...&resultSet=d2f7995d-...`, the 2,428 cell PathoSAM set of the v0.76.0 walk, as New review task RT-11. On Next, the Slides step read "1 slide picked, all with PathoSAM v1.2." and AI result to check had PathoSAM + HoVer-NeXt v1.2 checked with "Run here 30 Nov, on 1 of 1". The older PathoSAM sets on test_065 are from 28 Nov, so the date is the picked set's own. P03 still had its 10 review tasks afterwards, so nothing was saved. Pass.

## Interpretation

All six PROTO-240 fixes, the PROTO-233 Heatmap PNG and the PROTO-237 shown set work on v0.76.1. The gaps below are small and fail no check.

## Follow-ups

| # | What is wrong or open | Task it belongs to |
|---|---|---|
| 1 | The sample's tumor heatmap PNG has an empty `parfocal:level` text chunk, while the P03 map writes level 6. Its `/heatmap` answers `"level":null`, so the seeded heatmap grid carries no level | PROTO-240 (the sample's heatmap grid for test_065) |
| 2 | Audit rows written before v0.76.1 name the action but no slide, most likely because their details hold no `project_id`, which `auditSlideRef` in `audit-model.ts` needs. Old rows cannot be fixed, so this is only a note | PROTO-235 (drawings saved outside a task are audited) |

State left behind: P04 (the v0.75.0 sample) is soft deleted and P05 (Sample · sentinel nodes) is the live sample in `cvut-biomedical`. P05 RT-1 has slides 1 and 2 (test_065 and JP2K-33003-1.svs) decided and submitted, and slides 3 and 4 (OS-1.bif and CMU-1-JP2K-33005.svs) open. The rectangle drawn on P05's CMU-1.tiff is deleted, and the new task form on P03 was never sent. The downloads are in the walk's scratch folder, outside the repository.
