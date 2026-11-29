# 0449. A slide outside a task opens in Look, and governed work stays in tasks

- Date: 2026-11-29
- Status: Accepted
- Deciders: the owner, by decision 188 (what a slide opened outside a task is for), option C, on advice from Fable
- Backlog: PROTO-234, PROTO-235, PROTO-236, PROTO-237, PROTO-238, PROTO-239

## Context

The owner asked on 2026-11-29 what the point is of opening a slide and its results outside a task when nothing there can be edited. Outside a task, `viewerAccessOf` in `apps/web/src/viewer/viewer-access.ts` gives a project owner or researcher edit access and `pickedModeOf` in `apps/web/src/viewer/viewer-mode.ts` opens Annotate with the full drawing rail. Drawings and rulers save as slide annotations with no task, which everyone who reads the slide sees and the slide export includes, with version rows but no audit. Comment threads (ADR 0230, threads on any slide with an optional task) and Run a model work there. AI cells and regions cannot be retyped, reshaped or decided on without a task, because ADR 0079 (the reviewed layer) and ADR 0237 (annotate tasks on one shared layer) keep result sets unchanged and put every change in a task. So the view looked like a workplace whose output fed nothing.

## Options considered

1. A light viewer only. Look, measure, comment, compare result sets, run a model and start a task, with every drawing tool hidden. Small, but it drops the taskless slide drawings that search, exports and `drawn_sources.py` already read, so they would need hiding or a migration.
2. Full free editing outside tasks, AI objects included. It needs a third edit store beside `review_edits` and the task shared layer, has no blinding, sign-off or audit, and opens a second unsigned path into training data, against ADR 0078 (review task model) and ADR 0247 (annotate slide checks and sign-off). Large.
3. One viewer that opens in Look outside a task, with the taskless layer kept and named as slide notes. Small to medium, and nothing is deleted.

## Decision

Option 3. A slide opened outside a task opens in Look. Open, Show and Compare land there with the chosen result set or the compare layout. Look offers measure, comment, run a model and Start a task with this slide. Picking an AI object outside a task says that editing happens in a task and offers the same button, with no disabled edit control. Annotate stays a deliberate switch, and its taskless layer is labelled Slide notes, shared with the project, not training data, in the layers panel, the tips and the export menu. Slide note writes are audited like every other write.

Only a task carries assignment, blinding, decisions, sign-off and audit, so reviews, evaluations and training data come only from tasks. Free notes anywhere and governed work only in a workflow is also how Proscia Concentriq and Paige split it, while QuPath has no tasks and no audit trail, which suits one researcher but not this product.

## Consequences

- The default mode without a task changes from Annotate to Look, so specs that expect Annotate on a bare slide link change with it.
- No feature outside a task may write to a result set, a review or a training export. A new tool that edits AI objects lives in a task.
- The slide notes layer stays readable by search and the slide export, and the export says it is not a signed off dataset.
- PROTO-234 (Show and Compare open the chosen result set and compare layout), PROTO-235 (drawings saved outside a task are audited), PROTO-236 (a slide outside a task opens in Look), PROTO-237 (Look offers Start a task with this slide), PROTO-238 (an AI object outside a task says editing happens in a task) and PROTO-239 (the taskless layer is named Slide notes) carry it out.
