# Result: one-off UI against the shared kit

- Date: 2026-12-24
- Backlog: PILOT-105 (one-off UI replaced by shared components), steps 2 and 3
- Kind: baseline
- Commit: 01a6d372
- Environment: code reading and `rg` searches on macOS. No screenshots were taken and no tests were run.
- Data: 300 leads from 8 read only Gemini 4 Neon threads through `agy`, plus pattern searches. No PHI.

## Question

Which pieces of UI are built by hand where the shared kit has, or should have, a component, how often people meet the difference, and what a later check must allow.

## Method

Each of the 300 leads was opened at its line with a script that prints the surrounding code, and checked against the kit source in `packages/ui/src/components`. Raw tags that no lead named were then listed and judged. Step 2 (compare by eye) was done from class strings, not pictures, so differences that only show when rendered may be missing.

Counts, run from the repository root:

```sh
for t in button input select table textarea; do rg -o "<$t\b" apps/web/src -g '*.tsx' -g '!*.test.tsx' | wc -l; done
rg -o '#[0-9a-fA-F]{6}\b|\[#[0-9a-fA-F]{3}\]' apps/web/src -g '*.ts' -g '*.tsx' -g '!*.test.*' -g '!**/locales/**' | wc -l
rg -o '\-\[-?[0-9.]+px\]' apps/web/src -g '*.ts' -g '*.tsx' -g '!*.test.*' | wc -l
rg -o '(text|bg|border)-(danger|good|surface)\b' apps/web/src -g '*.tsx'
rg -o '<IconButton\b' apps/web/src -g '*.tsx' | wc -l
```

The kit counts use the same commands on `packages/ui/src` with `-g '!*.stories.tsx'`.

## Results

### Raw tags and hand written values before any fix

| Measure | `apps/web/src` | `packages/ui/src` |
|---|---|---|
| raw `<button` | 101 in 58 files | 82 |
| raw `<input` | 25 in 20 files | 11 |
| raw `<select` | 0 | 0 |
| raw `<table` | 17 in 12 files | 5 |
| raw `<textarea` | 0 | 6 |
| hex colours | 153 in 41 files | 113 in 12 files |
| hex colours inside class brackets | 28 | 70 |
| `rgb()` inside class brackets | 8 | 12 |
| arbitrary px classes | 98 | 157 |
| `rounded-[Npx]` (in the app: 10px 19, 3px 16, 14px 11, others 5) | 51 | 71 |
| `leading-[1.45]` | 37 | 59 |
| `tracking-[-0.01em]` | 8 | 5 |
| `border-[1.5px]` | 12 | 9 |
| `text-[Npx]` | 7 | 36 |

The raw tag counts after the fixes are `TODO`. If every accepted finding is fixed and the three developer spike pages stay, about 26 buttons, 6 inputs and 7 tables remain (the allowed list below).

### Leads checked

| Source | Accepted | Wrong | Right as it is | Total |
|---|---|---|---|---|
| Gemini leads | 224 | 17 | 59 | 300 |
| Added here | 10 | 0 | 11 | 21 |

Accepted includes leads that repeat another slice's lead for the same place. Many accepted leads proposed a replacement that would not work as written, most often `Button variant="link"` (see below). The fix column in the finding table is the corrected one. Line numbers are where the quoted code is found now.

### What the searches found that no lead did

1. `text-danger`, `text-good`, `border-good` and `bg-surface` are not tokens, so Tailwind makes no CSS for them. 22 places are affected. Error lines in the annotate panel, add result set, link import, add person, cell retype, the viewer top bar, slide result counts and the study screens show in the normal text colour, and five dataset cards and the slide order list have no surface colour. This is a visible bug, not a consistency matter.
2. `Button` has a `link` variant, but the size classes come after the variant classes and win, so a link is still 32px tall with 12px side padding. That is why `TextLink` exists three times (`screens/admin/common.tsx`, `screens/upload/parts.tsx`, `screens/new-task/steps.tsx`) beside the class strings `linkButton` (twice) and `linkClass`. This was read from the class order and not seen in a browser.
3. The kit has `IconButton` with a tooltip title and `apps/web` uses it 0 times. 48 lines set an icon size on `Button` by hand.
4. The kit has no page header. Eight page titles use `tracking-[-0.01em]`, Home does not, Admin uses the small title size and Evaluation and the shared report use the middle one.

### Groups, by how often people meet the difference

No usage analytics were read. The order is a judgement from where the places are. First comes what shows on screens used in every session (Home, My work, project, viewer, review), then weekly work (upload, new task, disagreements, AI runs, search, notifications), then settings, admin, evaluation, dataset, and last the study and developer pages. A broken colour goes first whatever its reach. Places are the distinct file and line references in the accepted leads, counted by script, so they are approximate. S is under half a day, M about a day, L several days.

| Rank | Group | Places | Screens | Fix | Size |
|---|---|---|---|---|---|
| 1 | Undefined colour classes | 22 | viewer, upload, project, dataset, study | use `text-bad`, `text-ok`, `bg-surf-panel`, and check in CI that colour classes exist | S |
| 2 | Text links and link buttons | 36 | nearly every screen | extend `Button` so `link` drops height and padding, add a quiet tone, delete the three `TextLink` copies | M |
| 3 | Page titles and section headings | 13 | every top level page | new kit `PageHeader` with its skeleton, and a `SectionHeading` | M |
| 4 | Cards, zones and sections | 35 | Home, My work, viewer panel, review, project, new task, disagreements | use `Zone`, `InspectorCard` and `Card`, extend `Zone` with a top divider, one `DrawerSection`, one hero card | L |
| 5 | Error, warning and banner lines | 50 | project dialogs, viewer, upload, new task, review | use `InlineError` (with a warn and status form), `Banner` and `FormField`, add an `error` prop to `SmallModal` | M |
| 6 | Tags, counts and status colours | 23 | project slides, shell, AI runs, KPI, dataset | use `CategoryTag`, `StatusTag` and `CountBadge`, give `ResultSetTag` wrapping and `Person` a sub tone | M |
| 7 | Empty lines, empty boxes and notification loading | 27 | Home, My work, notifications, search, admin | `InlineState`, a new `EmptyLine`, export the notification empty and skeleton rows | M |
| 8 | Buttons, icon buttons and chips | 27 | viewer compare bar, annotate panel, layers, sign in | `Button`, `IconButton`, a chip with colour dot and count, `ZoomStepper`, `KeycapButton` | M |
| 9 | Inputs, checkboxes, search and pickers | 36 | new task, annotate task, settings, search, viewer | `Input`, `Checkbox`, `SearchField` (large size), `DatePicker`, `Slider`, `RadioGroup`, a wider `NumberStepper`, one `FileTrigger` | M |
| 10 | Decision dots and badges | 10 | review and viewer | one `DecisionDot` and `DecisionBadge`, tokens for decision ink and for added | S |
| 11 | Fact lists, legends and count bars | 20 | review, viewer, task drawer, AI runs, dataset, KPI | `FactList` with an optional icon, `ClassBars` with a formatted value, `VizKey`, `RegionRow` with a score, `SettingRow` with a slot | M |
| 12 | Tables | 12 | new task, upload, evaluation, shared report, study | kit `Table` | M |
| 13 | Rows that open something, and disclosures | 11 | project tasks, AI runs, search, My work | a neutral title link, export the command row, `FoldingZone` with an optional summary | S |
| 14 | Upload lists and drop zones | 19 | upload, empty project, dataset, notifications | one `DropZone`, one `ListCard`, extend `JobSlideRow` and `JobStepList` | M |
| 15 | Surfaces over the slide | 16 | viewer and review | one on-slide surface token and notice pill | S |
| 16 | Floating cards, menus and dialogs | 23 | viewer, review, help, upload | one floating stage card and one corner card, `ThreadPopover`, `SmartMinimap`, `DropdownMenu` with an anchor, a wider `SmallModal`, a `LockCard` body slot | L |
| 17 | Radius, spacing and fixed colours | 44 | everywhere, mostly unseen | token sweep with `rounded-2xl` for 10px, `avatarColour`, one workspace palette, `bg-scrim` | S |

### Proposed fix tasks in order

1. Undefined colour classes, with a check for them (rank 1).
2. The raw tag check with today's counts as the ceiling (step 5 of the task), so nothing new is added while the rest is fixed.
3. Text link in the kit and every caller (rank 2).
4. Errors, warnings, empty and loading states (ranks 5 and 7).
5. Page header, section headings, cards and zones (ranks 3 and 4).
6. Tags, status colours and decision markers (ranks 6 and 10), after the cell review work is merged.
7. Buttons, chips and inputs (ranks 8 and 9).
8. Tables, lists, rows and disclosures (ranks 11, 12 and 13).
9. Upload screen pieces (rank 14).
10. Surfaces, cards, menus and dialogs over the slide (ranks 15 and 16).
11. Token sweep (rank 17).

### Recheck after merge

A `*` in the finding table marks a lead on the AI runs page, the project's Review tasks and settings files, the cell review screens, the tour, help or sign off, which unmerged worktrees were changing on 2026-12-24. 24 accepted leads carry it. Open those again before fixing.

### Allowed files for the check that stops new raw tags

A file list alone would let new tags into an allowed file, so the check should hold a highest count per file and tag, and fail when a count rises or a file is not listed.

| File under `apps/web/src` | Allowed | Reason |
|---|---|---|
| `screens/review/type-bar.tsx` | 2 button | floating bar sized to a cell on the slide |
| `screens/review/redraw-layer.tsx` | 1 button | close point drawn on the outline |
| `screens/review/inspector-dock.tsx` | 1 button | pull tab on the canvas edge |
| `screens/review/object-card.tsx` | 1 button | cell counter pill, while the decision dot moves to the kit |
| `screens/viewer-tools/measure-canvas.tsx` | 1 button | ruler handle on the slide |
| `annotations/comment-anchors.tsx` | 1 button | comment pin on the slide |
| `annotations/pin-layer.tsx` | 1 button | comment pin on the slide |
| `annotations/layers-tree.tsx` | 2 button, 1 input | virtual tree rows and the native colour picker |
| `annotations/text-layer.tsx` | 1 input | text typed on the slide |
| `annotations/count-panel.tsx` | 1 button | count row that filters |
| `viewer/pane-turn.tsx` | 1 input | degree field inside the pill over the slide |
| `screens/home/home-screen.tsx` | 4 button | tiles, checklist row and figure that are buttons |
| `screens/home/cards.tsx` | 1 button | card body as a button |
| `screens/my-work/task-card.tsx` | 1 button | subgrid task row |
| `screens/my-work/to-review-tab.tsx` | 1 button | activity card as a button |
| `screens/project/slides-tab.tsx` | 1 button | wrapper around the result set chips |
| `screens/onboarding/auth-inputs.tsx` | 1 input | hidden one time code field over the display boxes |
| `screens/evaluation/report-pages.tsx` | 3 table | print sheet at paper point sizes |
| `routes/flow-map.walkthrough.index.tsx` | 1 table | prototype walkthrough |
| `screens/input-traces/input-traces.tsx` | 7 button, 1 input | developer recording tool |
| `screens/hotkeys-spike/hotkeys-spike.tsx` | 1 input | developer spike |
| `screens/worklist-spike/worklist-spike.tsx` | 3 table | virtual table benchmark |

The kit itself (`packages/ui`) is outside the check.

### Matters of taste for the owner

1. Page titles. (a) One look everywhere, Admin and Evaluation included, at the page title size with the slight tightening. (b) Admin keeps its smaller title. (c) Leave as is. Recommended (a).
2. Legend markers. (a) Round dots mean decisions and small squares mean classes and layers, everywhere. (b) Squares for all. Recommended (a).
3. Card surface. Hand written cards use the chrome colour with a thin line, `Zone` uses the section surface. (a) Everything takes the `Zone` look. (b) The kit gets a chrome card variant and Home keeps its look. Recommended (a).
4. Text links. (a) Underline only on hover, everywhere. (b) Always underlined inside a sentence, and on hover when the link stands alone. Recommended (b), because a link inside prose is otherwise told apart by colour only.
5. Controls over the slide, today `black/60`, `black/70`, `rgb(17 17 17/0.72)` and, on the compare panel, `white/10` that vanishes in the light theme. (a) One dark surface over the slide in both themes, while panels follow the theme. (b) Everything follows the theme. Recommended (a).

## Interpretation

The leads were worth checking, since about three in four stand. Most of the drift is in four habits, which are link buttons, inline error lines, cards written as class strings and small pills. The kit is missing a few small things (a usable link, a page header, an empty line, a chip with a dot) more than large components. `apps/web` writes fewer arbitrary values than the kit does, so a token rule for the app alone would not make the two match.

## Follow-ups

The fix tasks above are proposals for the lead, and no backlog task, decision entry or code was changed here. `TODO`: the raw tag counts after the fixes, the owner's answers to the five questions, and a picture comparison of page headers, toolbars and drawers once the unmerged screens are in.

## Every checked finding

Numbers 0 to 299 are the Gemini leads in slice order, `N1` and up were added here. The group is a short name: link (text links), header (page titles and headings), card, error, banner (ranked with errors), tag, empty, button, chip, input, decision, list, table, row and fold (rows and disclosures), upload, slide (surfaces over the slide), float and dialog (floating cards, menus, dialogs), token. Paths are under `apps/web/src` unless they start with `packages`.

| # | Place | Outcome | Group | Fix or reason |
|---|---|---|---|---|
| 0 | screens/home/home-screen.tsx:225 | right |  | custom by design |
| 1 | screens/my-work/finished-section.tsx:101 | accepted | link | kit text link (Button link variant fixed first) |
| 2 | screens/my-work/finished-section.tsx:72 | accepted | fold | FoldingZone with optional summary and a plain style |
| 3 | screens/my-work/task-card.tsx:36 | right |  | custom by design |
| 4 | screens/project/tasks-tab.tsx:406* | accepted | row | title that opens details: link with neutral tone |
| 5 | screens/project/slides-tab.tsx:940 | accepted | link | kit text link (Button link variant fixed first) |
| 6 | screens/project/settings-tab.tsx:261* | accepted | link | kit text link (Button link variant fixed first) |
| 7 | screens/review/guided-review.tsx:735* | accepted | link | kit text link, quiet tone with icon |
| 8 | screens/review/first-read-notice.tsx:33 | accepted | link | kit text link (Button link variant fixed first) |
| 9 | screens/review/about-task.tsx:29 | accepted | fold | FoldingZone with optional summary and a plain style |
| 10 | screens/review/object-card.tsx:77* | right |  | custom by design |
| 11 | screens/review/type-bar.tsx:82* | right |  | custom by design |
| 12 | screens/review/inspector-dock.tsx:58 | right |  | custom by design |
| 13 | screens/review/redraw-layer.tsx:60 | right |  | custom by design |
| 14 | viewer/live-top-bar.tsx:306 | accepted | button | kit Button or IconButton |
| 15 | viewer/no-classes-card.tsx:28 | accepted | link | kit text link (Button link variant fixed first) |
| 16 | viewer/compare-panes.tsx:580 | accepted | button | kit Button or IconButton |
| 17 | viewer/pane-turn.tsx:73 | accepted | slide | Button with an on-slide tone |
| 18 | viewer/picked-cell-retype.tsx:97 | accepted | chip | kit chip with colour dot and count (extend FilterChip) |
| 19 | viewer/stage-focus.tsx:45 | accepted | button | one KeycapButton |
| 20 | viewer/annotate-task-panel.tsx:900 | accepted | row | one ObjectRow for the annotate object list |
| 21 | viewer/annotate-task-panel.tsx:974 | accepted | chip | kit chip with colour dot and count (extend FilterChip) |
| 22 | screens/disagreements/queue-screen.tsx:1014 | accepted | link | kit text link (Button link variant fixed first) |
| 23 | screens/ai-runs/ai-runs-screen.tsx:269* | accepted | link | kit text link |
| 24 | screens/ai-runs/ai-runs-screen.tsx:391* | accepted | row | title that opens details: link with neutral tone |
| 25 | shell/shell-jobs.tsx:170 | accepted | link | kit text link (Button link variant fixed first) |
| 26 | screens/evaluation/evaluation-screen.tsx:498 | accepted | link | kit text link (Button link variant fixed first) |
| 27 | screens/upload/parts.tsx:99 | accepted | link | kit text link (Button link variant fixed first) |
| 28 | screens/upload/live-wizard.tsx:1198 | accepted | button | kit Button or IconButton |
| 29 | screens/upload/files-step.tsx:260 | accepted | upload | one DropZone (promote FileDropZone) |
| 30 | screens/new-task/steps.tsx:68 | accepted | link | kit text link (Button link variant fixed first) |
| 31 | screens/new-task/how-step.tsx:211 | accepted | fold | FoldingZone with optional summary and a plain style |
| 32 | screens/new-task/slide-order-list.tsx:94 | accepted | button | kit Button or IconButton |
| 33 | screens/search/search-screen.tsx:166 | accepted | row | export the command palette row as CommandRow |
| 34 | screens/admin/common.tsx:49 | accepted | link | kit text link (Button link variant fixed first) |
| 35 | screens/small-modals.tsx:148 | accepted | link | kit text link (Button link variant fixed first) |
| 36 | screens/onboarding/auth-inputs.tsx:52 | accepted | button | IconButton size xs |
| 37 | annotations/layers-tree.tsx:340 | accepted | button | IconButton size xs |
| 38 | annotations/smart-typing.tsx:115 | accepted | chip | contextChip string becomes a ContextChip component |
| 39 | flow-map/prototype-bar.tsx:64 | right |  | prototype walkthrough bar, not product UI |
| 40 | screens/search/search-screen.tsx:126 | accepted | input | SearchField (add a large size) |
| 41 | screens/onboarding/auth-inputs.tsx:39 | accepted | input | InputGroup |
| 42 | screens/onboarding/auth-inputs.tsx:79 | right |  | hidden one time code input over display boxes, single place |
| 43 | screens/onboarding/sign-up-screen.tsx:216 | accepted | input | kit group wrapper for ChoiceTile |
| 44 | screens/onboarding/setup-screen.tsx:319 | accepted | input | kit group wrapper for ChoiceTile |
| 45 | screens/settings/settings-screen.tsx:911* | accepted | input | Input |
| 46 | screens/settings/shortcuts-section.tsx:453 | accepted | input | Select, the button shows a chevron but cycles on click |
| 47 | screens/settings/row-controls.tsx:57 | accepted | input | one SliderRow with steps and readout |
| 48 | feedback/feedback-dialog.tsx:112 | accepted | input | Checkbox |
| 49 | screens/new-task/task-edit-screen.tsx:373 | accepted | input | DatePicker |
| 50 | screens/new-task/slide-picker.tsx:75 | accepted | input | SearchField (add a large size) |
| 51 | screens/new-task/modals.tsx:58 | accepted | input | SearchField (add a large size) |
| 52 | screens/new-task/reviewers-step.tsx:246 | accepted | input | Checkbox |
| 53 | screens/new-task/reviewers-step.tsx:306 | accepted | input | NumberStepper with a wider input |
| 54 | screens/annotate-task/new-annotate-task.tsx:325 | accepted | input | Checkbox |
| 55 | screens/annotate-task/new-annotate-task.tsx:368 | accepted | input | Checkbox |
| 56 | screens/viewer/object-table.tsx:75 | accepted | input | SearchField (add a large size) |
| 57 | viewer/stage-guided-view.tsx:105 | accepted | button | one ZoomStepper |
| 58 | viewer/stage-display.tsx:126 | accepted | input | one SliderRow with steps and readout |
| 59 | annotations/layers-tree.tsx:275 | accepted | input | Input |
| 60 | annotations/layers-tree.tsx:256 | right |  | native colour input or control drawn on the slide |
| 61 | annotations/reference-picker.tsx:45 | accepted | float | MentionPicker row without a person avatar |
| 62 | results/painted-map-layer.tsx:282 | accepted | input | Input |
| 63 | annotations/text-layer.tsx:198 | right |  | native colour input or control drawn on the slide |
| 64 | viewer/pane-turn.tsx:89 | right |  | native colour input or control drawn on the slide |
| 65 | screens/viewer/swipe-divider.tsx:29 | right |  | native colour input or control drawn on the slide |
| 66 | screens/review/inspector-dock.tsx:129 | right |  | native colour input or control drawn on the slide |
| 67 | screens/project/slides-empty.tsx:58 | accepted | input | one FileTrigger for hidden file inputs |
| 68 | screens/admin/join-settings.tsx:109 | accepted | input | RadioGroup swatch variant |
| 69 | screens/developer/developer-screen.tsx:404 | accepted | input | RadioGroup |
| 70 | study/console-participants.tsx:242 | accepted | input | Checkbox |
| 71 | study/trace/replay-panel.tsx:351 | accepted | input | Slider |
| 72 | routes/issue-pages.$kind.tsx:68 | accepted | input | Input |
| 73 | screens/input-traces/input-traces.tsx:222 | right |  | developer spike page |
| 74 | screens/hotkeys-spike/hotkeys-spike.tsx:61 | right |  | developer spike page |
| 75 | screens/review/viewer-frame.tsx:475* | accepted | list | extend RegionRow with score and status |
| 76 | screens/review/viewer-frame.tsx:299* | accepted | list | VizKey |
| 77 | screens/viewer/objects-panel.tsx:78 | accepted | list | extend RegionRow |
| 78 | screens/viewer/viewer-canvas-parts.tsx:97 | accepted | list | FactList with optional icon |
| 79 | viewer/annotate-task-panel.tsx:876 | accepted | list | ClassCounts |
| 80 | viewer/annotate-task-panel.tsx:892 | accepted | row | one ObjectRow for the annotate object list |
| 81 | viewer/stage-result-cells.tsx:699 | accepted | list | VizKey |
| 82 | viewer/stage-result-cells.tsx:429 | accepted | list | FactList with optional icon |
| 83 | annotations/layers-tree.tsx:222 | right |  | virtualized tree or spacer row |
| 84 | screens/my-work/all-slides-tab.tsx:329 | right |  | virtualized tree or spacer row |
| 85 | screens/project/settings-tab.tsx:58* | accepted | list | SettingRow |
| 86 | screens/project/task-details-drawer.tsx:251* | accepted | list | ReviewerRow compact |
| 87 | screens/new-task/reviewers-step.tsx:180 | accepted | table | kit Table |
| 88 | screens/new-task/send-step.tsx:206 | accepted | list | FactList |
| 89 | screens/new-task/parts.tsx:190 | accepted | list | SettingRow with a control slot |
| 90 | screens/annotate-task/new-annotate-task.tsx:318 | accepted | list | one CheckCardList |
| 91 | screens/upload/overlays.tsx:244 | accepted | table | kit Table |
| 92 | screens/upload/check-step.tsx:302 | accepted | table | kit Table for the column mapping grid |
| 93 | screens/upload/check-step.tsx:271 | accepted | table | kit Table |
| 94 | screens/upload/progress-step.tsx:45 | accepted | upload | JobStepList without a bar |
| 95 | screens/upload/progress-step.tsx:198 | accepted | upload | JobSlideList and JobSlideRow (extend) |
| 96 | screens/upload/live-wizard.tsx:1169 | accepted | upload | JobSlideList and JobSlideRow (extend) |
| 97 | screens/upload/parts.tsx:71 | accepted | upload | one ListCard |
| 98 | screens/evaluation/rescore-panel.tsx:35 | accepted | table | kit Table |
| 99 | screens/evaluation/report-pages.tsx:128 | right |  | print sheet table at paper point sizes |
| 100 | screens/shared-report/shared-report-screen.tsx:73 | accepted | table | kit Table |
| 101 | screens/dataset/dataset-screen.tsx:255 | accepted | list | extend ClassBars (formatted value, optional swatch) |
| 102 | screens/ai-runs/ai-run-drawer.tsx:38* | accepted | list | FactList with optional icon |
| 103 | screens/ai-runs/ai-run-drawer.tsx:285* | accepted | list | extend ClassBars (formatted value, optional swatch) |
| 104 | screens/admin/sections.tsx:583 | accepted | list | SettingRow with a control slot |
| 105 | screens/kpi/timing-parts.tsx:45 | accepted | list | extend ClassBars (formatted value, optional swatch) |
| 106 | screens/onboarding/invite-screen.tsx:230 | accepted | list | FactList |
| 107 | study/console-participants.tsx:197 | accepted | table | kit Table |
| 108 | study/study-results-panel.tsx:49 | accepted | table | kit Table |
| 109 | study/study-results-panel.tsx:235 | accepted | table | kit Table |
| 110 | study/study-screen.tsx:497 | accepted | table | kit Table |
| 111 | screens/developer/bench-section.tsx:122 | accepted | table | kit Table |
| 112 | screens/developer/developer-screen.tsx:183 | accepted | table | kit Table |
| 113 | routes/flow-map.walkthrough.index.tsx:36 | right |  | prototype walkthrough index |
| 114 | screens/worklist-spike/worklist-spike.tsx:168 | right |  | benchmark spike |
| 115 | screens/home/cards.tsx:13 | accepted | card | Zone |
| 116 | screens/home/home-screen.tsx:321 | accepted | card | Zone highlight |
| 117 | screens/home/home-screen.tsx:566 | accepted | card | Zone |
| 118 | screens/home/home-screen.tsx:67 | accepted | header | one SectionHeading |
| 119 | screens/home/home-screen.tsx:78 | accepted | card | one hero card for the resume panels |
| 120 | screens/home/home-screen.tsx:228 | right |  | custom by design |
| 121 | screens/my-work/parts.tsx:167 | accepted | card | Card based preview panel |
| 122 | screens/my-work/parts.tsx:23 | accepted | banner | Banner info inline |
| 123 | screens/my-work/parts.tsx:87 | accepted | card | InspectorCard |
| 124 | screens/my-work/finished-section.tsx:74 | accepted | fold | FoldingZone with optional summary and a plain style |
| 125 | screens/my-work/task-card.tsx:31 | right |  | custom by design |
| 126 | screens/project/task-details-drawer.tsx:38* | accepted | card | one DrawerSection |
| 127 | screens/project/slides-empty.tsx:26 | accepted | upload | one DropZone (promote FileDropZone) |
| 128 | screens/review/about-task.tsx:25 | accepted | fold | FoldingZone with optional summary and a plain style |
| 129 | screens/review/comments-on-ids.tsx:162 | accepted | float | ThreadPopover (title slot) |
| 130 | screens/review/comments-on-ids.tsx:187 | accepted | float | SmartMinimap |
| 131 | screens/review/slide-still.tsx:605 | accepted | float | SmartMinimap |
| 132 | screens/review/object-card.tsx:226* | accepted | card | Zone |
| 133 | screens/review/object-card.tsx:628* | accepted | card | Zone plain with a top divider |
| 134 | screens/review/inspector-dock.tsx:119 | wrong |  | dock wrapper that composes the panel, not a second SidePanel |
| 135 | viewer/inspector-slots.tsx:15 | accepted | card | Zone |
| 136 | viewer/stage-opinion.tsx:493 | accepted | card | Zone |
| 137 | viewer/compare-panes.tsx:540 | accepted | float | one floating stage card |
| 138 | viewer/stage-result-cells.tsx:829 | accepted | card | InspectorCard |
| 139 | annotations/layers-panel.tsx:118 | accepted | card | Zone |
| 140 | annotations/count-panel.tsx:23 | accepted | card | Zone |
| 141 | measure/measurement-list.tsx:62 | accepted | card | Zone |
| 142 | devices/device-legend.tsx:42 | accepted | float | one floating stage card |
| 143 | results/add-result-set.tsx:282 | accepted | float | one floating stage card |
| 144 | screens/viewer/object-table.tsx:60 | right |  | custom by design |
| 145 | annotations/target-composer.tsx:41 | right |  | custom by design |
| 146 | screens/disagreements/queue-screen.tsx:476 | accepted | card | Zone |
| 147 | screens/disagreements/queue-screen.tsx:612 | accepted | card | Zone |
| 148 | screens/shared-report/shared-report-screen.tsx:55 | accepted | card | Zone |
| 149 | screens/new-task/how-step.tsx:207 | accepted | fold | FoldingZone with optional summary and a plain style |
| 150 | screens/new-task/send-step.tsx:269 | accepted | card | Zone |
| 151 | screens/upload/parts.tsx:76 | accepted | upload | one ListCard |
| 152 | screens/kpi/timing-parts.tsx:16 | accepted | card | Zone |
| 153 | shell/survey-prompt.tsx:129 | accepted | float | one corner card |
| 154 | study/participant-screen.tsx:51 | accepted | card | one centred page card |
| 155 | shell/account-menu.tsx:84 | accepted | dialog | DropdownMenuGroup and DropdownMenuLabel |
| 156 | shell/survey-prompt.tsx:128 | accepted | float | one corner card |
| 157 | session/second-factor-screen.tsx:13 | accepted | dialog | LockCard with a body slot |
| 158 | screens/upload/overlays.tsx:198 | accepted | dialog | SmallModal with a wider size |
| 159 | screens/evaluation/pdf-overlay.tsx:107 | accepted | dialog | Dialog, the overlay has no focus handling |
| 160 | screens/disagreements/queue-screen.tsx:347 | right |  | full view layout, floating bar or notice on the slide |
| 161 | screens/review/comments-on-ids.tsx:161 | accepted | float | ThreadPopover (title slot) |
| 162 | viewer/stage-opinion.tsx:256 | wrong |  | already the kit Dialog |
| 163 | screens/review/type-bar.tsx:70* | right |  | full view layout, floating bar or notice on the slide |
| 164 | viewer/compare-panes.tsx:539 | wrong |  | a docked panel, not a popover (see the floating stage card) |
| 165 | viewer/compare-panes.tsx:652 | right |  | full view layout, floating bar or notice on the slide |
| 166 | viewer/compare-panes.tsx:475 | right |  | full view layout, floating bar or notice on the slide |
| 167 | results/stage-result-adding.tsx:97 | accepted | float | DropOverlay with its own words |
| 168 | results/add-result-set.tsx:281 | accepted | float | one floating stage card |
| 169 | annotations/comment-anchors.tsx:149 | accepted | dialog | DropdownMenu with an anchor point |
| 170 | annotations/reference-picker.tsx:45 | accepted | float | MentionPicker row without a person avatar |
| 171 | annotations/target-composer.tsx:41 | right |  | anchored to slide points, tour or study harness |
| 172 | annotations/pin-thread.tsx:119 | right |  | anchored to slide points, tour or study harness |
| 173 | annotations/context-bar.tsx:221 | right |  | anchored to slide points, tour or study harness |
| 174 | annotations/smart-typing.tsx:190 | right |  | anchored to slide points, tour or study harness |
| 175 | annotations/ai-layer.tsx:546 | right |  | anchored to slide points, tour or study harness |
| 176 | app-tour/tour-host.tsx:277* | right |  | anchored to slide points, tour or study harness |
| 177 | study/participant-host.tsx:365 | right |  | anchored to slide points, tour or study harness |
| 178 | study/participant-host.tsx:291 | right |  | anchored to slide points, tour or study harness |
| 179 | viewer/performance-hud.tsx:63 | accepted | float | PerformanceHud with corner and close |
| 180 | shell/bell.tsx:173 | accepted | tag | CountBadge attention |
| 181 | screens/home/home-screen.tsx:269 | right |  | dot, figure or label with its own meaning, often on the slide |
| 182 | screens/home/home-screen.tsx:399 | right |  | dot, figure or label with its own meaning, often on the slide |
| 183 | screens/project/slides-tab.tsx:900 | accepted | tag | CategoryTag info |
| 184 | screens/project/slides-tab.tsx:924 | accepted | tag | ResultSetTag that wraps |
| 185 | screens/project/slides-tab.tsx:101 | accepted | tag | Person with a subTone |
| 186 | screens/project/slides-tab.tsx:1031 | accepted | error | StatusTag bad (also an undefined colour class) |
| 187 | screens/project/add-person-dialog.tsx:54 | accepted | error | InlineError (also an undefined colour class) |
| 188 | screens/review/object-card.tsx:88* | accepted | decision | one DecisionBadge |
| 189 | screens/review/object-card.tsx:147* | right |  | single purpose counter pill and output chip |
| 190 | screens/review/object-card.tsx:657* | accepted | decision | one DecisionBadge |
| 191 | screens/review/object-card.tsx:585* | accepted | error | InlineError warn with icon, role status |
| 192 | screens/review/cell-count-chip.tsx:49* | right |  | single purpose counter pill and output chip |
| 193 | screens/review/confidence-chip.tsx:19 | right |  | dot, figure or label with its own meaning, often on the slide |
| 194 | screens/review/viewer-frame.tsx:302* | accepted | decision | one DecisionDot |
| 195 | screens/review/viewer-frame.tsx:561* | accepted | decision | an added tone token in place of #93c5fd |
| 196 | screens/review/slide-still.tsx:501 | accepted | slide | one on-slide notice pill |
| 197 | screens/review/slide-still.tsx:519 | right |  | dot, figure or label with its own meaning, often on the slide |
| 198 | screens/review/slide-still.tsx:632 | right |  | dot, figure or label with its own meaning, often on the slide |
| 199 | screens/review/comments-on-ids.tsx:156 | right |  | dot, figure or label with its own meaning, often on the slide |
| 200 | viewer/stage-opinion.tsx:405 | accepted | tag | one StatusIconCircle (219 also uses an undefined colour) |
| 201 | viewer/live-top-bar.tsx:408 | accepted | error | InlineError or at least text-bad, text-danger does not exist |
| 202 | viewer/picked-cell-retype.tsx:100 | accepted | chip | kit chip with colour dot and count (extend FilterChip) |
| 203 | viewer/picked-cell-retype.tsx:113 | accepted | error | InlineError with a retry action (undefined colour class) |
| 204 | viewer/annotate-task-panel.tsx:907 | accepted | tag | ObjectIdTag |
| 205 | viewer/annotate-task-panel.tsx:974 | accepted | chip | kit chip with colour dot and count (extend FilterChip) |
| 206 | annotations/count-panel.tsx:52 | accepted | tag | Keycap |
| 207 | annotations/layers-tree.tsx:322 | right |  | single comment count button in the tree |
| 208 | presence/live-cursor.tsx:37 | right |  | dot, figure or label with its own meaning, often on the slide |
| 209 | devices/device-legend.tsx:55 | accepted | tag | CategoryTag |
| 210 | screens/disagreements/queue-screen.tsx:905 | accepted | banner | Banner warn inline |
| 211 | screens/ai-runs/ai-runs-screen.tsx:72* | accepted | tag | StatusTag |
| 212 | screens/dataset/dataset-screen.tsx:541 | accepted | tag | CategoryTag with a lock icon |
| 213 | screens/upload/parts.tsx:191 | accepted | error | ReadinessRow |
| 214 | screens/new-task/parts.tsx:26 | accepted | error | InlineError |
| 215 | screens/new-task/reviewers-step.tsx:233 | accepted | tag | StatusTag warn |
| 216 | screens/kpi/task-timing-panel.tsx:152 | accepted | tag | CategoryTag |
| 217 | screens/developer/bench-section.tsx:154 | wrong |  | inline code, not a tag |
| 218 | study/console-participants.tsx:52 | accepted | tag | StatusTag with outline and dashed looks |
| 219 | study/participant-host.tsx:374 | accepted | tag | one StatusIconCircle (219 also uses an undefined colour) |
| 220 | screens/home/home-screen.tsx:565 | accepted | empty | InlineState |
| 221 | screens/home/home-screen.tsx:583 | accepted | empty | InlineState |
| 222 | screens/home/home-screen.tsx:627 | accepted | header | PageHeader with its own skeleton |
| 223 | screens/home/home-screen.tsx:486 | right |  | a layout skeleton built from kit parts |
| 224 | screens/my-work/parts.tsx:23 | accepted | banner | Banner info inline |
| 225 | screens/my-work/to-review-tab.tsx:290 | accepted | empty | one EmptyLine |
| 226 | screens/project/slide-delete-dialog.tsx:95 | accepted | error | SmallModal error prop |
| 227 | screens/project/add-person-dialog.tsx:54 | accepted | error | InlineError (also an undefined colour class) |
| 228 | screens/notifications/notifications-screen.tsx:34 | accepted | empty | NotificationsSkeleton rows only |
| 229 | screens/notifications/notifications-screen.tsx:112 | accepted | empty | export NotificationsEmpty |
| 230 | screens/search/search-screen.tsx:145 | accepted | empty | one EmptyLine |
| 231 | screens/upload/progress-step.tsx:60 | accepted | upload | JobStepList |
| 232 | screens/upload/progress-step.tsx:198 | accepted | upload | JobSlideList and JobSlideRow (extend) |
| 233 | screens/upload/link-import.tsx:157 | accepted | error | InlineError |
| 234 | screens/upload/watched-folder.tsx:115 | accepted | error | InlineError |
| 235 | screens/disagreements/queue-screen.tsx:425 | accepted | empty | InlineState |
| 236 | screens/disagreements/queue-screen.tsx:905 | accepted | banner | Banner warn inline |
| 237 | screens/dataset/dataset-screen.tsx:833 | accepted | banner | Banner bad inline (bg-surface does not exist) |
| 238 | screens/dataset/dataset-screen.tsx:921 | accepted | empty | InlineState |
| 239 | screens/evaluation/report-pages.tsx:120 | right |  | print placeholder or status on the slide |
| 240 | screens/review/object-comments.tsx:171 | accepted | error | InlineError |
| 241 | viewer/annotate-task-panel.tsx:1095 | accepted | error | InlineError |
| 242 | viewer/picked-cell-retype.tsx:113 | accepted | error | InlineError with a retry action (undefined colour class) |
| 243 | viewer/stage-shape-edit.tsx:239 | accepted | error | InlineError |
| 244 | results/add-result-set.tsx:321 | accepted | error | InlineError |
| 245 | annotations/layers-panel.tsx:187 | accepted | error | InlineError |
| 246 | viewer/live-top-bar.tsx:408 | accepted | error | InlineError or at least text-bad, text-danger does not exist |
| 247 | gpu/gpu-wait-notice.tsx:29 | right |  | print placeholder or status on the slide |
| 248 | viewer/tile-loading.tsx:136 | right |  | print placeholder or status on the slide |
| 249 | screens/review/slide-still.tsx:499 | accepted | slide | one on-slide notice pill |
| 250 | screens/new-task/parts.tsx:11 | accepted | error | FormField footer (error, help, count) |
| 251 | screens/new-task/parts.tsx:41 | accepted | error | InlineError warn without the alert role |
| 252 | screens/annotate-task/new-annotate-task.tsx:454 | accepted | error | InlineError |
| 253 | screens/sign-off/sign-off-screen.tsx:263* | accepted | error | InlineError |
| 254 | session/fresh-sign-in-modal.tsx:99 | accepted | error | FormField footer (error, help, count) |
| 255 | screens/settings/shortcuts-section.tsx:477 | accepted | empty | one empty note box or InlineState |
| 256 | screens/admin/connect-model.tsx:348 | wrong |  | the loader there is already the kit Loader |
| 257 | screens/flow-query-state.tsx:24 | accepted | error | InlineError or Banner |
| 258 | shell/issue-pages.tsx:17 | accepted | empty | reuse the shell IssuePage in admin and study join |
| 259 | study/study-screen.tsx:319 | accepted | banner | Banner warn inline |
| 260 | shell/workspace-switcher.tsx:13 | accepted | token | one workspace colour list in the kit |
| 261 | session/second-factor-screen.tsx:13 | accepted | dialog | bg-scrim |
| 262 | session/second-factor-screen.tsx:13 | right |  | stacking order, nothing visible differs |
| 263 | screens/onboarding/sign-in-screen.tsx:66 | accepted | token | one token for the dark sign in backdrop |
| 264 | screens/home/home-screen.tsx:78 | accepted | token | radius token (10px is rounded-2xl, 14px and 5px are off scale) |
| 265 | screens/home/home-screen.tsx:86 | accepted | token | radius token (10px is rounded-2xl, 14px and 5px are off scale) |
| 266 | screens/home/home-screen.tsx:269 | right |  | dot on a thumbnail, fixed contrast |
| 267 | screens/home/home-screen.tsx:232 | accepted | token | Hint or one leading token for 1.45 |
| 268 | screens/home/home-screen.tsx:355 | wrong |  | no token exists and the kit uses the same 1.5px |
| 269 | screens/my-work/my-work-screen.tsx:121 | accepted | header | PageHeader |
| 270 | screens/my-work/parts.tsx:181 | accepted | token | radius token (10px is rounded-2xl, 14px and 5px are off scale) |
| 271 | screens/project/slides-tab.tsx:900 | accepted | tag | CategoryTag info |
| 272 | screens/project/slides-tab.tsx:1065 | wrong |  | no density token gives that value |
| 273 | screens/project/settings-zones.tsx:160* | wrong |  | radius tokens are 4px and the kit itself uses 3px swatches |
| 274 | screens/dataset/dataset-screen.tsx:112 | accepted | token | bg-ok/55 and bg-accent/55 |
| 275 | screens/upload/parts.tsx:235 | wrong |  | an illustration of an outline on a slide |
| 276 | screens/upload/files-step.tsx:176 | right |  | computed tree indent |
| 277 | viewer/live-top-bar.tsx:81 | accepted | token | one slide paper colour token |
| 278 | screens/review/object-card.tsx:42* | accepted | decision | one decision ink token |
| 279 | screens/review/guided-parts.tsx:108* | accepted | token | accent tokens |
| 280 | viewer/stage-guided-view.tsx:81 | accepted | slide | one on-slide surface token |
| 281 | viewer/compare-panes.tsx:483 | accepted | slide | theme surface, white/10 disappears on the light panel |
| 282 | viewer/stage-slide-marks.tsx:101 | accepted | slide | one on-slide surface token |
| 283 | viewer/viewed-peek.tsx:178 | wrong |  | drawn on the slide, needs a fixed colour |
| 284 | screens/review/slide-still.tsx:630 | wrong |  | MapArea is a map shape, this is a dot on a still |
| 285 | screens/review/comments-on-ids.tsx:156 | wrong |  | fixed black tag on the slide is deliberate |
| 286 | screens/viewer/full-viewer.tsx:280* | wrong |  | divider between two slide panes is deliberate |
| 287 | screens/viewer-tools/cell-focus.tsx:123 | wrong |  | canvas token is light grey in the light theme |
| 288 | screens/review/object-comments.tsx:54 | accepted | token | avatarColour(5) |
| 289 | screens/admin/join-settings-model.ts:3 | accepted | token | one workspace colour list in the kit |
| 290 | screens/palette.ts:1 | right |  | data palettes, print ink or on-slide contrast |
| 291 | screens/settings/feel-preview.tsx:220 | accepted | token | size-16, h-30 and w-70 |
| 292 | screens/evaluation/report-pages.tsx:120 | right |  | data palettes, print ink or on-slide contrast |
| 293 | annotations/smart-layer.tsx:101 | wrong |  | theme colours are pale on tissue in the dark theme |
| 294 | annotations/text-layer.tsx:187 | right |  | data palettes, print ink or on-slide contrast |
| 295 | presence/live-cursor.tsx:33 | right |  | data palettes, print ink or on-slide contrast |
| 296 | screens/viewer/layer-views.tsx:15 | right |  | data palettes, print ink or on-slide contrast |
| 297 | flow-map/prototype-bar.tsx:22 | right |  | data palettes, print ink or on-slide contrast |
| 298 | routes/issue-states.tsx:115 | wrong |  | 7px is not on the scale, developer gallery |
| 299 | screens/developer/developer-screen.tsx:412 | wrong |  | developer page sizes, nothing visible differs |
| N1 | annotations/target-composer.tsx:63 | accepted | link | kit text link |
| N2 | annotations/smart-layer.tsx:791 | accepted | link | kit text link |
| N3 | measure/measurement-list.tsx:132 | accepted | link | kit text link, quiet tone |
| N4 | annotations/context-bar.tsx:44 | accepted | chip | kit chip with colour dot |
| N5 | devices/device-legend.tsx:23 | accepted | button | kit Button |
| N6 | every file using text-danger, text-good or bg-surface | accepted | error | 22 places name a colour that does not exist |
| N7 | screens/admin/common.tsx, screens/upload/parts.tsx, screens/new-task/steps.tsx | accepted | link | three copies of TextLink and three link class strings |
| N8 | packages/ui/src/components/button.tsx | accepted | link | variant link keeps the 32px height and 12px padding, size overrides it |
| N9 | 8 page titles with tracking, 2 without, admin and evaluation smaller | accepted | header | no PageHeader in the kit |
| N10 | apps/web/src | accepted | button | IconButton is used 0 times, 48 lines set an icon size on Button by hand |
| N11 | annotations/count-panel.tsx:36 | right |  | row in a count list that filters |
| N12 | annotations/comment-anchors.tsx:42 | right |  | pin on the slide |
| N13 | annotations/layers-tree.tsx:291 | right |  | tree row name |
| N14 | annotations/pin-layer.tsx:544 | right |  | pin on the slide |
| N15 | screens/home/home-screen.tsx:252 | right |  | project card as a button |
| N16 | screens/home/home-screen.tsx:344 | right |  | getting started checklist row |
| N17 | screens/home/home-screen.tsx:408 | right |  | figure as a button |
| N18 | screens/home/cards.tsx:45 | right |  | card body as a button |
| N19 | screens/my-work/to-review-tab.tsx:109 | right |  | activity card as a button |
| N20 | screens/project/slides-tab.tsx:910 | right |  | wrapper that opens the result sets |
| N21 | screens/viewer-tools/measure-canvas.tsx:78 | right |  | ruler handle on the slide |
