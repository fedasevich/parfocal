# A task that hides the AI's class hid it only on the screen

Date 2026-12-26, task PILOT-140 (a task that hides the AI's class hides it on the server too). Checked on a local Postgres and with the fake API in a browser, not on the deployed app.

## Question

Before a reviewer submits a slide in a Yes or no or a Pick the class blind task, which answers of the API tell them the AI's class, its score, or whether their answer agrees with it?

## Method

`apps/api/tests/test_hidden_claim.py` calls every read route as the reviewer twice, once with the AI saying one thing and once with it saying another, and lists each route whose answer changes. It does this for both styles, before the submit and after it. On the code before this task all 16 of its tests fail.

## Leaks found, all closed

| Where | What it told |
| --- | --- |
| Review objects | class, other class, score and probabilities of each object |
| Saved decisions, and the answers to one save and to a batch | agree or disagree, and the AI's class and score at the time |
| Decision notes, skips and the edit history | agree or disagree, and the class of the object |
| Result set | names and counts of the classes |
| Regions of a result set | class of each region |
| Cell chunks and the cell summary, also for a run in progress | class, score and probabilities of each cell, counts per class |
| Slide result numbers | counts per class, the score histogram, agreement of the AI with the reviewers |
| Downloads and exports, the reviewed layer and the annotate layer | class and score in the file |
| View maps, outline types and the list of AI runs | counts and maps per class |
| Home, my track record and finished tasks | how often the reviewer agreed |
| My data export | agree or disagree of open slides |
| The same slide without the task, or in another task that shows the claim | everything above |

Rooms and live messages were read in the web code only. They carry places and people, no class and no decision.

## What the reviewer sees now

Until the submit the row, the ring, the marks and the filters say "Answered" or "Not sure". After it they say agree or disagree and the class and score come back. A reopened slide keeps showing them. The rule and its reasons are in the note of 2026-12-26 in [ADR 0131](../adr/0131-decision-styles-raw-answers-and-submit-gating.md) (decision styles, raw answers and submit gating).

## Left open

- The order "least sure first" still follows the scores.
- An adjudicator of another task on the same slide and the admin's audit log are not covered.
