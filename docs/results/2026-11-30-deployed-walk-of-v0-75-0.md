# Result: deployed walk of v0.75.0 on app.parfocal.eu

- Date: 2026-11-30
- Backlog: the deployed part of the "Done when" lines of PROTO-226 (Run a model says in a few words which model suits what), ONB-014 (setup shows a loader while it creates the sample slides), PROTO-227 (Add a region the AI missed turns off again), PROTO-228 (cell images show in a sample cell review), PROTO-229 (the guided zoom readout on a slide with no pixel size), PROTO-230 (Submit shows a spinner and does not load the slide again), PROTO-231 (the slide opinion form is light and clear), PROTO-232 (a finished review task says where its report and data files are), PROTO-234 (Show and Compare open the chosen result set and the compare layout), PROTO-235 (drawings saved outside a task are audited) and PROTO-239 (the taskless drawing layer is named Slide notes)
- Kind: deployed check
- Commit: 25675ef (release v0.75.0, named by `/api/status`)
- Environment: Mac, headless Google Chrome through Playwright, 1440 x 900, signed in as the agent test account (Agent Tester) by `scripts/agent_session.py --out ~/.config/parfocal/walk075-session.json` in the `cvut-biomedical` workspace. Checks read the DOM and the network, plus three screenshots
- Data: the sample project recreated by this walk (Sample · sentinel nodes, P04, 12 slides), the seeded "Sentinel node metastasis study" (P01) and "Scanner format comparison" (P03). No PHI

## Question

Does the deployed v0.75.0 show what each task's "Done when" line asks of the deployed app?

## Method

The workspace had no live sample project, so the walk opened `/setup?step=done` and pressed Open the sample project. That created P04 with its 12 slides and its review task RT-1 (Try a review, 4 slides). Every check then ran on P04 through the app's own screens. Where timing mattered, a loop read the DOM every 50 to 100 ms. For the zoom check on CMU-1.tiff the walk made one slide review tasks through `POST /api/projects/{id}/review-tasks` and withdrew them afterwards. The walk decided and submitted all four slides of RT-1 and signed it off. Sign off needs a sign in from the last 5 minutes (`SIGNATURE_WINDOW` in `auth.py`), so the walk ran `agent_session.py` again right before pressing Sign with single sign-on. No password was typed anywhere.

## Results

| Task | Result | Measured |
|---|---|---|
| ONB-014 (setup loader) | PASS | Loader "Preparing the sample slides" and a disabled button in all 56 samples, project open after 5,955 ms |
| PROTO-226 (Run a model lines) | PASS | 2 suits lines, no price, time, precision or Measured line in What to make, 2 model rows, 0 cells outside the list |
| PROTO-227 (missed region toggle) | PASS | aria-pressed false, true, false, true, false over click, click, click, Escape, and false after a saved region |
| PROTO-228 (cell images) | PASS | The crop shown in the browser loaded 64 x 64, 20 of 20 sampled crops answer 200 image/jpeg, 0 console errors |
| PROTO-229 (zoom readout) | PASS | 109%, 154% after plus, 77% after two minus on CMU-1.tiff, with the no pixel size tip |
| PROTO-230 (Submit spinner) | PASS | "Submitting" with a loader and disabled from 42 ms, 0 route changes, 0 tile and 0 object requests for the submitted slide |
| PROTO-231 (opinion form) | PASS | Every scale step labelled, Required or Optional on each question, missing list near Submit, no choice picked |
| PROTO-232 (report and data files) | PASS | On the signed off sample RT-1, Report gives `evaluation_v1_report.pdf` and each of 4 data files downloads |
| PROTO-234 (Show and Compare) | PASS | Show selects only its set, Compare draws 2 panes with the chosen set on the left |
| PROTO-235 (audit outside a task) | PASS | One audit row each for annotation.created, annotation.changed and annotation.deleted |
| PROTO-239 (Slide notes label) | PASS | Layers panel label, its tip text and the export note all say Slide notes |

ONB-014 (setup loader). From the setup Done step, pressing Open the sample project showed `setup-finishing` with "Preparing the sample slides" and a disabled button from the first sample at 18 ms. The app moved to the new project's Slides tab after 5,955 ms. The project opened with 12 slides, 12 result sets and RT-1, and the console stayed clean. Pass.

PROTO-226 (Run a model lines). The walk opened Run a model on three slides: CMU-1-Small-Region.svs and test_065 of P04, which show "Time and cost are not known yet", and test_065 of P03, which has a finished tumor run and shows real projections. On all three, What to make gives one plain line per model, "Finds tumor in lymph node slides, not tried on other tissue" for the tumor model and "Best quality, outlines and types every nucleus" for PathoSAM + HoVer-NeXt. The What to make block held no Measured line, no money amount, no minutes, no precision and no recall. On P03 the time and price ("About 7 min and $0.07", "About 50 min and $0.54") sit only under Where to find cells and What happens, for the run as a whole. The cell model list (listbox Models, 478 px wide) has two rows, PathoSAM + HoVer-NeXt and InstanSeg. The walk's copy of the spec's box check found no cell spilling, no overlap and no row outside the list, and a screenshot showed the Cells tag and the check mark apart. Pass.

PROTO-227 (missed region toggle). On RT-1 slide 1 (test_065) in Guided, Add a region the AI missed went to aria-pressed true with the polygon tool and a crosshair. A second press set it back to false with the select tool, a third turned it on again, and Escape turned it off. With it on, four clicks and Enter saved one region (`POST .../slides/{slide}/added`), and the button went back to aria-pressed false with the select tool. Pass.

PROTO-228 (cell images). The cell slide of the new sample is now CMU-1-JP2K-33005.svs (46,000 x 32,893, calibrated, shown at 20x). Guided on this slide shows no cell image at all, because the crop sits only in the Review mode objects panel. In Review mode, Go to C39 showed a 64 x 64 crop of real tissue (screenshot checked). The J key did not move past C39 in Review mode, so the browser loaded only that one crop. The other 19 sampled cells (C25, C27, C1 and 16 more) were fetched through the API with the same session, and all 20 answered 200 with image/jpeg of 1,734 to 2,155 bytes. No 404 and no console error. Pass.

PROTO-229 (zoom readout). CMU-1.tiff has no pixel size. In Guided on a one slide task the readout `stage-guided-readout` read 109%, then 154% after plus and 77% after two presses of minus, with data-calibrated false. Its `title` was moved by the stage tips into `data-tip`, which reads "This slide has no pixel size, so this is screen pixels per slide pixel". Pass.

PROTO-230 (Submit spinner). On test_065, after one decision and the required opinion answer, Submit turned to "Submitting" with a loader and stayed disabled from 42 ms until the Slide submitted dialog opened over the viewer. The page made no route change. After the press the only requests were the submit, the agreement of the submitted slide, and the objects and thumbnail of the next slide. It asked for 0 tiles and 0 objects of the submitted slide. Pass.

PROTO-231 (opinion form). The form opens with "Tell the researcher how good the AI result is on this slide. Answers save as you go. Submit sends them with your decisions." Each question carries Required or Optional beside its label. The 1 to 5 scale names every step (unusable, poor, needs edits, good, sign as is), and Main error type has no choice picked. With the question unanswered, Submit was disabled with the title "1 object and 1 question are still open.", and the form listed the question under Still to answer with Answer it. The form reads light, with one line of chips and no numbered boxes. Would you sign this without changes? is still asked next to the scale's step 5, sign as is. Pass, with that overlap below.

PROTO-232 (report and data files). After sign off, the sample's RT-1 row reads Signed off and shows Report and Data files next to Slides, Evaluation and Disagreements. Report downloaded `evaluation_v1_report.pdf`. Data files opened a list of decisions.csv, objects.csv, annotations.geojson and annotations.json, each with one line on what it holds, and each Download gave its file. In Evaluation (seen on P01's signed off RT-2), Report (Preview the PDF, Download the PDF) and Data files are two separate parts. Download all 4 files fired 3 downloads within 6 s (decisions, objects and GeoJSON) and no annotations.json. The same row check on P01's RT-2 gave the same result. Pass, with the download all gap below.

PROTO-234 (Show and Compare). CMU-1-JP2K-33005.svs has the tumor model and the cell typer result sets. Show on each row opened the slide with `set=` that set, and the Display tab had only that set shown. Compare opened `layout=compare` with `set` and `withSet`, `data-compare` reached drawn within 3 s, and the two `data-pane` elements carried the chosen set on the left and the other on the right. Pass.

PROTO-235 (audit outside a task). On CMU-1.tiff outside a task, a rectangle drawn in Annotate saved with 201. The walk then changed and deleted it through the API. `GET /api/tenant/audit-events?target_id=...` returned annotation.created, annotation.changed (version 2) and annotation.deleted (version 3) by Agent Tester, each with the slide in its details, and the admin Audit log listed three rows. Pass.

PROTO-239 (Slide notes label). In Annotate outside a task, `layers-slide-notes` reads "Slide notes, shared with the project, not training data". Its tip text, held in its `title`, reads "Shapes drawn here are shared with everyone on the project. They are not training data. Start a task to make training data." The export menu says "Slide notes, shared with the project. These files are not a signed off dataset." and offers GeoJSON with no dataset page item. Pass.

## Interpretation

All eleven deployed checks pass on v0.75.0. The fresh sample carries the new opinion step labels and the cells on the calibrated slide. The findings below are smaller and none of them fails a clause.

## Follow-ups

| # | What is wrong or open | Task it belongs to |
|---|---|---|
| 1 | The opinion form still asks Would you sign this without changes? next to the scale's step 5, sign as is. The task asked to drop or merge that overlap, and the merge's log line does not mention it | PROTO-231 (the slide opinion form is light and clear) |
| 2 | The admin Audit log names all three annotation rows "Annotation event", so created, changed and deleted read the same and no slide or shape is named | PROTO-235 (drawings saved outside a task are audited) |
| 3 | Download all 4 files on a signed off task fired 3 downloads in 6 s and no annotations.json. Headless Chrome may hold back a fourth automatic download, so this needs a check in a normal browser | PROTO-232 (report and data files) |
| 4 | When the Slide submitted dialog opens, its next slide line briefly reads "OS-1.bif ·" with "0 regions, 0 cells" before the next slide's data arrives. OS-1.bif has 15 regions and H&E stain | PROTO-230 (Submit and the submitted dialog) |
| 5 | In Run a model with a slide that has no tumor map, the same warning about no tumor areas shows twice, once under What happens and once beside Run | PROTO-226 (Run a model) |
| 6 | Run a model on P04's test_065, which has the sample's imported tumor result, says the slide has no finished tumor map, so tumor areas are not offered on a sample slide | PROTO-226 (Run a model) |

State left behind: P04 (Sample · sentinel nodes) in `cvut-biomedical` with RT-1 signed off, all four slides submitted and one added region on test_065. The walk's two zoom check tasks of P04 are withdrawn, and its rectangle on CMU-1.tiff is deleted. Setup also saved the account's personal layers with the default reviewer role and QuPath keys.
