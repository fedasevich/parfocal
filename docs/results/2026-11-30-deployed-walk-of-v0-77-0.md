# Result: deployed walk of v0.77.0 on app.parfocal.eu

- Date: 2026-11-30
- Backlog: the deployed part of the "Done when" lines of PROTO-241 (the Slides step of a new task picks single slides) and PROTO-242 (the Slides tab selects slides and starts a review task or a model run with them)
- Kind: deployed check
- Commit: b766eba (release v0.77.0, named by `/api/status`)
- Environment: Mac, headless Google Chrome through Playwright, 1440 x 900, signed in as the agent test account (Agent Tester) by `scripts/agent_session.py --out ~/.config/parfocal/walk0770-session.json`, active workspace `cvut-biomedical`. Checks read the DOM, the requests the page sent and the API. No screenshot was taken
- Data: the sample project Sample · sentinel nodes (P05, 12 loose slides, 11 with results) and Breast surgery sentinel nodes (P02, the only project in the workspace with a case group, Showcase case with 3 slides that all have results). No PHI

## Question

Does the deployed v0.77.0 let a researcher pick single slides in the Slides step of a new review task, and does the Slides tab selection open the new task form and Run a model on exactly the selected slides?

## Method

Every check ran through the app's own screens. The new task form was opened at `tasks/new?step=kind` and moved to Slides with Next. P01 (Sentinel node metastasis study), P03 (Scanner format comparison) and P05 have no case groups, all their slides are loose, so the case group check ran on P02 and the rest on P05. One review task was created on P05 with Agent Tester as its only reviewer, read back through `GET /api/review-tasks/{id}` and the Review tasks tab, then withdrawn with `POST /api/review-tasks/{id}/withdraw`. No form from the Slides tab was sent and Run was never pressed, so no model ran.

## Results

| Check | Result | Measured |
|---|---|---|
| PROTO-241, slides with results start picked | PASS | P05 11 of 12 picked, the 11 with results, P02 3 of 3 |
| PROTO-241, case group rows and partial state | PASS | P02 Showcase case expands to 3 rows, one unticked gives mixed and 2 picked |
| PROTO-241, search, Select all, Clear | PASS | Clear gives No slides picked yet, CMU narrows to 4 rows, Select all picks those 4 |
| PROTO-241, Add slides lists unpicked slides | PASS | 8 unpicked listed, Add 1 slide makes 5 picked |
| PROTO-241, two-slide review task | PASS | POST and GET both hold exactly the 2 ticked slide ids, slide_count 2 |
| PROTO-242, bar count, header state and Clear | PASS | 3 slides selected, header mixed, Clear removes the bar and every tick |
| PROTO-242, Start a review task | PASS | Slides step reads 3 slides picked, the ticked ids equal the 3 selected |
| PROTO-242, Run a model | PASS | Window lists the 3 slides, `slides=[...]` holds the 3 ids, Run on 3 slides |

PROTO-241 (defaults, case group, search, Select all, Clear). On P05 the Slides step read "11 slides picked, all with CAMELYON MONAI tumour detection 0.6.4, ONNX." The API lists 12 slides, and the one left out, CMU-1-Small-Region.svs, has no result set. Expanding Loose slides showed 11 rows, each ticked. Unticking one gave 10 picked and the Loose slides checkbox `aria-checked="mixed"`. Clear gave "No slides picked yet." with the group unticked. Typing CMU in Find a slide or case left 4 rows (CMU-1-JP2K-33005.svs, CMU-1.tiff, CMU-1.ndpi, CMU-1-JP2K-33005-v2.zip), Select all ticked them, and with the search emptied the step read 4 slides picked with exactly those 4 ticked and the group mixed. A second Select all with no search picked all 11 again. On P02 the step read "3 slides picked" with Case Showcase case ticked. Show the slides of Showcase case listed CMU-1-Small-Region.svs, Philips-4.tiff and CMU-1.ndpi, all ticked, and unticking the first gave 2 picked and the case checkbox mixed. Pass.

PROTO-241 (Add slides). With 4 slides picked on P05, Add slides opened "To Review of CAMELYON tumor model · from P05" and listed the 8 unpicked slides: the 7 unpicked slides with the CAMELYON set, each enabled, and CMU-1-Small-Region.svs marked "no CAMELYON MONAI tumour detection 0.6.4, ONNX" and disabled. Ticking the first slide changed the button to Add 1 slide, and pressing it gave 5 picked. Pass.

PROTO-241 (two-slide task). On P05 the walk pressed Clear, expanded Loose slides, ticked Huron-1-40x.tif and CMU-1.tiff (2 picked, group mixed), picked Agent Tester in Who reviews, kept the template defaults and went through What to check and How it runs to Send, which read "Slides 2 of 2 slides". Create and notify 1 reviewer sent one `POST /api/projects/{P05}/review-tasks` whose `slide_ids` held exactly those two ids and whose `result_sets` paired each with its CAMELYON set. It answered 201 with RT-2, and the page read "RT-2 is out". `GET /api/review-tasks/{id}` gave `slide_count` 2, `reviewer_count` 1 and a `slides` list of exactly the same two slide ids. The Review tasks tab row read "RT-2 · Review of CAMELYON tumor model, CAMELYON MONAI tumour detection 0.6.4, ONNX · 2 slides · blind" with Agent Tester at 0 of 2. The walk then withdrew RT-2 (200, `withdrawn_at` set). Pass.

PROTO-242 (selection bar). P05's Slides tab showed 12 rows and no selection bar. Ticking the first three rows (CMU-1-JP2K-33005-v2.zip, Leica-1.scn, test_065) showed the bar "3 slides selected" with Clear, Start a review task and Run a model, the header checkbox mixed and the address still at `?tab=slides`. Clear removed the bar and left 0 ticked rows with the header unticked. The header checkbox selected all 12 ("12 slides selected") and a second press removed the bar. Pass.

PROTO-242 (Start a review task). With Philips-4.tiff, Argos-1.avs and CMU-1.ndpi selected, Start a review task opened `tasks/new` on the Kind step. After Next, the Slides step read "3 slides picked, all with CAMELYON MONAI tumour detection 0.6.4, ONNX.", and of the 11 rows in Loose slides exactly those three ids were ticked. The form was not sent: the only write the page made in this check was `POST /api/auth/activity`. Pass.

PROTO-242 (Run a model). Going back returned to the Slides tab with the bar still at 3 slides selected. Run a model opened the Run a model window at `?slides=[...]` with the three ids, and its Slides field listed Philips-4.tiff, Argos-1.avs and CMU-1.ndpi. The button read Run on 3 slides and was enabled. Run was not pressed. Pass.

## Interpretation

Both tasks work on v0.77.0. A review task can now take two of eleven slides with results, and the Slides tab hands the same selection to the new task form and to Run a model. The one gap below fails no check.

## Follow-ups

| # | What is wrong or open | Task it belongs to |
|---|---|---|
| 1 | The Run a model window always reads "The slides without results are picked for you." (`run-model-window.tsx`), also when it opens from a Slides tab selection of three slides that all have results, so the hint is wrong there | PROTO-242 (the Slides tab starts a model run with its selection) |
| 2 | No project in `cvut-biomedical` except P02 has a case group, so the deployed case group check can only run on P02, whose case has 3 slides. A seeded project with a case group of more slides would make this check stronger | PROTO-241 (the Slides step picks single slides) |

State left behind: RT-2 on P05 (Review of CAMELYON tumor model, 2 slides, Agent Tester) is withdrawn, and Agent Tester got its one notification email. No other task was created, no model ran, and nothing on P02 changed. The other new task forms the walk opened on P02 and P05 were left unsent, and any draft they kept may still be offered the next time New review task opens there.
