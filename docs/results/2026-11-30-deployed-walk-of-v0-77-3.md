# Result: deployed walk of v0.77.3 on app.parfocal.eu

- Date: 2026-11-30
- Backlog: the deployed part of the "Done when" lines of PROTO-243 (New review task and Run a model show only to people who may start them), PROTO-244 (a slide title beside the remote badge keeps a readable width at 1024 px), PROTO-245 (the sample's tumor heatmap carries its level), PROTO-246 (the magnification bar shows on a slide with no pixel size) and PROTO-247 (Compare draws the cells of a cells only result set)
- Kind: deployed check
- Commit: 6b4227a (release v0.77.3, named by `/api/status`)
- Environment: Mac, headless Google Chrome through Playwright, 1440 x 900 unless a row says otherwise, signed in as the agent test account (Agent Tester) by `scripts/agent_session.py --out ~/.config/parfocal/walk0773-session.json` and as the seeded viewer role account by `--role viewer --out ~/.config/parfocal/walk0773-viewer.json`, active workspace `cvut-biomedical`. Checks read the DOM, the requests the page sent and the API. One element screenshot was opened
- Data: Scanner format comparison (P03, 15 slides, Agent Tester owner, the viewer account a project viewer), the old sample P05 and the fresh sample Sample · sentinel nodes made by this walk (P06, 12 slides). No PHI

## Question

Does the deployed v0.77.3 hide the start controls from a project viewer, keep slide titles readable at 1024 px, write the level into the fresh sample's heatmap, show the magnification bar on a slide with no pixel size, and draw a cells only set in Compare?

## Method

PROTO-243 ran the same script for both accounts on P03: the Overview, Tasks and Slides tabs, the More project actions menu, each of the 13 expandable slide rows opened in turn, and one ticked slide to raise the selection bar. It counted "New review task" and "Run a model" in the page text after each step. PROTO-244 measured every `slide-title` box, the `slides-table` frame and its scroll width at 1024 by 700, then again at 1440 by 900. For PROTO-245 the walk first read `/api/result-sets/{id}/heatmap` and `/download?format=png` for all 11 heatmap sets of the old sample P05, then soft deleted P05 (`DELETE /api/projects/{id}` with its name), opened `/setup?step=done` and pressed Open the sample project. The first two scripted presses hit the side step button of the same name and sent no POST. The third, on the form's own button, sent `POST /api/projects/sample`, which answered 201 after 12,995 ms and moved the app to P06. The same two reads then ran on P06. The level was read through the API with the walk's session, which is the request the Download menu sends, and a Python decoder checked each PNG's signature, chunk CRCs and text chunks. PROTO-246 opened CMU-1.tiff and CMU-1.ndpi from P03's Slides tab, hovered the bar, pressed its steps and opened its brightness control. PROTO-247 expanded CMU-1-JP2K-33005.svs on P06's Slides tab and pressed Compare on each of its two result set rows in turn. No model ran, no task was created and no form other than setup was sent.

## Results

| Check | Result | Measured |
|---|---|---|
| PROTO-243, project viewer sees no start controls | PASS | P03 Overview, Tasks, Slides, 13 expanded rows and the selection bar: 0 New review task, 0 Run a model |
| PROTO-243, owner sees them | PASS | Overview 1 and 2, Tasks 1 New review task, each expanded row 1 and 3, bar has Start a review task and Run a model |
| PROTO-244, titles at 1024 by 700 | PASS | P03 and P06 titles 86.2 to 117.3 px, full name on hover, 0 rows outside, table scroll 722 equals client 722 |
| PROTO-244, title beside the remote badge (tumor_090) | not checkable | No deployed slide has a remote badge, the API always sends `remote: null` |
| PROTO-245, old sample keeps level null | PASS | All 11 P05 sets: `/heatmap` level null, PNG `parfocal:level` reads `unknown` |
| PROTO-245, fresh sample test_065 carries level 6 | PASS | P06 test_065 `/heatmap` level 6, PNG `parfocal:level` 6, all 11 P06 sets level 6 |
| PROTO-246, CMU-1.tiff shows the relative bar | PASS | `data-relative` true, 13% to 400% steps, 0 objective buttons, 0 scale bars, brightness works |
| PROTO-246, calibrated CMU-1.ndpi unchanged | PASS | Magnification 0.35×, 1.25× to 40× presets, scale 2 mm, brightness works |
| PROTO-247, cells set on the left | PASS | Left pane `result-set-cells` draws 40 cells, the right pane 1 region |
| PROTO-247, cells set on the right | PASS | Right pane still engine 40 objects and 1 overlay, the set's 40 cells |

PROTO-243 (start controls). As the viewer account on P03 the Overview, Tasks and Slides tabs each held 0 "New review task" and 0 "Run a model", and the More project actions menu listed only Automatic imports and Project settings. Opening each of the 13 expandable slide rows in turn kept both counts at 0 with the row's result set list shown, and ticking one slide raised a bar reading "1 slide selected Clear" with no start action. As Agent Tester, owner of P03, Overview held 1 New review task and 2 Run a model, Tasks 1 New review task, and the More menu listed Run a model first. Each expanded row on the Slides tab gave 1 New review task and 3 Run a model, and the selection bar read "1 slide selected Clear Start a review task Run a model". No page error in either run. Pass.

PROTO-244 (title width). At 1024 by 700 the `slides-table` frame runs from 268 to 992 px, its scroll width 722 equals its client width, and no row ends past the frame on P01, P02, P03 or P06. Titles measure 86.2 px (OS-1.bif) to 117.3 px. The short names have the same width at 1440, so they are shown whole, and the long ones, such as CMU-1-JP2K-33005.svs at 180.4 px at 1440, are cut to 113.4 or 117.3 px and carry their full name, such as "CMU-1-JP2K-33005.svs · H&E", in a `title` attribute. No row in any project of `cvut-biomedical`, `cvut-ml` or `cvut-imaging` has a remote badge. tumor_090 exists only in the fake API, and `project_overview.py` builds every `SlideFile` with `remote=None`, so the deployed app cannot show the badge the task is about. That case rests on `slide-title-width.spec.ts` alone. Pass for the titles the deployed app has, not checkable for the badge.

PROTO-245 (heatmap level). On the old sample P05 all 11 CAMELYON tumor model sets answered `/heatmap` with `"level": null`, and their PNGs, 886 to 4,363 bytes with valid CRCs, carried `parfocal:level` `unknown` in place of the empty chunk the v0.76.1 walk found. test_065's set (1216 by 840) was one of them. On the fresh P06 test_065's set `85e6e018` answered level 6, 1216 by 840 at downsample 64 and 14.484544 µm per pixel, and its 1,782 byte PNG carries Source test_065 and `parfocal:level` 6. The other 10 P06 sets also answer level 6 with a PNG chunk of 6. Pass.

PROTO-246 (bar with no pixel size). On P03's CMU-1.tiff the bar has `data-relative="true"`, the tip "This slide has no pixel size, so this is screen pixels per slide pixel", the label "Zoom 1.8%, no pixel size. Hover or ⌥1 to ⌥6 for the steps", the current value 1.8% and 0 `data-part="scale"` nodes. Hovered, its buttons were 13%, 25%, 50%, 100%, 200%, 400% and Slide brightness 100%, with 0 ending in ×. Pressing 200% and 400% set the current value to each and marked that step pressed, and ⌥5 went back to 200%. The brightness button opened the Slide brightness dialog, and ⌥↓ stepped it to 90%, then ⌥↑ set it back. The walk read no CSS filter on the stage, so it did not check that the image itself dimmed. On P03's CMU-1.ndpi the bar is the calibrated one: label "Magnification 0.35×, scale 2 mm", presets 1.25× to 40×, one scale bar, and the same brightness control. Pass on the "Done when" criteria. The open bar on CMU-1.tiff also shows the readout "0.02× · 0.00 µm/px" (opacity 1, 140 px wide), an objective value and a pixel size the slide does not have, which is follow-up 1.

PROTO-247 (Compare with a cells only set). P06's CMU-1-JP2K-33005.svs has two sets, CAMELYON tumor model (1 region) and Cell typer (40 cells, 0 regions, imported). Compare on the Cell typer row opened `layout=compare` with `set` Cell typer and `withSet` CAMELYON, and within 2,047 ms `data-compare` read drawn, the left pane's `result-set-cells` read 40 cells for the Cell typer set and the right pane's still engine 1 object. Compare on the CAMELYON row swapped them, and within 2,012 ms the right pane's still engine held 40 objects and 1 overlay for the Cell typer set, which is the case PROTO-247 fixed. No page error. Pass.

## Interpretation

Four of the five fixes do on the deployed app what their "Done when" lines ask. The fifth, the title beside the remote badge, cannot be seen on the deployed app at all, because the real API never names a remote source, so only the fake API spec covers it. The relative magnification bar works, but its hover readout still prints an objective and a zero pixel size on a slide that has none.

## Follow-ups

| # | What is wrong or open | Task it belongs to |
|---|---|---|
| 1 | The open magnification bar on CMU-1.tiff shows the readout "0.02× · 0.00 µm/px". `formatReadout` in `packages/ui/src/components/magnification-bar.tsx` runs in relative mode too, so a slide with no pixel size still gets an objective value and 0.00 µm/px | PROTO-246 (the magnification bar on a slide with no pixel size) |
| 2 | The deployed API always sends `remote: null` in the project overview (`project_overview.py`), so no deployed slide can show the remote badge and the badge case of PROTO-244 can only be checked on the fake API. A link import that reads in place would need the real API to fill `remote` | PROTO-244 (the slide title beside the remote badge) |

State left behind: P05 (the v0.77.0 sample) is soft deleted and P06 (Sample · sentinel nodes) is the live sample in `cvut-biomedical`, untouched since setup made it. Finishing setup wrote Agent Tester's setting layers, as earlier walks did. Each PNG download wrote a result set download audit row, 33 in all (P05 read twice, P06 once). CMU-1.tiff and CMU-1.ndpi brightness is back at 100%, and Agent Tester's active workspace is back on `cvut-biomedical` after the walk looked at the other workspaces. The two session files `walk0773-session.json` and `walk0773-viewer.json` stay in `~/.config/parfocal`. The PNGs and the bar image are in the walk's scratch folder, outside the repository.

## Recheck of PROTO-246 on v0.77.4

On 2026-11-30 the coordinator asked for a recheck of follow-up 1 on v0.77.4 (release 3650870 by `/api/status`), which drops the readout on a slide with no pixel size. The same headless Chrome script signed in as Agent Tester and opened P03's CMU-1.tiff and CMU-1.ndpi at 1440 by 900, hovered the bar and read the DOM. No screenshot was taken.

| Check | Result | Measured |
|---|---|---|
| PROTO-246, no readout on CMU-1.tiff | PASS | Open bar has 0 `data-part="readout"` nodes, text "13% 25% 50% 100% 200% 400% 1.8% 100%", no µm/px and no × |
| PROTO-246, steps and brightness on CMU-1.tiff | PASS | 200% and 400% set and pressed, ⌥5 back to 200%, brightness dialog opens, ⌥↓ 90%, ⌥↑ 100% |
| PROTO-246, readout kept on CMU-1.ndpi | PASS | 1 readout, "0.35× · 28.22 µm/px", opacity 1, 146 px wide, brightness dialog and steps work |

Follow-up 1 is fixed on the deployed app. Brightness on both slides was set back to 100%, and there was no page error.
