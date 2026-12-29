# Project docs

Start here. Every file in `docs/` is listed below, and agents keep this index current. See [AGENTS.md](../AGENTS.md) for how these files are maintained.

Last consolidated: 2026-12-26

## In progress

State on 2026-12-29. `app.parfocal.eu` runs v0.150.15 in Europe and is a development environment that agents may reseed ([ADR 0390](adr/0390-app-parfocal-eu-is-a-development-environment.md), the deployed app is dev). The improvement round of 28 and 29 December ended with it: work is no longer lost when a save fails or two people change the same thing, both models of a comparison are counted by one rule, and full slides no longer hold up the server ([speed](results/2026-12-28-speed-round.md), [saves](results/2026-12-28-saves-in-one-statement.md), [screens](results/2026-12-28-second-desktop-walk.md), [full slides](results/2026-12-29-full-slides.md)). PILOT-204 (the first slide on a slow line) is what it left open. Since 2026-12-23 the review column was emptied after a walk, main CI passes again (TEST-064), the viewer and the code behind the results were reread line by line (PILOT-115, PILOT-126), and the old review screens are gone (TEST-066). The access code and the path of a slide from upload to its first AI result were reread on 2026-12-26 (PILOT-131, PILOT-132). Open is the last part of TEST-065 (the tests fail only when the app is wrong). `python3 scripts/board.py brief` lists the claimed tasks and the review column.

The owner's open steps and questions are in [decisions.md](decisions.md), which starts with what to do next in order. Answered decisions move to [decisions-answered.md](decisions-answered.md).

## Where we are now

Parfocal reviews AI results on whole slides and annotates slides for training data ([ADR 0053](adr/0053-ai-results-review-direction.md)). Cases are plain folders and everything clinical is gone ([ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md)). `python3 scripts/board.py counts` prints tasks and ticks per milestone gate and per epic. M3, M4 and M5 have every gate task ticked.

| Area | State |
|---|---|
| Cloud | Production is the only cloud environment, with a standing yes for additive writes inside $30 a month ([ADR 0151](adr/0151-standing-approval-for-production-within-30-dollars.md)). Releases are cut by hand and deployed with `scripts/lead/deploy.sh` ([knowledge/deploy.md](knowledge/deploy.md)). CI deploys on main stay on hold (SKEL-009, OPS-005) |
| Viewer (M2) | Viv reads every POC format natively ([knowledge/slide-formats.md](knowledge/slide-formats.md)), warm tiles load in 30 to 48 ms at p95, and 1.2 million cells pan at 60 frames a second. One engine stage draws every viewer screen ([ADR 0398](adr/0398-every-viewer-screen-draws-the-slide-through-one-engine-stage.md)). Open is VIEW-053 (touch tap values on real hardware) |
| Review, annotate and AI | Built and walked from upload through review, adjudication, sign-off and a frozen dataset, all in the live viewer. Splits and merges reach every result (ADR 0460 and ADR 0461), and the counting rules carry a number that a second calculation checks (ADR 0458). The AI runs page lists every run with its cost |
| Counting stained cells | Its own kind of task beside review and annotate, together in one count or each on their own and hidden until all submitted ([ADR 0463](adr/0463-counting-is-its-own-kind-of-task.md)). Waits for the slides of the doctor (PILOT-163) to check the numbers against a count by hand (PILOT-171) |
| Usability study | Round 5 ran on 2026-12-07 and each finding became a PILOT task ([project/study-round-5.md](project/study-round-5.md)). Sessions are recorded with rrweb, kept in R2 and replayed in the app |
| Security and pilot (M6) | Row-level security, a hash-chained audit log, sandboxed parsing, an agent guard, TLS 1.2 and 1.3 only with HSTS and a trivy config scan in CI. Backups, observability, alerting and production readiness are on hold by the owner's answers |

## Next up

1. PILOT-134, the reread of the path from a drawn annotation to a frozen dataset, is running. AI regions are drawn without their holes and further parts until the viewer can draw them.
2. TEST-065 (the tests fail only when the app is wrong) needs five green main CI runs in a row.
3. The open questions in decisions.md, the newest on the files of slides deleted more than 30 days ago.
4. PILOT-032 (the owner goes over the deployed app as each role), which needs the owner.
5. PILOT-008 (the owner's walkthrough of the whole app), then PILOT-005 (moderated usability study, second round).
6. VIEW-053 (touch tap values on real hardware), at the owner's devices.
7. OPS-020 (pin storage, database and Modal functions per region), each step asked because it raises spend.
8. A zones view over a whole paged result set, which needs a new API and has no task yet.

## Index

| File | What it holds |
|---|---|
| [BACKLOG.md](BACKLOG.md) | Every task with checkboxes, the Definition of Done and the decisions baseline |
| [log.md](log.md) | Dated log of what was done |
| [decisions.md](decisions.md) | Only what is open for the owner: today's steps, open questions and what the review column waits for |
| [decisions-answered.md](decisions-answered.md) | Every answered decision and what it changed, newest first |
| [board/](board/README.md) | The live task board over the backlog, with one claim file per task being worked on (`pnpm board`) |
| [project/overview.md](project/overview.md) | The product, users, scope, the React app as the design source and the POC's role |
| [project/roadmap.md](project/roadmap.md) | The milestones, M0 to M6 with MA (the annotation path), and their status |
| [project/risks.md](project/risks.md) | Risk register |
| [project/poc-reference.md](project/poc-reference.md) | Where the POC lives, with full links to every POC doc |
| [project/agent-stand-in-records.md](project/agent-stand-in-records.md) | Every record where an agent stood in for a pathologist, counsel, a reviewer, a user or the owner, and what a real check needs |
| [project/standing-approval-records.md](project/standing-approval-records.md) | One page on the records accepted under standing approval, ADR 0054 to ADR 0091 |
| [design/](design/README.md) | The frozen round 6 hi-fi mock and UX kit, with their artifact versions and what was left out |
| [design/prototype-inventory.md](design/prototype-inventory.md) | Every mock screen and scene and every kit page, with the PROTO task that builds it, its owner and the API it reads |
| [adr/](adr/README.md) | Decision records |
| [results/](results/README.md) | Measurements, benchmarks, evaluations and studies |
| [knowledge/](knowledge/README.md) | Durable lessons and gotchas by topic |
| [reference/permissions.md](reference/permissions.md) | The role and permission matrix, generated from the API code |
| [reference/route-access.md](reference/route-access.md) | Who may call each API route, with the checks and tables it reaches, generated by `pnpm routes:doc` |
| [security/threat-model.md](security/threat-model.md) | STRIDE threat model for upload, tile access, guest links, AI jobs and realtime, with the task that mitigates each high risk |
| [compliance/controls.md](compliance/controls.md) | Control matrix mapping GDPR articles, HIPAA Security Rule safeguards and ISO 27001:2022 Annex A controls to backlog tasks, with gaps |
| [compliance/records-of-processing.md](compliance/records-of-processing.md) | GDPR Article 30 records of processing, as controller and as processor |
| [compliance/dpia-ai-results-review.md](compliance/dpia-ai-results-review.md) | Data protection impact assessment for AI-assisted review of whole slides |
| [compliance/dpa-template.md](compliance/dpa-template.md) | Article 28 data processing agreement template for workspaces |
| [compliance/subprocessors.md](compliance/subprocessors.md) | Services that process personal data, where the data sits and their contract status |
| [compliance/cookies-and-storage.md](compliance/cookies-and-storage.md) | Cookie and consent policy: every cookie and browser storage key, and why no consent banner is shown |
| [compliance/incident-response.md](compliance/incident-response.md) | Incident response and breach notification runbook, with alert channels and the owner's contact checklist |
| [compliance/incident-register.md](compliance/incident-register.md) | Register of incidents and breaches under GDPR Art. 33(5), with its entry template |
| [compliance/tabletop-exercise.md](compliance/tabletop-exercise.md) | Ready-to-run tabletop scenario for the runbook and the record of each run |
| [reference/parfocal-results-v1.md](reference/parfocal-results-v1.md) | The Parfocal results file: its fields, how to check a file and the validator's error codes, with the [schema](reference/parfocal-results-v1.schema.json) and a [template](reference/parfocal-results-v1.template.json) |
| [reference/data-map.md](reference/data-map.md) | The data class of every database column, generated from the table models |
