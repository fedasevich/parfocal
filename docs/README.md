# Project docs

Start here. Every file in `docs/` is listed below, and agents keep this index current. See [AGENTS.md](../AGENTS.md) for how these files are maintained.

Last consolidated: 2026-12-13

## In progress

State on 2026-12-13. `app.parfocal.eu` runs v0.120.0 in Europe and is a development environment that agents may reseed ([ADR 0390](adr/0390-app-parfocal-eu-is-a-development-environment.md), the deployed app is dev). The parallel run of 2026-12-13 did every ready task an agent can do: the round 5 add scans task (PILOT-017), the flow page heading and slide order (PILOT-040, PILOT-041), IdP sign-in on the deployed app (SKEL-002), encryption in transit with zone HSTS applied (SEC-002), the tile CDN measured under budget (TILES-002), one measured L4 nucleus run seeded on test_001 (PROTO-215), two model research checks (PROTO-217, PROTO-218) and the three models they recommend in Run a model (PROTO-268). TEST-063 (main CI passes again) waits for two green runs. `python3 scripts/board.py brief` lists the claimed tasks and the review column.

The owner's open steps and questions are in [decisions.md](decisions.md), which starts with what to do next in order. Answered decisions move to [decisions-answered.md](decisions-answered.md).

## Where we are now

Parfocal reviews AI results on whole slides and annotates slides for training data ([ADR 0053](adr/0053-ai-results-review-direction.md)). Cases are plain folders and everything clinical is gone ([ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md)). `python3 scripts/board.py counts` prints tasks and ticks per milestone gate and per epic. M3, M4 and M5 have every gate task ticked.

| Area | State |
|---|---|
| Cloud | Production is the only cloud environment, with a standing yes for additive writes inside $30 a month ([ADR 0151](adr/0151-standing-approval-for-production-within-30-dollars.md)). Releases are cut by hand and deployed with `scripts/lead/deploy.sh` ([knowledge/deploy.md](knowledge/deploy.md)). CI deploys on main stay on hold (SKEL-009, OPS-005) |
| Viewer (M2) | Viv reads every POC format natively ([knowledge/slide-formats.md](knowledge/slide-formats.md)), warm tiles load in 30 to 48 ms at p95. Open are the owner's hardware checks (VIEW-021, VIEW-052, DEV-013, VIEW-053) |
| Review, annotate and AI | Built and walked from upload through review, adjudication, sign-off and a frozen dataset. The pilot added project protocols, rescoring a new model version against a signed final layer, unaided against aided reads and a paper-ready evaluation report with intervals in PDF, Word and HTML. Run a model offers GrandQC scan quality, Kather tissue types and a colon cell typer beside PathoSAM and HoVer-NeXt |
| Usability study | Round 5 ran with participants on 2026-12-07, and each finding became a PILOT task ([project/study-round-5.md](project/study-round-5.md)) |
| Security and pilot (M6) | Row-level security, a hash-chained audit log, sandboxed parsing, an agent guard, TLS 1.2 and 1.3 only with HSTS and a trivy config scan in CI. Backups, observability, alerting and production readiness are on hold by the owner's answers |

## Next up

1. Two green main CI runs to close TEST-063 (main CI passes again).
2. The deployed check of PROTO-269 (a whole slide view of the 1.2 million cell set draws the summary) on the next release.
3. Decision 198 (what parfocal.eu and www do, both return 526) and the TEST-010 load token reissue in decisions.md.
4. PILOT-032 (the owner goes over the deployed app as each role) and PILOT-059 (one page lists every AI run with an honest cost), which need the owner.
5. PILOT-008 (the owner's walkthrough of the whole app), then PILOT-005 (moderated usability study, second round).
6. VIEW-053 (touch tap values on real hardware) and the trackpad traces for VIEW-021 and DEV-013, at the owner's Mac.
7. OPS-020 (pin storage, database and Modal functions per region), each step asked because it raises spend.
8. A T4 time for the three new region models, left TODO by PROTO-268.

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
