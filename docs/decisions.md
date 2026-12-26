# Decisions waiting for the owner

Last updated: 2026-12-26

This file holds only what is open. Everything you have answered is in [decisions-answered.md](decisions-answered.md), newest first.

To answer a question, write your letter after "Your choice:", or leave it empty to take the recommended option.

## Your steps today

Nothing waits for you today.

- **Bring the tumor share result back, or drop it** (REVIEW-017, a tumor share result for cellularity cases). The check of the Admin settings on 2026-12-24 found that no screen in the current app shows this result, so its settings did nothing and are now hidden. The code for the result and its saved values are kept. Recommended: leave it hidden until molecular testing cases are wanted (REPORT-016, tumor cell content for molecular testing). The other way is to show the result chip in the number line of cell review again, a task of size M.

## Later

- **Production for the first real user.** Say when, and the lead books the deploy session.

## Open questions

- **AI runs page, three choices to confirm** (PILOT-059, the page that lists every AI run). Each is built with the recommended option, so an empty answer keeps it.
  1. A run whose GPU was never recorded, such as view embeddings today, shows a blank cost. A: keep it blank (recommended, honest). B: price it at the L4 rate and mark it as an estimate. Your choice:
  2. Tumor maps and view embeddings have no launch of their own, so the page groups them per project per day. A: per project per day (recommended). B: one row per slide. C: per project per hour. Your choice:
  3. The run drawer's Activity list is built from the run times (started, each failed slide, finished), not from the audit log, so it does not name who pressed Retry or Cancel. A: keep run times (recommended, cheap). B: read the audit events too, which names who retried or canceled. Your choice:

- **Neon database size** (PILOT-091, the 500 errors when signing off). On 2026-12-18 the production database ran out of memory at its fixed 0.25 compute unit and answered 500 for about a minute. The fix caps the API at 32 database connections, which may make page loads wait a little under load. A: keep 0.25 and the cap (recommended, $0). B: let Neon autoscale from 0.25 to 1 compute unit, which stays on the free plan but spends its 100 compute hours a month up to four times faster when busy. Your choice: autoscale from 0.25 to 1 compute unit and still suspend after 5 idle minutes (owner, 2026-12-20, applied the same day).

- **What an admin may do in a project they are not in** (PILOT-131, who may see and change what is reread). A person with admin rights can delete a review task of a project they do not belong to, while the rule says admin rights add no access to project data. A: keep it, so an admin can clean up after someone who left (recommended). B: only owners of the project delete its tasks. An empty answer means A. Your choice:

- **Whether a project viewer may freeze a dataset version** (PILOT-131, who may see and change what is reread). A viewer reads the project, but can also freeze a version of the training data, and nothing deletes a version. A: only project owners freeze, viewers download (recommended). B: leave it as it is. An empty answer means B, because nothing is built. Your choice:

- **An answer given before a region was merged away** (TEST-065, the tests fail only when the app is wrong). A region merged into another asks for no answer any more. When the reviewer had already answered it before the merge, that answer still counts in precision, so a lone reviewer's precision can depend on when they merged. A: leave it as it is (recommended for now, no number changes). B: drop such an answer from the counts, which raises the counting rules number and can change shown results. Your choice:

- **Files of slides deleted more than 30 days ago** (PILOT-132, the path of a slide is reread). Nothing starts the retention purge in the deployed app, so the files of deleted slides stay in storage and slowly fill it. The purge deletes for good, so it was left off. A: add it to the run every 6 hours (recommended). B: leave it off for now (what happens until you answer). Your choice:

- **Data export after a person is deactivated** (PILOT-133, the unread files of the two rereads). A deactivated person can no longer download their own data from that workspace. A: keep it so, and an operator sends it on request (recommended, what happens today). B: allow the download for 30 days. C: an admin of the workspace downloads it for them. Your choice:

- **The sign-in account of an erased person** (PILOT-133, the unread files of the two rereads). Erasing a person clears their data in Parfocal and leaves their account at Zitadel, the sign-in service. A: keep that as a step by hand for the operator (what happens today). B: delete the account too, so one action erases everything (recommended). Your choice:

- **A hole in an AI region that somebody redraws** (PILOT-134, the annotation path reread). The viewer does not draw holes yet, so a person who redraws a region cannot see that it has one. A: keep the hole (recommended, what happens now). B: drop it when the outline is drawn from scratch. C: keep it and say so in a message. Your choice:

- **How long feedback is kept** (PILOT-137, the report reread). Feedback texts and screenshots now go when their sender is erased, but otherwise they stay for good. A: delete them after 12 months (recommended). B: keep them until the sender is erased. Your choice:

- **A report link after its creator left** (PILOT-137, the report reread). A link now ends when the person who made it leaves the workspace, so a co-author needs a new one from the next owner. A: keep it so (recommended). B: let it run out its 30 days. Your choice:

- **Tumor cell count and lymph node staging in review** (PILOT-127, every review choice works in the live viewer). Only the old review pages showed the chip "count settled", the staging card, the area calls and the ruler that measures an area. The old chip added a fixed 154 cells, so its number was never real, and the server has no count per cluster. [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders) keeps node staging in principle. A: leave them out until a study needs them (recommended). B: build a real count per cluster with the staging card in the live viewer, a task of size L. An empty answer means A. Your choice:

- **A reviewer who handed a slide over** (PILOT-126, the code behind the results is reread). [ADR 0142](adr/0142-reassign-releases-started-assignments.md) (reassign releases started assignments) lets the evaluation count the decisions of a reviewer whose slide was moved to someone else, but the disagreement queue leaves them out. An object can then stay undecided with nothing to settle. A: leave them out of the evaluation too (recommended, one set of readers everywhere, the rows are kept). B: count them in both places. An empty answer means A, which is built. Your choice:

- **How a dataset is split into training and validation** (PILOT-126, the code behind the results is reread). The split went by slide, so two slides of one case could be on both sides. The app knows no patient, only folders. A: slides of one folder stay on one side (recommended, right when a folder is a case, but a project with all slides in one folder gets no validation slides or only those). B: by slide as before, with a warning on the page. C: a choice per dataset version between folder and slide, a task of size S. An empty answer means A, which is built. Your choice:

- **What a reader sees after an answer in a task that hides the AI's class** (PILOT-139, the reviewer's walk). The style "Pick the class blind" asks "What is T5?" and hides what the AI said. After the answer the marks, the progress ring and the list say agree or disagree, so the reader learns what the AI said and can still change the answer. A: show only "answered" until the slide is submitted, then agree or disagree (recommended, built on 2026-12-26 in PILOT-140, a task that hides the AI's class hides it on the server too). B: leave it as it is. An empty answer means A. Your choice:
- **The order in a task that hides the AI's class** (PILOT-140, a task that hides the AI's class hides it on the server too). A researcher can choose "Least sure first" for a blind task. The class and the score stay hidden, but the order itself tells the reviewer that the AI was unsure about the first objects. A: leave the choice to the researcher (recommended, the order says nothing about which class the AI picked, and hard cases first is useful). B: do not offer this order in blind and yes or no tasks. An empty answer means A. Your choice:

- **Clicks in the study's give up dialog** (PILOT-145, the usability study works from the first to the last goal). The two clicks in the "I can't find it" dialog count as clicks of the given up goal and can set its time to first action. A: keep counting them (recommended, built, the numbers stay comparable with sessions already run). B: leave them out from the next round on. An empty answer means A. Your choice:

## The review column, what each task waits for

Last checked 2026-12-23, against `python3 scripts/board.py brief` and a walk of the deployed app ([walk of v0.126.2](results/2026-12-23-walk-v0.126.2.md)).

Waits for you:

- Nothing.

Waits for an agent, nothing from you:

- PILOT-091 (signing out and signing off stay inside the app). Its end-to-end sign-in spec was brought in line with ADR 0452 (sign-out stays in the app) and waits for a green run on CI.

On hold by your answers: OPS-005 (continuous deployment) and SKEL-009 (CI deploys main) by decision 150, OPS-006 (observability) and OPS-007 (alerting) by decision 149, OPS-008 (backups) and SEC-014 (backup restore tests) by decision 152, OPS-014 (production for the first real user) and PILOT-004 (pilot data onboarding) until you have a real pilot sample.
