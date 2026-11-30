# Project docs

Start here. Every file in `docs/` is listed below, and agents keep this index current. See [AGENTS.md](../AGENTS.md) for how these files are maintained.

Last consolidated: 2026-11-30

## In progress

State on 2026-11-30. `app.parfocal.eu` runs v0.77.2 in Europe and is a development environment that agents may reseed ([ADR 0390](adr/0390-app-parfocal-eu-is-a-development-environment.md), the deployed app is dev). The parallel run of 2026-11-29 and 2026-11-30 built and ticked the owner's findings from the 2026-11-29 look at the app, PROTO-226 to PROTO-242 and ONB-014, deployed v0.75.0 to v0.77.2 and walked each release. A slide outside a task now opens in Look ([ADR 0449](adr/0449-a-slide-outside-a-task-opens-in-look-and-governed-work-stays-in-tasks.md)), and a review task can take single slides from the Slides step or from a selection on the project's Slides tab. TEST-062 (main CI passes again) is ticked after two green runs of every job. `python3 scripts/board.py brief` lists the claimed tasks and the review column.

The owner's open steps and questions are in [decisions.md](decisions.md), which starts with what to do next in order. Answered decisions move to [decisions-answered.md](decisions-answered.md).

## Where we are now

Parfocal reviews AI results on whole slides and annotates slides for training data ([ADR 0053](adr/0053-ai-results-review-direction.md), the AI results review direction). `python3 scripts/board.py counts` prints tasks and ticks per milestone gate and per epic. The review loop (M3), AI runs (M4) and collaboration and evaluation (M5) have every gate task ticked.

| Area | State |
|---|---|
| Cloud | Production is the only cloud environment, with a standing yes for additive writes inside $30 a month ([ADR 0151](adr/0151-standing-approval-for-production-within-30-dollars.md)). Deploys are cut by hand with `pnpm release` and `deploy.yml`, and CI deploys on main are on hold (SKEL-009, OPS-005) ([knowledge/deploy.md](knowledge/deploy.md)) |
| Viewer (M2) | Viv reads every POC format natively ([knowledge/slide-formats.md](knowledge/slide-formats.md)). Open are the hardware checks at the owner's Mac (VIEW-021, VIEW-052, DEV-013) and a CDN in front of slide storage (TILES-002) |
| Review, annotate and AI | Built and walked on the deployed app with real model results, from upload through review, adjudication, sign-off and a frozen dataset. The owner's 2026-11-25 and 2026-11-29 findings are built and walked on the deployed app up to v0.77.0 ([latest walk](results/2026-11-30-deployed-walk-of-v0-77-0.md)). A finished review task offers its report and data files, result sets download as GeoJSON, CSV or a heatmap PNG, and slide annotations outside a task are audited per shape. Whole slide runs wait for a free L4, which PROTO-168 measured at 29.6 minutes and OPS-042 (GPU pools take any GPU big enough in any region) answers, with the cap kept per pool by decision 182 |
| Guided tour | 16 chapters ring every control across the six role accounts, switching account through a flagged server switch ([ADR 0437](adr/0437-the-guided-tour-switches-to-role-accounts-on-the-dev-app.md)) |
| Usability study | Round 5 runs for a participant in one tab, uploads traces to the API, measures as round 4 did, and the console prepares a participant project through the seed function ([ADR 0439](adr/0439-the-console-prepares-a-participant-through-the-seed-function.md), [project/study-round-5.md](project/study-round-5.md)). A join link seats the participant in a study only role (EXP-023), and the remote join walk passes (EXP-020) |
| Security and pilot (M6) | Row-level security, a hash-chained audit log, sandboxed parsing and an agent guard. Backups, observability, alerting and production readiness are on hold by the owner's answers |

## Next up

1. The owner's decisions 186 (a slide with no scale borrows one from a twin) and 189 (what the Slides step picks at first), and the steps in decisions.md for TEST-010 (load test run), the drill bucket and EXP-022 (the study backup key).
2. File and build the gaps the 2026-11-30 walks logged: New review task and Run a model shown to a project viewer, an empty level field in the sample heatmap PNG, a hidden magnification bar on slides with no scale, no outlines for a cells-only set in compare, and a squeezed slide title at 1024 px.
3. PROTO-223 (zoom around the object frames guided review when the kept zoom cannot) and PROTO-225 (a finished cell run shows its kept cells and real cost).
4. PROTO-215 (one full whole slide nucleus run on an L4, about 2.40 dollars in December, decision 185).
5. PROTO-217 and PROTO-218 (research checks on tissue type, scan quality and a second cell typer), which decision 183 allows with non-commercial weights.
6. Deployed checks for the review column, PROTO-184, PROTO-197, PROTO-198, PROTO-199, PROTO-221, ONB-012, ONB-013 and EXP-023 among them.
7. PILOT-008 (the owner's walkthrough of the whole app), then PILOT-005 (moderated usability study, second round) and PILOT-010 (the owner's study changes).
8. TILES-002 (a CDN in front of slide storage) and VIEW-053 (touch tap values on real hardware), the last open viewer work.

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
