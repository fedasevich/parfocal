# Decisions waiting for the owner

Last updated: 2026-12-28

This file holds only what is open. Everything you have answered is in [decisions-answered.md](decisions-answered.md), newest first.

To answer a question, write your letter after "Your choice:", or leave it empty to take the recommended option.

## Your steps today

- **Delete the old storage key, whenever you like** (PILOT-156, contrast and the channels of fluorescence slides). The app has used the new key `parfocal-app-eu-2` since 2026-12-27 and nothing reads the old one. Part of the old one was printed into a session log on your Mac. The guard leaves deleting a cloud resource to you. In the Cloudflare dashboard open Manage account, then Account API tokens, and delete `parfocal-app-eu`, not the one ending in `-2`. It costs nothing. Tell an agent afterwards, so that it takes the key out of `infra/tofu/dev/app-key.tf` before the next apply makes it again.

- **Bring the tumor share result back, or drop it** (REVIEW-017, a tumor share result for cellularity cases). The check of the Admin settings on 2026-12-24 found that no screen in the current app shows this result, so its settings did nothing and are now hidden. The code for the result and its saved values are kept. Recommended: leave it hidden until molecular testing cases are wanted (REPORT-016, tumor cell content for molecular testing). The other way is to show the result chip in the number line of cell review again, a task of size M.

## Later

- **Production for the first real user.** Say when, and the lead books the deploy session.

## Open questions

- **What "update the data color difference" means** (PILOT-169, slides stained differently can be compared). From the supervisor meeting. A: the same stain looks different from slide to slide, so the app evens that out before the cutoff (recommended reading, the task is written this way). B: only the colours in which positive and negative cells are drawn should differ more, which is a small part of PILOT-165 (a doctor picks the dark cells with a cutoff). Your choice:

- **The doctor's slides** (PILOT-163, the doctor's immunohistochemistry slides are received and may be used). Needed from you: do you have the files already, which marker is it, did the doctor count cells on them, and may pictures of them appear in the thesis? Please keep names and patient details out of this file. Your answer: 2026-12-27, not yet. The other questions stay open until the files arrive.

- **What the region table measures** (PILOT-155, a table of measurements per region). A: the AI result as it was found, so the numbers do not move while people review (recommended, built, the table says so). B: also a second table of the reviewed regions, with the outlines and classes the reviewers corrected. Your choice:

- **AI scores behind a shared report link** (PILOT-154, the evaluation shows how good the AI's scores are). Someone with a read-only link may be a reviewer from whom the task hides the score. A: leave the scores out of the shared page (recommended, built). B: show them once the version is signed. Your choice:

- **Keep the hidden label areas of a slide in the database too** (PILOT-196, the access to a slide file answers faster). Before a slide opens, the API reads two small things from storage: which bytes hold the patient label, so they are never sent, and the version of the file. Storage takes about 200 ms for this and the picture waits for it, out of about 1.1 s for a review task. A: leave it, every opening reads the areas fresh from storage (recommended, nothing changes). B: write both into the slide's database row in the same step that writes them to storage, and read storage when the row has none. Slides open about 0.2 s sooner, but an old or wrong copy could show a label, so it needs its own tests and a security review. Your choice:

- **One form for new annotation tasks, or two** (PILOT-198, the screens nobody has walked). "Annotate these slides" after an upload and the app tour open a different form than New task does, with other steps and names. The second form can do two things the main one cannot: each slide starts from its own first AI result, so one task can mix models, and any workspace member can be chosen as expert, where the main form offers project members and invites. A: move both abilities into the main form, open it with Annotate already chosen, then remove the second form (recommended). B: keep both and give them the same steps and names. C: remove the second form without moving the two abilities. Your choice:

- **Run the API server near the database** (PILOT-151, the deployed app answers fast where people wait). The setting we have, Modal region `eu-west`, spans data centres near and far from the database in Frankfurt. On 2026-12-26 the same request spent 18, 87 or 156 ms in the database, only because of where Modal had put the server. The lead tried option A in v0.150.3 on 2026-12-28 under the standing approval (ADR 0151, within $30 a month), and it stays unless first opens turn out slower. The two farthest servers also held one request in ninety for an extra second. Your choice:
  - A (recommended): try Modal's [localized placement](https://modal.com/docs/guide/localized) with Frankfurt as the target, `preferred_distance` short, and the broad region `eu`. Modal's page gives 1.8 times the base price against 1.75 times today. The whole API used $3.51 of CPU and memory from 1 to 26 December, so this adds at most about $0.10 a month. The feature is experimental, and Modal warns that servers without a GPU may wait longer to be placed, which could make the first open after a pause slower. So the lead measures it after the release and takes it back if first opens get slower.
  - B: leave it, and the speed stays a matter of luck.

- **AI runs page, three choices to confirm** (PILOT-059, the page that lists every AI run). Each is built with the recommended option, so an empty answer keeps it.
  1. A run whose GPU was never recorded, such as view embeddings today, shows a blank cost. A: keep it blank (recommended, honest). B: price it at the L4 rate and mark it as an estimate. Your choice:
  2. Tumor maps and view embeddings have no launch of their own, so the page groups them per project per day. A: per project per day (recommended). B: one row per slide. C: per project per hour. Your choice:
  3. The run drawer's Activity list is built from the run times (started, each failed slide, finished), not from the audit log, so it does not name who pressed Retry or Cancel. A: keep run times (recommended, cheap). B: read the audit events too, which names who retried or canceled. Your choice:

- **Neon database size** (PILOT-091, the 500 errors when signing off). On 2026-12-18 the production database ran out of memory at its fixed 0.25 compute unit and answered 500 for about a minute. The fix caps the API at 32 database connections, which may make page loads wait a little under load. A: keep 0.25 and the cap (recommended, $0). B: let Neon autoscale from 0.25 to 1 compute unit, which stays on the free plan but spends its 100 compute hours a month up to four times faster when busy. Your choice: autoscale from 0.25 to 1 compute unit and still suspend after 5 idle minutes (owner, 2026-12-20, applied the same day).

- **Webhooks and other integrations of a project the admin is not in** (PILOT-187, two people at once cannot break a review). Admins can read and set the webhook, the event addresses, the watched folder and the lab models of every project, and events carry data out of the project. The rule was written down on 2026-12-26, but docs/knowledge/api.md also says that every project is private to its members. A: keep it, because admins look after connections for the whole workspace (recommended, what happens today). B: only admins who are members of the project. An empty answer means A. Your choice:

- **What an admin may do in a project they are not in** (PILOT-131, who may see and change what is reread). A person with admin rights can delete a review task of a project they do not belong to, while the rule says admin rights add no access to project data. A: keep it, so an admin can clean up after someone who left (recommended). B: only owners of the project delete its tasks. An empty answer means A. Your choice:

- **Data export after a person is deactivated** (PILOT-133, the unread files of the two rereads). A deactivated person can no longer download their own data from that workspace. A: keep it so, and an operator sends it on request (recommended, what happens today). B: allow the download for 30 days. C: an admin of the workspace downloads it for them. Your choice:

- **A hole in an AI region that somebody redraws** (PILOT-134, the annotation path reread). The viewer does not draw holes yet, so a person who redraws a region cannot see that it has one. A: keep the hole (recommended, what happens now). B: drop it when the outline is drawn from scratch. C: keep it and say so in a message. Your choice:

- **A report link after its creator left** (PILOT-137, the report reread). A link now ends when the person who made it leaves the workspace, so a co-author needs a new one from the next owner. A: keep it so (recommended). B: let it run out its 30 days. Your choice:

- **Tumor cell count and lymph node staging in review** (PILOT-127, every review choice works in the live viewer). Only the old review pages showed the chip "count settled", the staging card, the area calls and the ruler that measures an area. The old chip added a fixed 154 cells, so its number was never real, and the server has no count per cluster. [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders) keeps node staging in principle. A: leave them out until a study needs them (recommended). B: build a real count per cluster with the staging card in the live viewer, a task of size L. An empty answer means A. Your choice:

- **A reviewer who handed a slide over** (PILOT-126, the code behind the results is reread). [ADR 0142](adr/0142-reassign-releases-started-assignments.md) (reassign releases started assignments) lets the evaluation count the decisions of a reviewer whose slide was moved to someone else, but the disagreement queue leaves them out. An object can then stay undecided with nothing to settle. A: leave them out of the evaluation too (recommended, one set of readers everywhere, the rows are kept). B: count them in both places. An empty answer means A, which is built. Your choice:

- **What a reader sees after an answer in a task that hides the AI's class** (PILOT-139, the reviewer's walk). The style "Pick the class blind" asks "What is T5?" and hides what the AI said. After the answer the marks, the progress ring and the list say agree or disagree, so the reader learns what the AI said and can still change the answer. A: show only "answered" until the slide is submitted, then agree or disagree (recommended, built on 2026-12-26 in PILOT-140, a task that hides the AI's class hides it on the server too). B: leave it as it is. An empty answer means A. Your choice:
- **Picking a reviewer who is not in the project** (PILOT-152, the walk of the live app). The task form offers every reviewer of the workspace, and the server refused a person who is not a member of the project. A: the form says who is not in the project, and sending the task adds them as reviewers (recommended, built on 2026-12-26). They then see only the slides of their tasks. B: offer only members, and add a control for members to the project settings. An empty answer means A. Your choice:
- **The order in a task that hides the AI's class** (PILOT-140, a task that hides the AI's class hides it on the server too). A researcher can choose "Least sure first" for a blind task. The class and the score stay hidden, but the order itself tells the reviewer that the AI was unsure about the first objects. A: leave the choice to the researcher (recommended, the order says nothing about which class the AI picked, and hard cases first is useful). B: do not offer this order in blind and yes or no tasks. An empty answer means A. Your choice:

- **Clicks in the study's give up dialog** (PILOT-145, the usability study works from the first to the last goal). The two clicks in the "I can't find it" dialog count as clicks of the given up goal and can set its time to first action. A: keep counting them (recommended, built, the numbers stay comparable with sessions already run). B: leave them out from the next round on. An empty answer means A. Your choice:
- **A missed object that two reviewers name differently** (PILOT-207, both models of a comparison are counted by one rule). Two reviewers add the same missed cell, one as Tumor and one as Stroma. Each class counts one miss, as [ADR 0084](adr/0084-evaluation-metrics.md) (the evaluation metrics) says per class, but the overall row then counts two misses for one object. With 8 agreed cells the overall sensitivity shows 80% where one miss would give 89%. A: count the object once in the overall row, keep one miss in each class, and list it in the disagreement queue so that its class is settled (recommended, not built, because it changes numbers of signed evaluations). B: leave it as it is and say so in the report. Your choice:

## The review column, what each task waits for

Last checked 2026-12-23, against `python3 scripts/board.py brief` and a walk of the deployed app ([walk of v0.126.2](results/2026-12-23-walk-v0.126.2.md)).

Waits for you:

- Nothing.

Waits for an agent, nothing from you:

- PILOT-091 (signing out and signing off stay inside the app). Its end-to-end sign-in spec was brought in line with ADR 0452 (sign-out stays in the app) and waits for a green run on CI.

On hold by your answers: OPS-005 (continuous deployment) and SKEL-009 (CI deploys main) by decision 150, OPS-006 (observability) and OPS-007 (alerting) by decision 149, OPS-008 (backups) and SEC-014 (backup restore tests) by decision 152, OPS-014 (production for the first real user) and PILOT-004 (pilot data onboarding) until you have a real pilot sample.
