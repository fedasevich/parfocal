# Report documents, shared links, the KPI page and the edge files reread

- Date: 2026-12-26
- Task: PILOT-137 (the report documents, the KPI numbers and the edge files are reread, and feedback texts follow their sender)
- State: one serious and three medium faults are fixed with a test that failed before the fix.

## Method

The files were read line by line. Then `apps/api/tests/test_report_documents_recount.py` seeds one awkward evaluation and counts it again from the stored rows with SQL and shapely. The count imports no evaluation, agreement or report code of the app. The bootstrap intervals are taken from the API answer and only their printing is checked, because PILOT-126 (the results code reread) already checked them with its own resampling.

The case has three reviewers and three slides after a fourth was deleted. It has a region with a hole, regions that are agreed, rejected, unsure, disputed, answered by one reviewer and answered by nobody, a redrawn outline, a slide without predictions where a reviewer added a region, a project class that never occurs, four cells and one opinion. Names hold HTML tags, quotes, a formula and a Greek letter.

## Numbers

| Compared with the own count | Result |
|---|---|
| Evaluation and report answers of the API (what the screen reads) | Equal |
| Web page, Word and PDF: headline, class table, cell table, agreement, slides, worst objects, decision counts | Equal in all three |
| `decisions.csv` and `objects.csv` | Equal, and no cell starts a formula |
| Shared link | Dice over all slides was missing, see below. The rest is equal |

The headline Dice of the case is 0.389. The shared page would have shown 0.000 or 0.833, the Dice of whichever class came first. Rounding is half up in the documents, as the screen does. An empty value is "n/a", names are escaped in the web page and printed as text in Word and PDF, and the deleted slide is in no file.

## Fixed

| Severity | Place | Fault | Fix |
|---|---|---|---|
| Serious | `SharedEvaluation` in `report_links.py` | A shared link left out `overall_dice`, so the page printed the Dice of the first class as "Dice, regions". The report showed another number for the same task. Tasks with more than one region class were affected. | The link carries the Dice over all slides. |
| Medium | the same | A link to a task that reviews drawn outlines showed sensitivity, precision and Dice, although the report says that no AI result is scored. | The link says whether an AI result is scored, and the page hides these numbers. |
| Medium | `get_shared_report` in `report_links.py` | A link stayed open for up to 30 days after its creator had left the workspace or was erased. | It answers 410 and the owner's list shows it as expired. Links made before are covered. |
| Medium | `feedback.py` and `personal_data.py` | The personal data export left out feedback texts and screenshots, and erasing a person kept them. | Both follow the sender, old objects included. |
| Small | `shared_of` in `report_links.py` | A link to a signed version answered 500 when a reviewer it counts was no longer on the task. | The reviewer gets the next free letter. |
| Small | `security-headers.ts` in `apps/edge` | An HTML answer with status 304 threw an error, because it was given a body. Browsers do not cache the page, so they do not ask for it. | It passes without a body. |

## Feedback

New feedback lies under `feedback/{workspace}/{person}/{feedback}/`, so the key names the sender. Older feedback lies under `feedback/{workspace}/{feedback}/`, and its sender is read from `feedback.json`. The export and the erasure read both forms, so no table and no migration is needed. The export holds each text and its screenshot as base64. An erasure deletes them in every workspace before anything else changes, and a storage error stops it so that it can be run again.

The feedback of a person erased before this change is deleted by running the erasure for the same user ID again. A test covers this.

## Small and left

- The worst objects table names an object such as T1 without its slide, so two slides can both show T1. The screen does the same. The CSV has the full ID.
- A task signed off through a service account prints "Not signed yet" under the signature, on the screen too, because no person is known. The letterhead shows the date.
- `report_data`, `headline_of`, `report_objects`, `report_decisions` and the review part of `report_template.py` are used only by tests. `headline_of` averages Dice over classes, so it must not come back into use as it is.
- `models.ts` answers 304 instead of 412 when a caller sends `If-Match` with another ETag. No browser does that for a model file.
- `sli.ts` loses the counts of the last seconds when Cloudflare stops an instance without further tile requests.
- AI corrections per hundred are rounded to two places by the API and to one by the page, which can move the last digit by one.
- An old feedback folder that holds a screenshot but no `feedback.json`, from a save that broke off, has no known sender.

## No fault

- Reviewer names in the report are meant for the researcher (ADR 0118, blinding and a kept first read, and ADR 0133, the queue decisions). A shared link has only letters.
- A link ends when it is revoked or expired, when the project is deleted, and when the task is deleted or archived. A slide with decisions cannot be deleted from a task.
- The KPI events hold no person, and only members with workspace settings rights read them.

## Files read

`evaluation_documents.py`, `report_template.py`, `report_links.py`, `evaluation_paper.py`, `evaluation_paper_inputs.py`, `evaluation_exports.py`, `evaluation_report.py`, `evaluation.py`, `evaluation_snapshot.py`, `task_timing.py`, `ai_corrections.py`, `feedback.py`, `personal_data.py`, `slide_deletion.py` and `csv_safe.py` in `apps/api`, and `evaluation.py` in `parfocal_common`. `models.ts`, `security-headers.ts` and `sli.ts` in `apps/edge`. `numbers.ts`, `appendix.ts`, `shared-report-screen.tsx`, `kpi-model.ts`, `kpi-live.ts`, `task-timing-panel.tsx` and `corrections-card.tsx` in `apps/web`.

## Files not read

`evaluation_versions.py` after line 330, `report_preview.py`, `report_style.py` with the Typst layout, `report-pages.tsx` apart from searches, `evaluation_past_versions.py`, and the code in `apps/web/src/telemetry` that measures the times. No deployed page was opened. The shared page for drawn outlines is checked by a unit test of its headline numbers and the type check, not in a browser.
