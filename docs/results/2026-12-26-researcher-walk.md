# Result: a first look at the researcher's half finds a report that names objects without their slide and buttons that act twice

- Date: 2026-12-26
- Backlog: PILOT-138 (a researcher finds nothing confusing between a new project and a finished report)
- Kind: local walk
- Commit: ff1e59a1 (after release v0.140.0) for the walk, the PILOT-138 branch for the fixes
- Environment: MacBook, headless Google Chrome through Playwright at 1440 by 900 and 1024 by 768, the web dev server on the fake API
- Data: the synthetic fake scenario. No PHI

## Method

A script opened each screen as the researcher Daniel Hruška, or as the reviewer Lenka Malá where noted, and saved its text, its dialogs, the element with the focus, disabled buttons with their reason, text wider than its box, and console errors. Only three images were opened, of the report, the upload page and the task list after the fixes.

## Steps

| Step | What was unclear | Outcome |
|---|---|---|
| Home (also as Lenka) | Nothing | None |
| Projects and new project | Two quick presses on Create and upload made two projects, P12 and P13. Closing the form lost the keyboard focus | Fixed |
| Empty project | New review task asked to pick a slide when the project has none | Fixed, it says to upload first and the button leads there |
| Upload | The notes in the folder example were cut off, the example was named after P07 in every project, "1 file ... stay out", and a reload in the middle showed an empty page with no word about the stopped files | Fixed |
| Result import on upload | Nothing in the match, leave out and wrong file messages | None |
| Run a model | Nothing in the form | None |
| Jobs | A link to a job that is not in the person's list, such as an old one, showed the project and nothing else | Fixed, a dialog says so and names AI runs |
| AI runs | Nothing | None |
| Task creation | Two quick presses on Create and notify sent two tasks | Fixed |
| Task list at 1024 px | Reviewer names shrank to about 16 px | Fixed |
| Evaluation report | See the next section | Fixed |
| Report editor | The sample page named T1·R12, an ID form Parfocal does not have | Fixed, it says T3 |
| Shared link | "Cells agreed 91%" stood near "cells agreed between reviewers 0.94", two measures with one name and two units | Fixed |
| Dataset | "Then export again" on a page where nothing was exported | Fixed |
| Notifications and search | Nothing, also with no match | None |
| Settings | "Color" on one page and "Colour" on another, a study named without saying which, and two disabled buttons with no reason | Fixed |

## The report

1. The worst objects table named T1 without its slide. T1 exists on every slide, and the link opened the first queued T1, which could be on another slide. The API now sends the slide with each row, and the screen, the PDF, the Word file and the HTML show it. A version signed before this change has no slide stored, so it says "Not recorded" and has no link.
2. A task signed by a service account printed "Not signed yet". It now prints "Signed on" with the date. The sign off page says "Name not recorded" where it had an empty value.
3. The same answer was "unsure" in one table and "Not sure" in the next. It is "Not sure" in both.
4. "Cells agreed" is now "Cells agreed with the AI", because the other agreement number is between reviewers.
5. The reason "Not tumor" was printed for every class. It now says "Not this class", as the API already did elsewhere.
6. Reasons longer than the label column were cut off. They wrap.
7. "Counting rules 1" now reads "version 1 of Parfocal's counting rules".

## What stays, and why

- After Run a model closes, the focus goes to the top of the page. The project page is built again behind that address, so the button that opened it no longer exists.
- The report editor shows sample numbers on a task that has real ones. The page is labelled "sample numbers", and ADR 0448 (report PDFs draw the screen's sheet at its own scale) gives the samples their own sheet.
- A project name longer than 120 characters is cut while typing, with no message.
- Score against final layer is disabled with no reason on the button. The empty "Choose a result set" field stands right above it.
- Missing slide labels in reports signed earlier are not filled in, because a signed version is not rewritten.

## Not walked

- Adding a result set to one slide in the viewer, with its class choices, because the viewer belongs to PILOT-139 (the reviewer's walk).
- The class and score questions that the server asks after an upload. The fake upload did not finish in the walk, so only their texts were read in the code.
- Loading and failed states were not walked by hand. `failed-loads.spec.ts` covers failed loads.
- The real API in a browser, and the deployed app.

## Tests

`apps/web/e2e/researcher-first-look.spec.ts` holds eight tests, and each failed on the code of ff1e59a1. The report also has three new tests in `test_results_reread.py`, and `test_report_documents_recount.py` checks the slide of each row against the database. Pure wording, titles on cut names and the 1024 px column have no test of their own.
