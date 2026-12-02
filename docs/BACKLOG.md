# Parfocal backlog

This file takes an empty repository to a production-quality, multi-tenant cloud platform where researchers evaluate AI results on whole slides, doctors review them and experts annotate slides to prepare training data. It covers whole-slide viewing, importing and running AI results, object IDs, review tasks with decisions and opinions, disagreements and sign-off, the evaluation report, comments and annotation. Since 2026-10-17 it follows the AI results review direction ([ADR 0053](adr/0053-ai-results-review-direction.md)). The earlier hospital sign-out workflow is kept as ideas for consideration. Tasks are split by feature and sized so that one task is one pull request of about half a day to two days. Work them top to bottom inside a milestone, respecting the dependencies.

The design source is the React app in `apps/web` and its Storybook in `packages/ui` ([ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md)). The two prototype artifacts and the frozen mock in [design/](design/README.md) are frozen history. They are still the place to look up what a `mock:` or `kit:` reference named.

- UX kit (frozen history): https://claude.ai/artifact/WKq3HJJWYL15oY4nXNBweC, local copy [design/ux-kit/index.html](design/ux-kit/index.html)
- Hi-fi mock (frozen history): https://claude.ai/artifact/3axrsHDKG5EqDyxu3nZYoJ, local copy [design/ux-mock/index.html](design/ux-mock/index.html)

The research source is the archived POC at `/Users/yuriifedas/WebstormProjects/poc` (GitHub https://github.com/fedasevich/pathlogy-poc, branch `master`). [project/poc-reference.md](project/poc-reference.md) lists every POC doc with full links and says what to do if the local copy is missing. It is reference only. Read the referenced POC files and docs before starting a task to see how an idea was captured and what went wrong, then write fresh code for this repository. Never modify the POC and never copy whole modules from it.

## How to use this file

Task format:

```
  - [ ] EPIC-NNN · Short imperative title
    Done when ... (always names the tests that prove it)
    Depends on ... Refs ...
```

- IDs are `EPIC-NNN` and never change once written. New tasks get the next free number in their epic, even if they are inserted out of order.
- Tick a box only when the task's "Done when" line is fully true and CI is green on the merged branch.
- When a task turns out to be bigger than two days, split it into new IDs under the same epic and leave a one-line note under the original.
- When a decision changes a later task, edit that task and add an ADR rather than leaving the old text in place.
- `poc/` means `/Users/yuriifedas/WebstormProjects/poc/` locally or `https://github.com/fedasevich/pathlogy-poc/blob/master/` on GitHub, and code references are links. `doc NN` means `poc/docs/NN-*.md`, listed with full links in [project/poc-reference.md](project/poc-reference.md). `kit:` names a UX kit page or wireframe (W1 to W73). W39 to W73 and Flows 9 to 30 came from the gap review ([ADR 0023](adr/0023-gap-review-backend-first.md)), and the hi-fi mock has them as steps 23 to 35, from 23 Sign in and lock to 35 Empty and error states. `mock N` names step N of the converged mock tab, from 1 Home to 21 Shortcuts. Step 3 is Status board and step 4 Upload slides, so the case screens start at 5 Case at low power and 6 Area at 10x, and step 15 is Report and PDF ([ADR 0012](adr/0012-ux-round-2-prototype-revisions.md), [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md)).
- Tasks say what users must be able to do, the rules behind it and the tests that prove it. Layout, sizes, placement and wording follow the React app at the time the task is built, so a later design change needs a backlog edit only when it changes behaviour or rules. `mock N` and `kit:` references point at the current design, not a fixed spec, and a test checks behaviour rather than a pixel layout unless the task says otherwise.
- Since [ADR 0053](adr/0053-ai-results-review-direction.md), `mock: id` names a screen of the hi-fi mock by its id, with a scene after a slash where it matters, as in `mock: guided/disagree`, `mock: upload/check` or `mock: job`. `kit:` also names the Parfocal kit pages such as `kit: ID system` or `kit: UI kit: tags, icons and type`. The POC docs that hold the new direction are doc 37 (decisions), doc 38 and doc 39 (feedback rounds), doc 40 (UI and UX audit), doc 41 (what is clickable, tags, icons and type) and doc 42 (round 5: upload by slide, the magnification chip, slide loading, decision notes, passkeys and storage).
- Epics with the milestone Idea and tasks whose title starts with `Idea:` are kept from the hospital direction ([ADR 0053](adr/0053-ai-results-review-direction.md)). They are not planned. Don't start one unless the owner asks, and never make a planned task depend on one. A task that is needed again loses its `Idea:` prefix in a backlog edit with an ADR.
- Tasks from the gap review ([ADR 0023](adr/0023-gap-review-backend-first.md)) are backend first: models, rules, APIs, events and their tests. The screens for them are still changing in the prototype, so their UI tasks are added only when those screens settle in the React app, and no backend task here may depend on a layout.
- UI tasks, meaning any task that builds a screen or a component in `apps/web` or `packages/ui`, and follows the design wait until the PROTO screen tasks are done. The React app and its Storybook are then the design source, and the frozen artifacts are history. They use shadcn/ui on Base UI with Tailwind CSS v4 ([ADR 0130](adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md)). The PROTO epic first builds a rough copy of every kit component and every mock screen over fake data, so the owner can see and change the whole design early. A DS, SHELL or feature UI task then starts from that rough component or screen and makes it production grade with its tests, keyboard paths, accessibility, missing states and, for a feature task, the API in place of the fake data ([ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md)).
- Every feature epic starts with an `xxx-000` research check. It re-checks the current state of the art for that feature's libraries and patterns, confirms or revises the STACK decisions it relies on, and records the outcome as an ADR in `docs/adr/`.

### Definition of Done (applies to every task)

1. Code follows the repository conventions and passes lint, format and type checks for both TypeScript and Python.
2. Tests at the right level are added and green. That means unit tests for logic, API tests for endpoints, component tests for UI, E2E tests for user flows, golden-image tests for rendering and perf/memory budget tests for the viewer hot path (CPU-side in CI, GPU-side as manual result files, [ADR 0011](adr/0011-hosted-ci-only.md)). The "Done when" line names which ones. A UI task that adds a screen adds at least one `@real` spec for it, which runs on the fake until its area switches to the real API ([ADR 0295](adr/0295-ui-first-on-fakes-then-switch-each-area-to-the-real-api.md), UI first on fakes, then each area switches).
3. User-facing UI passes axe accessibility checks and has keyboard paths. New strings go through the i18n layer.
4. Tenant isolation is preserved. Any new table, bucket path, cache key or queue message carries the tenant and is covered by an isolation test.
5. Any PHI access or state change that matters clinically is written to the audit log.
6. Observability is added where it helps: structured logs without PHI, traces on new endpoints and metrics on new jobs.
7. Docs are updated where behaviour changed. That means OpenAPI descriptions, the relevant ADR or runbook, and the user-facing help text.

## Decisions already made

| Topic | Decision |
| --- | --- |
| Release bar | Research and pilot grade, production-quality code, no regulatory claims in v1. IVDR, FDA and CE marking are later epics |
| Deployment | Cloud SaaS, multi-tenant. Region is a tenant attribute. No residency pinning during the pilot, and EU pinning is a trigger before the first tenant with real PHI ([ADR 0003](adr/0003-pilot-platform-architecture.md)) |
| Product direction | AI results review: researchers import or run AI and evaluate it, doctors review, fix, comment and give an opinion. The viewer stays. The hospital sign-out workflow is kept as ideas ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Roles | Researcher and reviewer in a workspace, with admin rights as a switch on a researcher that opens the admin page and adds no data access. Owner, reviewer and viewer in a project. They replace the six hospital roles of [ADR 0026](adr/0026-roles-and-permission-matrix.md) and the admin role of [ADR 0061](adr/0061-researcher-reviewer-and-admin-roles.md) (IAM-022, IAM-024, [ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md), researcher and reviewer with admin rights) |
| Data model | Project, then an optional case, then slide, then result sets. Loose slides sit directly in a project. Every import or model run is a result set with its model, version, date and source, and reviewer edits form a separate reviewed layer ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Privacy | Each project is de-identified (the default, no patient fields, names stripped on upload) or clinical (patient fields optional, names can be hidden, access logged) ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Object IDs | Short IDs per slide (T2, T2·C145, C3021, R4, Z1, M1), a full path for links and exports (`P07/S26-04812/A1/T2·C145`), carried across result sets by overlap ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Reports | The evaluation report is an ordered list of blocks from a fixed catalogue. Study templates (detection, segmentation, cell typing, reader study, sentinel node) preset a review task and its report, live in the admin page's library, and one task's report can be rearranged ([ADR 0097](adr/0097-report-templates-built-from-blocks.md)) |
| Review | Review tasks with slides, a result set, reviewers, a split, a scope, a decision style, an opinion form, blinding and a due date. Reviewers answer each object in the task's decision style, in guided review or the full viewer, and each decision keeps the raw answer and counts as Agree, Disagree or Not sure through the template's mapping. A slide is submitted only when everything in scope is decided ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating). Disagreements go to a queue, and sign-off is a soft lock ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Interaction | A control responds only when clicking it changes something in the flow. Auto-advancing and far-reaching actions show an Undo. The bell is the only place for mentions, replies, tasks and jobs (doc 41, [ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Pilot data | Public slide datasets and their AI results in de-identified projects. Clinical projects use seeded fake patient identities. No real PHI until the triggers in [ADR 0003](adr/0003-pilot-platform-architecture.md) are met |
| Compliance | GDPR, HIPAA and ISO 27001 readiness in v1: audit log, encryption, residency, retention and erasure, BAA-ready logging, pen test |
| Repository | Monorepo `/Users/yuriifedas/WebstormProjects/parfocal` (GitHub `fedasevich/parfocal`) with `apps/web`, `apps/api`, `workers/*`, `packages/*` |
| Frontend | React with TypeScript. Every other library is a STACK decision |
| UI components | shadcn/ui on Base UI with Tailwind CSS v4, components copied into `packages/ui` and styled by the kit's tokens ([ADR 0130](adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md)) |
| Backend | Python. Framework and every other library are STACK decisions |
| Renderer | Viv is the primary renderer and must work perfectly. The custom WebGPU engine and deck.gl 9.4 WebGPU stay as alternates behind one renderer interface, switchable only in the developer drawer |
| Formats | Read every format the POC could read, natively, with no conversion by default. Convert only when a format is unreadable or fails its performance budget. Sidecar indexes and derived low-resolution levels are allowed because they do not change the original |
| Ingest | Resumable browser upload of slides together with their AI result files, server-side import from an HTTPS or object-storage link, reading in place from a connected source, a webhook per project and a watched bucket, all with server validation and indexing ([ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md), [ADR 0053](adr/0053-ai-results-review-direction.md)). DICOMweb, SFTP and scanner shares are later epics, and LIS intake is an idea |
| Identity | OIDC through a managed or self-hosted identity provider. Organisations, roles and invitations live in our database. Per-organisation SAML or OIDC SSO is a later task |
| AI runtime | Hybrid. Batch work (pre-read, whole-slide nuclei, tumor maps, training) runs on server GPU workers. Interactive segmentation runs in the browser through ONNX, using server-computed embeddings when they exist |
| AI scope v1 | Importing AI results made elsewhere is first class. Built-in models (tumor map, nuclei detection and typing) and a lab's own HTTP endpoint run on demand as model runs that make result sets. Interactive segmentation and learning from corrections stay. Nothing runs on arrival by default ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Model licensing | On hold (STACK-031). The owner said on 2026-10-15 that Parfocal will not really be commercial. HoVer-NeXt and VISTA-2D weights are CC BY-NC-SA. PanNuke-derived calibration needs review. The model registry stores licence metadata from day one |
| ML evaluation | The POC harness is ported as the MLEVAL epic and gates promotion of any model to a tier |
| UX variants | The launchpad is the home for everyone. My work replaces the worklist with To review, Assigned by me and All slides. The department dashboard, the worklist views and the status board are ideas. Choices still open ship behind feature flags ([ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md), [ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Devices | Mouse, keyboard, trackpad, tablet with pen, gamepad (Gamepad API), SpaceMouse (WebHID) |
| Collaboration | Realtime threads pinned to an object ID, an ROI or a point, with mentions and blinding, presence and follow-my-view. Guest consultant links are an idea. No CRDT multiplayer annotation in v1 ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Cases and reports | Cases are optional groups of slides inside a project, created by hand or from file names on upload, with CSV import. The v1 output is the evaluation report per review task with PDF, CSV, JSON and GeoJSON exports. A clinical project adds a clinical report per case, laid out by a clinical report template and signed out under the project right Can sign out or co-signed ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md) (researcher and reviewer with admin rights), [ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign). The full synoptic sign-out reports ([ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md)), FHIR import and the LIS adapter are ideas ([ADR 0053](adr/0053-ai-results-review-direction.md)) |
| Language | English only, with every string externalised (i18n-ready) |
| Offline | No offline mode. The Fast tier runs in the browser. Edits are optimistic and retried on flaky networks |
| UX research | Feature flags, experiments, PHI-free opt-in analytics, in-app SUS and SEQ, task timing for the KPIs |
| Sequencing | Walking skeleton first (M1), then feature epics deepen it |
| Testing | Everything is tested. The TEST epic builds the infrastructure, and every task's "Done when" names its tests |
| Design system | Zones by background, one component per job, avatar plus name for people, nine tag types, five icon sizes (12, 16, 20, 24, 40), nine type sizes (11, 12, 13, 14, 16, 18, 20, 24, 28) with running text never under 12 px (doc 38, doc 39, doc 41, kit: UI kit: tags, icons and type) |

## Product KPIs carried from the UX kit

- Chrome covers under 35% of a 1440×900 screen in Review (POC today: 48.5%, 67% with the one-click tool).
- Core review tasks (judge the objects of a slide, comment on one, submit the opinion) take 30% less time than in the POC viewer in a moderated test.
- A reviewer new to Parfocal finishes a first slide in guided review without help. TODO: set the time target after the first moderated session.
- SUS above 70 with 3 to 5 pathologists and 2 or 3 researchers.
- Viewer stays at 60 fps while panning with 1.6M nuclei loaded (POC: under 5 ms GPU per frame with LOD, culling and paging, doc 31).

## Source map

| Area | Primary spec | Supporting POC material |
| --- | --- | --- |
| Every existing action and key | doc 34 | [`poc/src/app/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/app), [`poc/src/annotations/editor.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/annotations/editor.ts) |
| Screens, layout, principles | doc 35, kit IA and wireframes, mock 1 to 21 | doc 25 (UX review), doc 30 (Esc ladder) |
| Settings, devices, shortcuts | kit Interaction spec, mock 19 and 21, mock §2.13 device legend | doc 16 (mouse pass) |
| Design system | kit Design system page, doc 35 colour method | mock token block |
| Formats and readers | doc 08, doc 03, doc 06 | [`poc/src/slide/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/slide), [`poc/src/viv/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/viv) |
| Tile delivery and latency | doc 09, doc 32, doc 20 §3 | [`poc/scripts/latency-proxy.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/latency-proxy.mjs) |
| Rendering and memory | docs 04, 05, 07, 23, 24, 27, 31 | [`poc/src/webgpu/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/webgpu), [`poc/src/deck94/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/deck94), [`poc/src/gl/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/gl) |
| Annotation tools | docs 10, 11, 14, 15, 16, 30 | [`poc/src/annotations/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/annotations) |
| Interactive AI | docs 12, 13, 14, 15, 20, 26 | [`poc/src/segment/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/segment), [`poc/server/tools/export_pathosam_onnx.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/tools/export_pathosam_onnx.py) |
| Whole-slide jobs and paging | docs 19, 31 | [`poc/server/app/nuclei/wsi.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/app/nuclei/wsi.py), [`poc/src/segment/paged-result.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/segment/paged-result.ts) |
| Typing, calibration, confidence | docs 21, 28, 29, 33 | [`poc/server/app/nuclei/calibration.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/app/nuclei/calibration.py) |
| Learning from corrections | docs 18, 22 | [`poc/src/segment/type-learner.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/segment/type-learner.ts) |
| Evaluation | docs 13, 20 §2.8, 26 | [`poc/server/tools/score_*`](https://github.com/fedasevich/pathlogy-poc/tree/master/server/tools), `bench_*` |
| MONAI Label assessment | docs 12, 17, 20 §5 | [`poc/server/app/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/server/app) |
| AI results review direction | doc 37, doc 38, doc 39, doc 40, doc 41, [ADR 0053](adr/0053-ai-results-review-direction.md) | kit Parfocal pages, mock screens home, worklist, project, upload, runmodel, job, task, guided, opinion, disagree, signoff, evaluation, admin, setup |
| Platform architecture research | [`poc/docs/presentation1`](https://github.com/fedasevich/pathlogy-poc/tree/master/docs/presentation1), [`poc/docs/presentation2`](https://github.com/fedasevich/pathlogy-poc/tree/master/docs/presentation2) | Cytomine, EXACT, Concentriq, QuPath, V7 reports |

## Milestones

| Milestone | Meaning | Gate |
| --- | --- | --- |
| M0 Stack decided | Every STACK task closed with an ADR | `docs/adr/` holds one ADR per slot |
| M1 Walking skeleton | Log in, create a project, upload one SVS with a result file, open it in Viv, draw a polygon, give one decision and submit the review, all on production | SKEL epic done, E2E green on production |
| M2 Viewer parity | Every POC format opens correctly in Viv with POC-level performance, plus alternates behind the interface | VIEW, TILES, INGEST done, perf and golden suites green |
| MA Annotation path | Experts annotate slides on one shared layer, from scratch or by fixing AI output, with one-click tools, model runs on a selection or the whole slide streamed onto it, threads and calm live updates, then sign-off and a training dataset export ([ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md)). Taken before every unstarted task outside it | The tasks listed in that ADR done, E2E green |
| M3 Review loop | Projects, upload with AI results, object IDs, review tasks, My work, guided review and the slide view with decisions and the opinion form, navigation aids, measurement, settings, palette, sign-up and setup | ADAPT, PROJ, RSET, OBJ, TASK, GUIDE, WL, CASE, NAV, REVIEW, MEAS, SET, CMD, ONB done |
| M4 AI runs and visualization | Model runs and the jobs tray, lab model endpoints, layers, heatmaps, diff and the object table, interactive AI in Annotate | AIP, JOBS, VIZ, AISEG, AINUC, AITUM, MLEVAL core done |
| M5 Collaboration and evaluation | Threads pinned to IDs, presence, compare, notifications, the disagreement queue and sign-off, the evaluation report, remote sources and webhooks, the admin page | COLLAB, CMP, NOTIF, ADJ, EVAL, REMOTE, ADMIN, CASES done |
| M6 Pilot ready | Compliance controls, ops, experiments, devices, learning loop, pilot runbook | SEC, OPS, EXP, DEV, AILEARN, PILOT done |

## Epic index

| # | ID | Epic | Milestone |
| --- | --- | --- | --- |
| 00 | STACK | Stack decisions with SOTA candidates | M0 |
| 01 | FOUND | Repository and engineering foundations | M0 to M1 |
| 02 | SKEL | Walking skeleton | M1 |
| 03 | IAM | Identity, tenancy, roles, guest access | M1 to M5 |
| 04 | SEC | Security and compliance | M1 to M6 |
| 05 | INGEST | Slide upload, validation, indexing | M1 to M2 |
| 06 | TILES | Tile delivery | M1 to M2 |
| 07 | VIEW | Viewer core, Viv primary, alternates | M1 to M2 |
| 08 | DS | Design system | M1 to M3 |
| 09 | SHELL | Application shell and layout | M1 to M3 |
| 10 | HOME | Home | M3 |
| 11 | WL | My work | M3 |
| 12 | CASE | Slide view | M3 |
| 13 | NAV | Navigation aids | M3 |
| 14 | REVIEW | Review workspace | M3 to M4 |
| 15 | ANN | Annotate workspace | M2 to M4 |
| 16 | MEAS | Measurements | M3 |
| 17 | COLLAB | Comments and realtime | M5 |
| 18 | CMP | Compare slides | M5 |
| 19 | REPORT | Clinical reports and sign-out | Idea, except the four planned clinical report tasks without the `Idea:` prefix |
| 20 | CASES | Cases and patients | M3 to M5 |
| 21 | AIP | AI platform, registry, jobs, GPU pool | M4 |
| 22 | AISEG | Interactive segmentation | M4 |
| 23 | AINUC | Whole-slide nuclei, typing, confidence | M4 |
| 24 | AITUM | Tumor and region maps | M4 |
| 25 | AILEARN | Learning from corrections | M6 |
| 26 | MLEVAL | Evaluation harness and promotion gate | M4 |
| 27 | SET | Settings | M3 |
| 28 | CMD | Command palette and shortcuts | M3 |
| 29 | DEV | Input devices and tablet layout | M6 |
| 30 | NOTIF | Notifications | M3 to M5 |
| 31 | LAB | Developer drawer and HUD | M2 |
| 32 | EXP | Experiments, analytics, surveys | M3 to M6 |
| 33 | I18N | Internationalisation readiness | M1 |
| 34 | OPS | Infrastructure and operations | M1 to M6 |
| 35 | TEST | Test infrastructure | M0 to M6 |
| 36 | PILOT | Documentation and pilot readiness | M6 |
| 37 | BOARD | Status board, tickets and lab work | Idea |
| 38 | TEAM | Team, capacity, absences and hand-over | Idea, except TEAM-007 (Team, the researcher's workload view) |
| 39 | TB | Tumor boards | Idea |
| 40 | PROJ | Projects, privacy modes, class taxonomy and templates | M3 |
| 41 | RSET | Result sets and AI result import | M3 |
| 42 | OBJ | Object IDs | M3 |
| 43 | TASK | Review tasks and the slide pipeline | M3 |
| 44 | GUIDE | Decisions, guided review and the opinion form | M3 |
| 45 | ADJ | Disagreements, adjudication and sign-off | M5 |
| 46 | EVAL | Evaluation report, study templates and exports | M5 |
| 47 | JOBS | Model runs, the jobs tray and lab models | M4 |
| 48 | REMOTE | Remote sources, webhooks and events | M5 |
| 49 | ONB | Sign-up, setup and the sample project | M3 |
| 50 | ADMIN | Admin page | M5 |
| 51 | VIZ | Layers and visualization | M4 |
| 52 | ADAPT | Reverting or reworking the built hospital code | M3 |
| 53 | PROTO | Prototype in React | M3 |

---

## 00 STACK · Stack decisions with SOTA candidates

Each task compares the listed candidates against the stated criteria, re-checks that they are still current (versions, maintenance, licence, security record), and ends with an ADR in `docs/adr/`. The default is the recommendation at the time of writing (October 2026). Keep it unless the check finds a reason not to. Where a spike is named, build the smallest throwaway prototype that answers the question and record its numbers in the ADR.

Cross-cutting criteria for every slot: maturity and maintenance, typed APIs, testability, licence compatible with commercial SaaS, EU hosting options, HIPAA BAA availability for managed services, and fit with the other choices.

### Frontend

- [x] STACK-001 · Build tool and dev server
  Candidates: Vite (Rolldown-based), Rsbuild, Next.js in SPA mode. Default: Vite, because the viewer is a client-heavy SPA with workers and WASM, and the POC already runs on Vite 8.
  Done when an ADR records the choice, worker and WASM bundling are confirmed with a spike that loads an ONNX model and a module worker under COOP and COEP.
  Refs doc 14 (COOP/COEP), [`poc/vite.config.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/vite.config.ts). Decided in [ADR 0015](adr/0015-vite-build-tool.md): Vite 8, with plain `server.headers` and `wasmPaths` for onnxruntime-web.

- [x] STACK-002 · React version and rendering mode
  Candidates: React 19 SPA with client rendering, React 19 with a server framework (Next.js, React Router framework mode). Default: React 19 SPA, with React Compiler evaluated. Server rendering brings little because every screen is authenticated and canvas-heavy.
  Done when the ADR records the React version, whether React Compiler is on, and the StrictMode policy for the viewer canvas.
  Decided in [ADR 0016](adr/0016-react-19-spa-compiler-strictmode.md): React 19.3 SPA, React Compiler on, StrictMode on with a viewer host that fully destroys its engine.

- [x] STACK-003 · Routing
  Candidates: TanStack Router, React Router 7 (library mode). Default: TanStack Router for fully typed routes and search params. That matters because worklist filters, case view state and deep links to a view all live in the URL.
  Done when a spike shows typed search params for `/case/:caseId/slide/:slideId?x=&y=&z=` with validation and a code-split route.
  Decided in [ADR 0048](adr/0048-routing.md): TanStack Router with Zod search params.

- [x] STACK-004 · Server state and data fetching
  Candidates: TanStack Query v5, RTK Query, SWR. Default: TanStack Query, with the generated API client (STACK-008) supplying query functions and keys.
  Done when the ADR covers caching, invalidation from realtime events (STACK-024), optimistic updates with retry for annotation edits, and suspense usage.
  Decided in [ADR 0049](adr/0049-server-state-and-data-fetching.md): TanStack Query v5 on the generated client, with invalidation from realtime events.

- [x] STACK-005 · Client UI state
  Candidates: Zustand, Jotai, Redux Toolkit, XState for the complex state machines. Default: Zustand for app UI state (panels, tools, workspace, selection), and XState only where a real state machine helps (smart minimap, review loop, one-click prompt flow).
  Done when the ADR defines which state lives where: server state in Query, UI state in Zustand, URL state in the router, and viewer hot state outside React (STACK-006).

- [x] STACK-006 · Viewer hot-path state outside React
  Candidates: a plain observable store read with `useSyncExternalStore`, signals (Preact signals or TC39 signals polyfill), Zustand vanilla stores. Default: a framework-free viewer engine package that owns camera, tiles, overlays and workers, exposing a small subscribe API consumed through `useSyncExternalStore`. React must never re-render on camera frames.
  Done when a spike pans a Viv slide at 60 fps while a React inspector shows the zoom level, with zero React renders per frame, measured with the React profiler.
  Refs doc 24 (main-thread costs), doc 30 (code layout).

- [x] STACK-007 · Component primitives and styling
  Candidates: React Aria Components, Radix Primitives, Ark UI. Styling: CSS Modules plus CSS custom properties, Tailwind CSS v4 with tokens, vanilla-extract, Panda CSS. Default: React Aria Components for accessible behaviour, and CSS Modules over design tokens as CSS variables. That keeps the kit's token set (dark and light) authoritative.
  The owner decided on 2026-11-01: shadcn/ui on Base UI with Tailwind CSS v4 and the kit's tokens in `@theme` ([ADR 0130](adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md)).
  Done when the ADR lists the primitive set mapped to kit components (button, segmented control, toggle, popover, dialog, menu, tabs, slider, listbox, tooltip) and confirms axe-clean output.

- [x] STACK-008 · API contract and client generation
  Candidates: OpenAPI 3.1 from the backend with Hey API (openapi-ts) or Orval to generate a typed client and Query hooks, tRPC (ruled out by the Python backend), GraphQL. Default: OpenAPI 3.1 generated by the backend, Hey API client with TanStack Query plugin, and a CI check that fails if the generated client is stale.
  [ADR 0017](adr/0017-orval-api-client.md) picks Orval instead, because Hey API's generator needs the TypeScript compiler API that TypeScript 7 does not ship.
  Done when the spike generates a client for two endpoints and a contract test compares the served schema with the committed one.

- [x] STACK-009 · Forms and validation
  Candidates: React Hook Form with Zod, TanStack Form with Zod or Valibot. Default: TanStack Form with Zod, with schemas generated from OpenAPI where possible.
  Done when the ADR covers report forms with conditional fields, which are the hardest case.
  Decided in [ADR 0045](adr/0045-forms-and-validation.md): TanStack Form with Zod 4, and report forms driven by template data with conditional fields.

- [x] STACK-010 · Tables, lists and virtualisation
  Candidates: TanStack Table plus TanStack Virtual, AG Grid. Default: TanStack Table and Virtual for worklist, layers and audit views.
  Done when a spike renders 10,000 worklist rows with keyboard J/K navigation at 60 fps.
  Decided in [ADR 0145](adr/0145-tables-tanstack-table-and-virtual.md): TanStack Table 9 with TanStack Virtual 3. The spike kept 60 fps over 10,000 rows with J/K, also at a 4x CPU throttle ([result](results/2026-11-02-worklist-virtualisation-spike.md)).

- [x] STACK-011 · Charts for dashboards and confidence visuals
  Candidates: visx, Recharts, Observable Plot, ECharts. Default: visx for the custom tumor share range bars and sparklines, Observable Plot for dashboard charts.
  Done when the ADR covers theming through tokens and accessibility of charts.
  Decided in [ADR 0144](adr/0144-charts-hand-made-svg-with-visx.md): hand-made React SVG in `packages/ui` with visx scales and axes when needed, colours only as token variables, every chart readable as a table or a stated label. Observable Plot is left out of the app.

- [x] STACK-012 · Frontend testing stack
  Candidates: Vitest with React Testing Library, Playwright (E2E and component tests), Storybook 9 with interaction and visual tests, MSW for API mocks, Chromatic or Playwright snapshots for visual regression. Default: Vitest, RTL, MSW, Playwright for E2E and visual, Storybook as the component catalogue.
  Done when the ADR covers how WebGPU and WebGL tests run in CI (SwiftShader software rendering on hosted runners, [ADR 0011](adr/0011-hosted-ci-only.md)) with a spike that renders one Viv tile in CI and compares it to a golden image.

- [x] STACK-013 · Package manager, monorepo orchestration, lint and format
  Candidates: pnpm workspaces with Turborepo, Nx, Moon. Lint and format: Biome, ESLint flat config with typescript-eslint plus Prettier, Oxlint. Default: pnpm and Turborepo, Biome for format and lint plus typescript-eslint for type-aware rules that Biome lacks. Decided in [ADR 0006](adr/0006-monorepo-tooling.md): TypeScript 7 with type-aware Oxlint instead of typescript-eslint, which does not support TypeScript 7.
  Done when the ADR records cache strategy for CI and how Python tasks join the same task graph.

- [x] STACK-014 · Command palette, drag and drop, hotkeys
  Candidates: cmdk, kbar, a custom React Aria combobox. Drag and drop: dnd-kit, Pragmatic drag and drop. Hotkeys: tinykeys, react-hotkeys-hook, a custom registry. Default: cmdk, Pragmatic drag and drop, and a custom key registry. The registry has to support presets, rebinding, chords like G then n, and hold versus tap on Z, which the libraries do not cover well.
  Done when the ADR records the choices and a spike shows a G then 2 chord and a Z hold-versus-tap working with focus in and out of text inputs.
  Refs mock 18, mock 21, kit Interaction spec.
  Size: L.

### Viewer and rendering

- [x] STACK-015 · Viv and deck.gl versions and the WebGL2 versus WebGPU question
  Viv is primary and its layers are GLSL, so Viv runs on WebGL2. Decide the Viv and deck.gl versions, whether deck.gl 9.4 WebGPU runs as the alternate route, and how the luma.gl leak and debug-string fixes from doc 24 are applied (patch-package, upstream PR, or wrapper).
  Done when a spike opens CMU-1.svs in Viv on the chosen versions and passes the 20-slide-switch memory test (heap returns to baseline, one Deck alive).
  Refs docs 23, 24, [`poc/src/gl/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/gl), [`poc/src/viv/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/viv).

- [x] STACK-016 · TIFF and Zarr readers in the browser
  Candidates: geotiff.js, zarrita, a WASM build of libtiff or tifffile-like readers. Default: geotiff.js and zarrita as in the POC, wrapped behind our PixelSource interface, with the known geotiff bugs worked around (YCbCr, lazy directories, big-endian BigTIFF offsets).
  Done when the ADR lists every workaround with a test fixture for each.
  Refs docs 03, 06, 08, 32.

- [x] STACK-017 · Browser ML runtime
  Candidates: onnxruntime-web (WebGPU and WASM EPs), Transformers.js, WebNN where available. Default: onnxruntime-web with 4-bit MatMulNBits graphs for WebGPU and uint8 for WASM.
  Done when the spike reproduces the POC numbers (encode about 1.5 s, decode about 41 ms per click on WebGPU) on the chosen version.
  Refs doc 14, [`poc/src/segment/onnx*.ts`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/segment).

### Backend

- [x] STACK-018 · Python version, packaging and tooling
  Candidates: Python 3.13 or 3.14, uv for environments and lockfiles, Ruff for lint and format, pyright or basedpyright or ty for types, pytest. Default: Python 3.13 (wheel availability for the ML stack decides), uv, Ruff, basedpyright in strict mode for the API and standard for ML code, pytest with pytest-asyncio. Decided in [ADR 0007](adr/0007-python-tooling.md): Python 3.14, because the whole stack now has 3.14 wheels.
  Done when the ADR confirms the scientific stack (torch, openslide, tifffile, zarr) has wheels for the chosen version on Linux x86_64 and aarch64.
  Refs doc 12 (MONAI Label had no 3.14 wheels).

- [x] STACK-019 · Web framework
  Candidates: FastAPI with Pydantic v2, Litestar, Django with Django Ninja. Default: FastAPI with Pydantic v2 for OpenAPI 3.1 generation, async I/O and the ecosystem.
  [ADR 0003](adr/0003-pilot-platform-architecture.md) runs FastAPI on Modal as an ASGI app. The API package must not import Modal, so it can move to another container host.
  Done when a spike serves an authenticated, tenant-scoped endpoint with generated OpenAPI that STACK-008 consumes, and records Modal cold-start time and API latency budgets.
  Size: L.

- [x] STACK-020 · Database, ORM and migrations
  Candidates: PostgreSQL 17 with PostGIS. ORM: SQLAlchemy 2.0 async with Alembic, SQLModel, Piccolo. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): PostgreSQL 17 plus PostGIS on Neon, SQLAlchemy 2.0 async, Alembic, asyncpg, Neon's built-in PgBouncer pooler in transaction mode with tenant context set by `SET LOCAL` inside each transaction. Docker `postgis/postgis:17` locally and a Neon branch per preview.
  Done when the ADR covers row-level security for tenancy (STACK-023), bulk inserts for AI output through COPY, autovacuum tuning for annotation tables, asyncpg behaviour behind the pooler, and picks the Neon region with the lowest measured latency from Modal's API containers.
  Refs Cytomine and EXACT reports in [`poc/docs/presentation2`](https://github.com/fedasevich/pathlogy-poc/tree/master/docs/presentation2) (PostGIS bloat, bulk insert costs).
  Decided in [ADR 0018](adr/0018-postgres-sqlalchemy-rls.md) except the Neon region, which needs a measurement from Modal once the cloud is back.
  Size: M.

- [x] STACK-021 · Annotation and AI result storage model
  Options: PostGIS rows for human annotations plus columnar chunk files in object storage for model output (the POC split), everything in PostGIS, GeoParquet or FlatGeobuf files per job. Default: the split. Human annotations go in PostGIS with an append-only version table. Model output is stored as typed-array chunks per job tile in object storage with a summary index, and FlatGeobuf is used for export.
  Done when the ADR defines the chunk schema (including type probabilities, which the POC paged format dropped) and a spike pages 1.6M nuclei in the browser under the doc 31 budgets.
  Refs docs 11, 19, 31, 33. Decided in [ADR 0076](adr/0076-annotation-and-ai-result-storage.md).

- [x] STACK-022 · Background jobs and durable workflows
  Candidates: Temporal, Hatchet, Celery, Dramatiq, arq. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): job, step and tile tables in Postgres, steps run as Modal functions started with `spawn`, and a Modal cron function that resumes orphaned steps from the last completed tile. Temporal and Hatchet were set aside because they need always-on workers.
  Done when a spike runs a three-step workflow that survives a worker restart mid-step and resumes from the last completed tile.
  Refs doc 20 §5 (jobs must survive restart).
  Decided in [ADR 0044](adr/0044-background-jobs-and-workflows.md): Postgres job, step and tile tables with leases and `FOR UPDATE SKIP LOCKED`, proven by a kill test in [results/2026-10-14-durable-workflow-spike.md](results/2026-10-14-durable-workflow-spike.md).

- [x] STACK-023 · Authorization model
  Candidates: application RBAC with PostgreSQL row-level security, OpenFGA or SpiceDB for relationship-based sharing, Cerbos or OPA for policies. Default: RLS for hard tenant isolation, an RBAC permission table for roles, and OpenFGA only if guest links and cross-organisation sharing outgrow plain tables.
  Done when the ADR shows how a guest from organisation B reads one view of one case in organisation A without any other access, with the test plan for it.
  Decided in [ADR 0020](adr/0020-authorization-rls-scopes-and-rbac.md).

- [x] STACK-024 · Realtime transport
  Candidates: FastAPI WebSockets with Valkey pub/sub, Centrifugo, Server-Sent Events plus POST, a managed service (Ably, Pusher, Liveblocks). Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): Cloudflare Durable Objects with WebSocket Hibernation, one room per case and one per user. Durable Objects carry ephemeral events only and Postgres stays the system of record. FastAPI posts events to a room over an authenticated internal route, and clients refetch on reconnect.
  Done when the spike shows presence and a thread update reaching two browsers under 300 ms on production.

- [x] STACK-025 · Object storage, CDN and signed access
  Candidates: S3, Google Cloud Storage, Azure Blob, Cloudflare R2, with CloudFront, Cloud CDN or Cloudflare in front. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): Cloudflare R2 with one bucket per environment, keys under `t/{tenant}/s/{slide}/`, and a Worker gateway under the app origin that verifies capability tokens and serves byte ranges through the R2 binding. Presigned URLs are for uploads only, because presigned GETs work only on the S3 API domain and bypass the CDN. Requirements are HTTP/2 or HTTP/3 at the edge, Range requests, signed URLs or signed cookies scoped to a tenant and slide, COOP and COEP header injection, and no SPA fallback on data paths.
  Done when a spike measures cold and warm tile fetch latency through the Worker gateway, with and without a Cache API layer keyed per byte range, for SVS byte ranges and OME-Zarr chunks.
  Refs docs 09, 20 §3.2, 32.

- [x] STACK-026 · Slide reading and tiling on the server
  Candidates: OpenSlide 4 with openslide-python, tiffslide, tifffile, TIAToolbox, bioformats2raw for conversion fallbacks, MONAI Label as middleware. Default: tifffile and tiffslide (plus OpenSlide where it reads better) for validation, indexing, thumbnails and patches, TIAToolbox for pixel-size-aware tiling in ML workers, no MONAI Label server. Doc 20 found that only its endpoint shape and datastore were still in use.
  Done when the ADR lists, per POC format, which server library reads it and which fixture proves it.
  Refs docs 08, 12, 17, 20 §5.
  Decided in [ADR 0043](adr/0043-server-slide-reading.md): OpenSlide first, tiffslide for OME-TIFF, tifffile for validation and wsidicom for DICOM. The automated fixture tests belong to INGEST-003 (ingest workflow skeleton).

- [x] STACK-027 · GPU inference serving
  Candidates: plain PyTorch workers pulling from the workflow engine, NVIDIA Triton, Ray Serve, BentoML. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): PyTorch in Modal GPU functions per model family. Batch work starts cold. Interactive embeddings run in a separate function that the API pre-warms when a slow device activates the segmentation tool, and it scales down after about 5 idle minutes. Separate containers replace the priority gate. Triton is reconsidered when the model count grows.
  Done when a spike shows an interactive embedding request served within 1 s from a pre-warmed container while a whole-slide job runs, and records the cold-start time.
  Refs doc 19 (GPU gate), doc 26 (job ops).
  Size: L.

- [x] STACK-028 · Identity provider
  Candidates: Keycloak (self-hosted), Zitadel, WorkOS, Auth0, Clerk. Criteria: OIDC with PKCE, MFA, organisation SSO later, EU hosting, HIPAA BAA, cost per user. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): Zitadel Cloud on the free plan. FastAPI is a confidential OIDC client in the BFF pattern. The browser holds only an HttpOnly, Secure, SameSite=Strict session cookie, and sessions and refresh tokens live in Postgres.
  Done when the ADR records the choice and a spike logs in through the BFF, refreshes tokens server-side without the SPA noticing and maps IdP organisations to tenants. Decided in [ADR 0025](adr/0025-zitadel-bff-login.md).

### Platform and operations

- [x] STACK-029 · Cloud provider, regions and GPU availability
  Candidates: AWS, Google Cloud, Azure, plus an EU sovereign option. Criteria: EU region with GPU instances (L4, L40S, A100 or H100), HIPAA BAA, ISO 27001 certified regions, managed Postgres with PostGIS, managed Kubernetes. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): no single cloud. Cloudflare (Workers, Durable Objects, R2, Pages), Modal (Python and GPUs) and Neon (Postgres), with no region pinning during the pilot.
  Done when the ADR includes a monthly cost estimate for the pilot (three tenants, 5,000 slides per month).

- [x] STACK-030 · Infrastructure as code, deploy and runtime platform
  Candidates: OpenTofu or Terraform, Pulumi. Kubernetes with Helm and Argo CD, or a simpler container platform (Cloud Run, ECS). Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): no Kubernetes. Wrangler config for the edge, Modal app code for Python, the Neon API for branches, GitHub Actions for deploys, and a small OpenTofu module for DNS, buckets and the Zitadel and Neon projects.
  Done when the ADR covers preview environments per pull request for the web app and API.
  Decided in [ADR 0050](adr/0050-deploy-pipeline-and-previews.md): no Kubernetes, one Worker, Modal app and Neon branch per pull request, torn down on close and by a nightly sweep.

- [ ] STACK-031 · Model licensing policy (on hold)
  Decide whether the product is commercial, then which models may run in which tenant type. HoVer-NeXt and VISTA-2D weights are CC BY-NC-SA 4.0. Verify PathoSAM, SlimSAM, NuClick, SAM2, the MONAI bundles and any foundation models (UNI2, Virchow2, H-optimus, Prov-GigaPath) from their hosted weight licences, not from repository licences. Review the training and calibration datasets (PanNuke, CoNSeP, CAMELYON16) the same way.
  Done when the ADR has a licence matrix (model, weights licence, data licence, allowed tenant types) and the model registry (AIP-002) enforces it.
  Refs docs 17, 29, [`poc/docs/presentation2/SlideViewersOneClick.html`](https://github.com/fedasevich/pathlogy-poc/blob/master/docs/presentation2/SlideViewersOneClick.html).
  On hold since 2026-10-15. The owner said Parfocal will not really be commercial and licensing does not matter for now, so [ADR 0042](adr/0042-model-licensing-policy.md) (commercial from the first pilot) was rejected. Its licence matrix of 25 models and 10 datasets stays as reference. Revisit before any paying tenant.
  Size: M.

- [x] STACK-032 · Observability
  Candidates: OpenTelemetry SDKs everywhere, then Grafana stack (Loki, Tempo, Mimir or Prometheus), Datadog, or Honeycomb. Error tracking with Sentry (self-hosted or EU). Frontend real-user monitoring for viewer frame times. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): OpenTelemetry to the Grafana Cloud free tier, Sentry SaaS free plan, Workers Logs and Modal logs, exporting only from production with console output in every other environment ([ADR 0005](adr/0005-external-sends-only-in-production.md)), and a PHI scrubber in every pipeline.
  Done when the ADR defines the PHI scrubbing rules and a test proves a patient name in a log line is redacted.
  Decided in [ADR 0040](adr/0040-observability-and-phi-scrubbing.md). The scrubber is `parfocal_common.scrubbing`. FOUND-011 (structured logging) wires it into the API's logging.

- [x] STACK-033 · Feature flags, experiments and product analytics
  Candidates: GrowthBook, PostHog (self-hosted EU), Unleash, Statsig. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): PostHog Cloud for flags, experiments, analytics and surveys, with autocapture and session replay off. Only production sends events and evaluates flags in PostHog, and other environments read flag defaults from a local file ([ADR 0005](adr/0005-external-sends-only-in-production.md)). No PHI ever leaves the platform in events.
  Done when a spike assigns users to the arms of an experiment, such as the lab leads' default home, and records an exposure event without identifiers beyond a pseudonymous user id.
  Size: M.

- [x] STACK-034 · Search
  Candidates: PostgreSQL full-text search with pg_trgm, Meilisearch, OpenSearch. Default: PostgreSQL FTS and trigram, because patients, cases and reports are tenant-scoped and small per tenant, and RLS then covers search too.
  Done when the spike returns patient, case and report results for a partial name in under 100 ms on 100,000 seeded cases.
  Decided in [ADR 0094](adr/0094-search-on-postgres.md) with the [search spike](results/2026-10-18-search-spike.md). Reports are not stored yet and patient names are searched by whole words by ADR 0034, so the spike measured cases, slides and whole-word patients.

- [x] STACK-035 · PDF generation for reports
  Candidates: Typst, WeasyPrint, headless Chromium (Playwright) print, ReportLab. Default: Typst for deterministic, versionable templates, or WeasyPrint if templates must share HTML and CSS with the web preview.
  Done when the spike renders the sentinel node report with a signature block and AI disclosure in both preview and PDF with matching content.
  The report is now the evaluation report ([ADR 0053](adr/0053-ai-results-review-direction.md)). Decided in [ADR 0083](adr/0083-typst-for-report-pdfs.md): Typst, after a [spike](results/2026-10-18-pdf-generation-spike.md) rendered it with a signature line and the AI disclosure, as PDF and as an SVG preview of the same compile.

- [x] STACK-036 · Email and transactional notifications
  Candidates: Amazon SES, Postmark, Resend, SendGrid, with EU data processing and BAA where needed. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): Resend through its HTTP API in production only. Other environments use a console sender and automated tests an in-memory fake ([ADR 0005](adr/0005-external-sends-only-in-production.md)). Templates are rendered server-side and no PHI goes in subject lines.
  Done when the ADR covers bounce handling and the PHI rules.
  Decided in [ADR 0039](adr/0039-email-through-resend-with-phi-rules.md): Resend in production only, no PHI in email, signed bounce webhooks feeding a suppression list.

- [x] STACK-037 · Secrets and key management
  Candidates: cloud KMS with envelope encryption, HashiCorp Vault or OpenBao, External Secrets Operator for Kubernetes. Default per [ADR 0003](adr/0003-pilot-platform-architecture.md): application-level envelope encryption. Per-tenant data keys are wrapped by a master key held as a Modal secret, and sensitive columns are AES-GCM encrypted in FastAPI. Moving the master key to a KMS is a trigger before real PHI. Runtime secrets live in Modal secrets, Wrangler secrets and GitHub environments.
  Done when the ADR defines key rotation and how a tenant's data becomes unreadable after crypto-shredding on erasure.
  Decided in [ADR 0033](adr/0033-envelope-encryption-with-tenant-data-keys.md). `parfocal_common.envelope` holds the keyring and field format.

- [x] STACK-038 · CI provider and runners
  Candidates: GitHub Actions with hosted runners plus a self-hosted GPU runner, GitLab CI, Buildkite. Default: GitHub Actions, plus one GPU runner for golden-image, WebGPU and perf suites.
  Done when the ADR lists which suites run on every pull request, nightly and before release.
  Decided in [ADR 0011](adr/0011-hosted-ci-only.md), which supersedes ADR 0010: GitHub Actions on hosted runners only, no self-hosted runners and no GPU-heavy suites.

- [x] STACK-039 · Resumable upload protocol
  Candidates: tus (tusd or tus-py), S3 multipart with presigned parts (Uppy), Google resumable uploads. Default: S3-style multipart with presigned parts via Uppy on the client against R2's S3 API ([ADR 0003](adr/0003-pilot-platform-architecture.md)), with bucket CORS allowing the app origin. This avoids routing multi-gigabyte slides through the API.
  Done when a spike uploads a 4 GB NDPI over a throttled connection with a forced disconnect and resumes without restarting.
  Proposed in [ADR 0116](adr/0116-resumable-uploads-with-s3-multipart-and-uppy.md), measured in [the upload spike](results/2026-10-31-resumable-upload-spike.md) against MinIO with a 4 GiB synthetic file and the 1.99 GB `OS-1.ndpi`, because no 4 GB NDPI fixture exists. The owner accepted the ADR on 2026-10-31.

- [x] STACK-040 · FHIR and HL7 libraries
  Candidates: fhir.resources (Pydantic), HAPI FHIR as an external server, python-hl7 for v2. Default: fhir.resources for parsing and building Patient, ServiceRequest, Specimen and DiagnosticReport, and no FHIR server in v1.
  Done when the ADR fixes the FHIR version (R4 or R5) and the resources in scope.
  Decided in [ADR 0035](adr/0035-fhir-r4-through-fhir-resources-r4b.md): R4 on the wire through fhir.resources' R4B models.

---

## 01 FOUND · Repository and engineering foundations

- [x] FOUND-000 · Research check for monorepo, CI and developer experience
  Re-check STACK-013, STACK-018 and STACK-038 against current releases and record anything that changed.
  Done when an ADR exists or the existing ADRs are confirmed.
  Size: S.
  Confirmed ADR 0006, ADR 0007 and ADR 0011 on 2026-11-03 in [the tooling re-check](results/2026-11-03-tooling-recheck.md). Python 3.15 is out but onnxruntime, scikit-image and numcodecs have no wheels for it yet.

- [x] FOUND-001 · Monorepo skeleton
  Create `apps/web`, `apps/api`, `apps/edge` (router Worker and Durable Objects), `workers/ingest`, `workers/ml`, `packages/viewer-engine`, `packages/ui`, `packages/api-client`, `packages/tokens`, `packages/test-fixtures`, `infra/`, `docs/adr/`. Root README explains the layout.
  Done when `pnpm install` and `uv sync` succeed from a clean clone and a smoke test in each package passes.
  Depends on STACK-013, STACK-018.

- [x] FOUND-002 · Project agent guide and docs memory system
  Write `AGENTS.md` (imported by `CLAUDE.md`) with the backlog workflow (read the task, read the POC refs, write the tests, tick the box), the docs memory system (log, ADRs, results, knowledge, consolidation), the writing rules, the "never touch the POC" rule and the Definition of Done. See ADR 0001.
  Done when the files are committed and linked from the README.

- [x] FOUND-003 · ADR template and index
  Done when `docs/adr/0000-template.md` and an index exist and a CI check fails if an ADR is missing its status field.

- [x] FOUND-004 · TypeScript configuration
  Strict mode, shared source across packages instead of project references ([ADR 0008](adr/0008-typescript-internal-packages.md)), path aliases, separate configs for workers.
  Done when `pnpm typecheck` covers every package and a deliberately broken import fails CI.

- [x] FOUND-005 · Python project layout and tooling
  `apps/api` and `workers/*` as uv workspace members with shared `packages/py-common` for settings, logging, tenancy context and audit helpers.
  Done when Ruff, the type checker and pytest run from the root and in CI.

- [x] FOUND-006 · Lint, format and pre-commit hooks
  Done when a pre-commit or lefthook config runs Biome, type-aware Oxlint, Ruff and secret scanning on staged files, and CI runs the same checks.

- [x] FOUND-007 · CI pipeline for pull requests
  Jobs for install with cache, lint, typecheck and unit tests for TS and Python, plus one `ci-ok` job that a branch rule requires. Turborepo remote cache if allowed. The API contract check and image builds moved to FOUND-018 because they need FOUND-008 and FOUND-015.
  Done when a pull request shows all jobs and a failing unit test blocks merge.
  Depends on STACK-038.

- [x] FOUND-008 · OpenAPI generation and client codegen pipeline
  The API emits OpenAPI 3.1, `packages/api-client` is generated from it with Orval ([ADR 0017](adr/0017-orval-api-client.md)), and CI fails when the committed client is stale.
  Done when a contract test proves the served schema equals the committed one.
  Depends on STACK-008, STACK-019.

- [x] FOUND-009 · Local development environment
  Docker Compose with Postgres plus PostGIS and a PgBouncer in transaction mode like Neon's (the compose file exists since FOUND-013). The Vite dev server runs the edge Worker and Durable Objects through the Cloudflare Vite plugin with a remote binding to the `parfocal-dev` R2 bucket, FastAPI runs under uvicorn and jobs run in-process behind the same runner interface as Modal. Zitadel Cloud and the dev bucket are real cloud resources configured through `.env` ([ADR 0004](adr/0004-cloud-dev-resources.md)). One command starts everything. Seeded dev tenant. See [knowledge/local-dev.md](knowledge/local-dev.md).
  Done when a new machine runs `make dev` (or equivalent) and reaches the logged-in home screen in under 10 minutes, documented in the README.
  Size: L.

- [x] FOUND-010 · Configuration and settings management
  Typed settings in Python (pydantic-settings) and a typed runtime config for the web app. No secrets in the frontend bundle. One `APP_ENV` setting (`dev`, `test`, `preview`, `staging`, `prod`) picks the email, error reporting, telemetry export, analytics and flag clients at startup, and only `prod` talks to Resend, Sentry, Grafana Cloud and PostHog ([ADR 0005](adr/0005-external-sends-only-in-production.md)).
  Done when a test fails startup on a missing required setting, the web build fails if a non-public variable is referenced, and a test shows that with any `APP_ENV` other than `prod` no client for those services is created.

- [x] FOUND-011 · Structured logging with tenant and request context
  JSON logs, request id, tenant id, user id as pseudonymous ids, PHI scrubber.
  Done when a test shows a patient name passed to a logger is redacted.
  Depends on STACK-032.

- [x] FOUND-012 · Error handling conventions
  RFC 9457 problem details in the API and a typed error mapping in the client. The user-facing toasts moved to FOUND-019 because the UI is not final.
  Done when contract tests cover 400, 401, 403, 404, 409 and 422 shapes.

- [x] FOUND-013 · Database baseline and migrations
  Alembic set up, naming conventions, `tenant_id` on every tenant-owned table, created and updated timestamps, soft-delete policy decided.
  Soft delete is decided in [ADR 0019](adr/0019-soft-delete-policy.md).
  Done when a migration test upgrades and downgrades an empty database in CI.
  Depends on STACK-020.

- [ ] FOUND-014 · Dependency and licence scanning (on hold)
  Renovate or Dependabot, `pip-audit`, `pnpm audit`, licence allowlist for npm and PyPI.
  Done when a disallowed licence in a test dependency fails CI.
  On hold since 2026-10-08. The owner does not need licence checks or dependency update automation for now. Notes for when it resumes are in the log entry of that date.
  Size: M.

- [x] FOUND-015 · Container images
  Modal image definitions for the API, ingest and ML (CUDA base) functions with pinned versions, plus a multi-stage Dockerfile for the API so it can run on another host ([ADR 0003](adr/0003-pilot-platform-architecture.md)). The web app is static assets on Cloudflare. Non-root, pinned digests, SBOM output. The Dockerfile and the Modal image both install from `uv.lock`, because `app_image()` in `workers/deploy/src/parfocal_deploy/modal_app.py` installs the version ranges from `pyproject.toml`, so production can run versions no test saw.
  Done when the API image and the Modal images build in CI, a container scan of the API image reports no critical vulnerabilities, the API container migrates an empty compose database on start and answers `/api/health`, and a test fails when the Modal requirement list differs from the lock.
  Size: M.

- [x] FOUND-016 · Shared test fixtures package
  `packages/test-fixtures` documents how to fetch large fixtures (CMU-1 family, CAMELYON16 tumor_009 and test_001, OpenSlide corpus) into a cache, plus tiny synthetic slides committed in the repo.
  Done when `pnpm fixtures` downloads with checksums and CI caches them.
  `PARFOCAL_FIXTURES_LOCAL` links verified slides already on disk, such as the POC's copies, instead of downloading them.
  Refs [`poc/scripts/fetch-formats.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/fetch-formats.mjs), [`poc/scripts/fetch-camelyon.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/fetch-camelyon.mjs).

- [x] FOUND-017 · Release versioning and changelog
  Done when conventional commits are enforced and a changelog is generated per release tag.
  Conventional Commits with the backlog ID as scope, commitlint and a local git-cliff release ([ADR 0014](adr/0014-conventional-commits-and-releases.md)).

- [x] FOUND-019 · User-facing error toasts
  Split from FOUND-012. Show `ApiError` kinds from `@parfocal/api-client` as toasts or inline field errors in the kit's style, never with stack traces or server detail meant for logs.
  Done when component tests cover each error kind and an axe check passes.
  Depends on FOUND-012 and the final UI shell.

- [x] FOUND-018 · Contract check and image builds in CI
  Split from FOUND-007. Add the web, API and Modal image builds as jobs that `ci-ok` requires. The API contract test and the generated-client check already run in the `test` job since FOUND-008.
  The image build job reuses the API image build of the TEST-040 (API container under the end-to-end suite) job instead of building a second time.
  Done when a pull request that changes the API schema without regenerating the client fails, and image builds run on every pull request.
  Depends on FOUND-007, FOUND-008, FOUND-015.
  Size: M.

- [x] FOUND-020 · Task board over the backlog
  A kanban page and a command-line tool that read `docs/BACKLOG.md` live, so the owner can follow every task and agents can pick, claim and hand over tasks in parallel. Ticks stay in the backlog and claims live in one small file per task under `docs/board/active/` ([ADR 0052](adr/0052-task-board-from-backlog-and-claim-files.md)). The page links each task to its dependencies both ways with a tree view, and to the ADRs, results, knowledge files and log entries that name it.
  Done when `scripts/test_board.py` covers parsing tasks, dependencies, claim files, status resolution, the trees and `board.py check`, and the docs workflow runs the check.
  Size: L.

- [x] FOUND-021 · Lean agent workflow
  Cut tokens per task: `board.py` commands so nobody reads the backlog or log whole, a hook that blocks those reads, a short `AGENTS.md` with the procedures in `docs/knowledge/agent-workflow.md`, an output budget, `/start`, `/finish` and `/consolidate` commands, `task-runner` and `ui-porter` agents, `pnpm verify` and a small screenshot compare script ([ADR 0136](adr/0136-lean-agent-workflow.md)).
  Done when `scripts/test_board.py` and `scripts/test_guard_big_docs.py` pass and `pnpm verify` is green.

- [x] FOUND-022 · Remove the mock comparison tooling
  Temporary tooling from FOUND-021 (lean agent workflow) exists only while screens are ported from the frozen mock. Once the React app is the design source, remove the `--mock` option from `apps/web/e2e/shot.ts`, the mock lines in `docs/knowledge/agent-workflow.md`, `AGENTS.md`, the root README and `.claude/agents/task-runner.md`, and decide whether the per-agent image limit hook (`scripts/guard_images.py`) and the rest of the shot script still earn their place.
  Done when no doc or script tells agents to compare against the mock and `pnpm verify` is green.
  Depends on PROTO-010.
  Size: S.

- [x] FOUND-023 · Task sizes and quick wins on the board
  The owner wants to pick small tasks quickly and to see which tasks unblock the most. A task body may say `Size: S.`, `Size: M.` or `Size: L.` and `Needs: owner.`, which marks a task that needs the owner's yes for a production write or for spending money. Where it says no size, `board.py` guesses one from the "Done when" sentence and the body length, and the written line wins. S is one kind of check in one area and under an hour, M touches API and UI or two kinds of check, L is a new system or needs an ADR first. Every other question goes into `docs/decisions.md` with a recommended option and the agent carries on with it. There is no pathologist, so no task may wait on one. The owner's Mac and browser are the agents' to use, so a manual browser or device check is not owner work. The board shows a size badge and the count of tasks each one unblocks down the chain, filters by size, and lists quick wins in Status, which are ready S tasks with no `Needs` and no `Idea:` title, sorted by what they unblock. A second panel counts dependencies between epics. A full dependency graph waits until these prove too little, because 362 of 807 tasks have no dependency at all.
  Done when `scripts/test_board.py` covers the size and needs lines, the guess, the written line winning, the unblock count and `check` rejecting unknown values, and `board.py ready --size S --agent-only` lists quick wins.
  Size: M.

- [x] FOUND-024 · Rename verdict to decision everywhere
  The owner does not want the word "verdict" anywhere in the app (2026-11-02). It still names the `verdicts` table, the `/verdicts` API paths and the `saveVerdict`, `clearVerdict` and `listVerdicts` operations, the generated client, the review screens' state, the `verdict` column of the reviewed export, the `review.verdict-set` and `review.verdict-cleared` audit names, the `--v-*` chart tokens and ADR 0072 and ADR 0144 (charts). Rename them to decision with a migration that renames the table and its constraints, keeps old audit rows readable by mapping the old event names, and regenerates the client. Old migration files keep their names, because migration history is never rewritten. On 2026-11-09 the word had 994 hits in 106 files. Land this before FOUND-035 (squash the migrations into one baseline) and before any production database.
  Done when `git grep -iw verdict` finds nothing outside `apps/api/migrations/versions` files older than the rename, a guard in `pnpm verify` fails on a new use, and `pnpm verify` is green.
  Size: L.

- [x] FOUND-025 · Faster and less wasteful CI
  On 2026-11-03 one ci run took 46 min, because the five browser suites ran one after another and the db job took 30 min, and docs-only commits ran everything. Run the browser suites as a matrix of one job per package, skip db, formats, e2e and browser when the commits since the last green run on main touch only docs and Markdown (docs/design stays code, because the e2e serves it), cancel a running ci on main when a newer push arrives, and find why the db job is slow.
  Done when actionlint passes on .github/workflows/ci.yml, a docs-only push runs lint, typecheck and test and passes ci-ok with the heavy jobs skipped, a code push runs every job, and the db job time and its cause are written in the log.
  Size: M.

- [x] FOUND-026 · Web browser tests against a built app
  The apps/web Playwright suite runs on the Vite dev server, where one page load fetches about 340 modules, against 25 from a production build that loads about ten times faster. The fake API and the developer pages start only under `import.meta.env.DEV`, so a build mode for tests needs its own public flag, preview server branches for the dev-only Vite plugins and a guard that a production build has neither. Needs an ADR, because it changes how the app is built for tests.
  Done when the web suite runs against `vite build --mode e2e` and `vite preview` in CI, a guard test fails if a production build contains the fake API or a developer route, and the ADR is written.
  Depends on FOUND-025.
  Size: L.

- [x] FOUND-027 · Refresh the tooling pins
  [The tooling re-check](results/2026-11-03-tooling-recheck.md) found Ruff 0.17 and uv 0.13 outside the ranges in `pyproject.toml` and the exact JavaScript pins (pnpm, Turborepo, Biome, Oxlint, oxlint-tsgolint, Lefthook, commitlint, Playwright) behind by minor or patch releases. Raise them together, widen `uv_build` to 0.13, fix what new Biome and Ruff rules report, and keep TypeScript on 7.
  Done when the lockfiles carry the new versions and `pnpm verify` and the golden-image suite are green.
  Depends on FOUND-000.
  Size: S.

- [x] FOUND-028 · CI runner image for Ubuntu 26.04
  GitHub moves `ubuntu-latest` from Ubuntu 24.04 to 26.04 between 2026-10-19 and 2026-11-19, and every CI job uses `ubuntu-latest`. Run the workflows once on `ubuntu-26.04`, then either move to it explicitly or pin `ubuntu-24.04` until the golden-image suite passes on 26.04, so the image changes only on purpose.
  Done when every job names an explicit Ubuntu version and CI is green on it.
  Depends on FOUND-000.
  Size: S.

- [x] FOUND-029 · Headroom in the first-page bundle budget
  INGEST-021 (upload wizard) left the first-page bundle at 349,999 of 350,000 gzip bytes in `perf-budgets.json`, so the next change to the main chunk fails the budget. Find what the first page loads that it does not need and move it into lazy chunks until at least 10 KB is free, without raising the budget.
  Done when the budget check passes with at least 10,000 bytes spare and the E2E suite stays green.
  Size: S.

- [x] FOUND-030 · Bundle analyzer report
  Nobody can see what each chunk of `apps/web` holds, so a heavy import into the first page shows up only when the budget in `perf-budgets.json` fails. Add a build mode that writes a treemap and a JSON summary of every chunk with its modules and gzip size, and upload both as a CI artifact on each pull request.
  Done when one command builds the report locally, CI attaches it to pull requests, and the summary names the largest modules of the first-page chunk.
  Size: S.

- [x] FOUND-032 · Room on the first page bundle
  After ANN-031 the first page is 349938 gzip bytes against the 350000 budget of ADR 0048 (routing). The `developer-data` chunk (about 4007 bytes) and the `walkthrough` chunk (about 3301 bytes) load on the first page, likely through search schema imports. Move them behind their routes without raising the budget.
  Done when the bundle budget test shows the first page at least 5000 bytes under its limit and the developer and walkthrough routes still pass their browser specs.
  Size: S.

- [x] FOUND-031 · Heavy dependency and lazy loading audit
  Every route page, admin and the form pages included, is already its own lazy chunk through TanStack Router `autoCodeSplitting` since SHELL-001 (routes and code splitting), so look below the page level. Using the FOUND-030 report, find the heaviest dependencies and the shell code the first page loads but does not show, such as dialogs, the jobs tray, the bell, the settings shortcut and section tables and rarely used Base UI parts. Move it behind `React.lazy` or dynamic imports, replace or trim the heaviest dependencies where a lighter one does the job, and lower the first-page budget in `perf-budgets.json` to the new size plus 10 KB of headroom. Write the before and after sizes in a result file and note in `knowledge/` how to repeat the audit, so it runs again at each milestone.
  Done when the first-page gzip size is smaller than before, the lowered budget passes, the result file records both sizes, and the E2E suite stays green.
  Depends on FOUND-030.
  Size: M.

- [x] FOUND-033 · A result for every push to main
  On 2026-11-09 the `ci` workflow ran 39 times on main with 3 green, 9 failed and 27 cancelled ([project review](results/2026-11-09-project-review.md)). A run takes 20 to 30 minutes, the lead pushes faster, and FOUND-025 (faster and less wasteful CI) cancels a running ci when a newer push arrives, so most pushes never get a result. The `docs` workflow was red for 14 pushes unseen, because `ci-ok` leaves it out and the lead watches only `ci`. Make `scripts/lead/push.sh` wait until the last run on main has finished, or stop cancelling on main, put the docs checks under `ci-ok`, and make the lead's check read every workflow of the head commit. The push of 18:14 UTC (ci run 42672338835) failed in three workflows without starting their jobs and did not come back on the next two pushes, so note it if it does.
  Done when two pushes in a row to main each end with a finished run, a failing docs check fails `ci-ok`, and the lead's check reports any failed workflow of the head commit.
  Size: M.

- [x] FOUND-034 · Guard against duplicate decision record numbers
  Three records carry the number 0278 (blind first on annotate tasks, load tests run on Locust, and a decision note stays on the decision), because parallel merges numbered them at once, and `scripts/check_adrs.py` does not look for duplicates ([project review](results/2026-11-09-project-review.md)). Give two of them free numbers with their links and index rows, and make the check and `scripts/lead/number_adrs.py` refuse a number that is taken.
  Done when a test shows `check_adrs.py` failing on a duplicate number, every record has its own number and the check passes.
  Size: S.

- [x] FOUND-035 · Squash the migrations into one baseline
  There are 91 migration files, numbered up to `0110`, and no shared database yet, so replacing them with one baseline is free now and never again ([project review](results/2026-11-09-project-review.md)). Production may be reset while it holds only the owner's test data ([ADR 0293](adr/0293-production-only-until-the-first-real-user.md), production only until the first real user), so this must land before OPS-014 (prepare production for the first real user) ends that, not before SKEL-001 (production environment exists). The baseline also freezes the built-in study templates that `0044` imports from `parfocal_api.study_templates`. Needs an ADR, because [knowledge/database.md](knowledge/database.md) says every change since `0020` is a new migration.
  Done when a test proves the baseline and the old chain give the same schema, the seed data imports no application code, the ADR is written and the db tests pass.
  Depends on FOUND-024.
  Size: M.

- [x] FOUND-036 · Split the largest source files
  `apps/api/src/parfocal_api/tables.py` (3,053 lines), `apps/web/src/screens/viewer/full-viewer.tsx` (1,895), `apps/web/src/screens/new-task/steps.tsx` (1,627) and `apps/web/src/screens/review/guided-review.tsx` (1,289) are touched by many tasks, so parallel agents conflict in them and every read of them costs many tokens ([project review](results/2026-11-09-project-review.md)). Split each by domain or by part of the screen with no change in behaviour, and add a guard on file length.
  Done when those four files are split, a guard in `pnpm verify` fails on a new source file over 1,200 lines outside generated code and tests, with today's larger files listed as exceptions, and the suites stay green.
  Size: M.

- [x] FOUND-039 · Split the full viewer behind a view-model hook
  FOUND-036 cut `apps/web/src/screens/viewer/full-viewer.tsx` from 2,131 to 1,870 lines, but `ViewerBody` is still one component of about 1,700 lines whose blocks share 20 to 50 locals each, so moving parts out safely needs a view-model hook that owns the viewer state and hands each panel only what it reads. Keep behaviour identical and take the file out of the exceptions of `scripts/guard_file_length.py`.
  Done when the file is under 1,200 lines, it is no longer an exception, and the viewer specs stay green.
  Depends on FOUND-036.
  Size: M.

- [x] FOUND-040 · The edge Worker and the dev bucket under make dev
  FOUND-009 made `make dev` start the stack and sign in through the local Zitadel, but the Vite dev server does not yet run the edge Worker and its Durable Objects through the Cloudflare Vite plugin, and there is no remote binding to the `parfocal-dev` R2 bucket, so no slide opens in the viewer under `make dev`.
  Done when `make dev` opens a slide in the viewer through the edge Worker, the README says how, and the dev check signs in and draws a tile.
  Depends on FOUND-009.
  Size: M.

- [x] FOUND-037 · Docs memory that cannot go stale
  `docs/README.md` was last consolidated on 2026-10-18 and says 796 tasks with about 170 ticked, against 940 with 664 ticked on 2026-11-09. The roadmap says M2 (viewer parity) is not started while VIEW is 39 of 56 and has no row for MA (the annotation path), risk R11 still says the cloud is paused, and "In progress" names decision 15a, which is gone ([project review](results/2026-11-09-project-review.md)). Run the consolidation once, replace hand-written counts with a `board.py` command that prints tasks and ticks per epic and milestone, and make the lead consolidate at the end of each parallel run.
  Done when README, roadmap and risks match the board on the day of the change, README holds no hand-written count, `board.py` prints the counts, and `knowledge/agent-workflow.md` names the lead's consolidation step.
  Size: M.

- [x] FOUND-038 · Records where an agent stood in for a person
  An agent reviewed the confidence zone names as the pathologist (decision 44c, ADR 0194 on confidence display rules) and ran the incident tabletop on paper (ADR 0186 on incident response), and many accepted records were never read by the owner (risk R12). List every record, result and compliance document where an agent stood in for a pathologist, a user or the owner on one page like [standing-approval-records.md](project/standing-approval-records.md), mark each in its own file as simulated, and name what a real check would need. Decision 82 (what the thesis claims about people) decides what the thesis may cite.
  Done when the page exists and is indexed in `docs/README.md` and each listed file carries a one-line mark.
  Size: S.

---

## 02 SKEL · Walking skeleton (milestone M1)

The thinnest end-to-end slice. Every piece is minimal and later epics deepen it. The point is to prove the stack, the deployment and the test pipeline together before breadth.

- [x] SKEL-001 · Production environment exists
  Minimal infrastructure from OPS-001 to OPS-004 with one tenant. Production is the only cloud environment until the first real user ([ADR 0293](adr/0293-production-only-until-the-first-real-user.md), production only until the first real user).
  Done when `https://app.<domain>` serves the web app and `/api/health` over TLS with COOP and COEP headers.
  Depends on OPS-001, OPS-002.
  Size: L.

- [ ] SKEL-002 · Log in through the IdP
  Done when a Playwright test logs in a seeded pathologist on production and sees their name in the top bar.
  Depends on IAM-001, IAM-002.
  Size: M.

- [x] SKEL-003 · Minimal tenant, user, project and slide tables
  Done when API tests create a project for the user's tenant and another tenant's user gets 404 for it.
  Depends on IAM-003, PROJ-001. Met by PROJ-001 and ADAPT-004: `test_projects.py` creates a project in the user's workspace and `test_another_workspace_gets_nothing` gets 404 from another workspace, and `slides` belongs to a project ([ADR 0063](adr/0063-cases-and-slides-in-projects.md)).

- [x] SKEL-004 · Upload one SVS and its result file into a project
  Presigned multipart upload, objects land under the tenant's prefix, a slide row and a result set row are created.
  Done when an E2E test uploads CMU-1-Small-Region.svs with a small GeoJSON and both show in the project.
  Depends on INGEST-001, INGEST-002, RSET-001.
  Size: M.

- [x] SKEL-005 · Validate and index the slide
  The ingest workflow reads the pyramid, writes level metadata and a thumbnail.
  Done when the workflow test asserts level sizes, microns per pixel and the thumbnail checksum for the fixture.
  Depends on INGEST-004, INGEST-010.

- [x] SKEL-006 · Open the slide in Viv
  Signed tile access, one Viv layer, wheel zoom and drag pan. For formats whose header holds a barcode, such as Leica SCN, the viewer reads the slide's geometry from `levels.json` instead of the file header, because SEC-028 (identifying text in de-identified originals) blanks those header fields (decision 17a, 2026-11-02).
  Done when a golden-image test of the fitted view matches within tolerance in CI with software rendering.
  Depends on VIEW-002, TILES-001.
  Size: M.

- [x] SKEL-007 · Draw and save one polygon
  Polygon tool only, stored in PostGIS through the API.
  Done when an E2E test draws, reloads and sees the same polygon.
  Depends on ANN-001, ANN-020.
  Size: M.

- [x] SKEL-008 · Stub decision and submit
  One Agree, Disagree or Not sure on the drawn polygon and a submit that records the reviewer and the time and moves the slide to submitted. Replaces the stub report and sign-out ([ADR 0053](adr/0053-ai-results-review-direction.md)).
  Done when an E2E test submits and the slide shows as submitted in a list, with an audit log entry.
  Depends on GUIDE-001, SEC-003.
  Size: M.

- [ ] SKEL-009 · CI deploys main to production
  Done when merging to main deploys automatically and the skeleton E2E suite runs against production after deploy.
  Depends on OPS-005.
  Size: L.

- [x] SKEL-010 · Skeleton retrospective
  Done when an ADR lists what the skeleton revealed (latency, memory, gaps) and the backlog is edited to reflect it.
  Recorded in [ADR 0169](adr/0169-walking-skeleton-retrospective.md), which added SKEL-011 and SKEL-012 and edited TEST-004 and TEST-007.
  Size: S.

- [ ] SKEL-011 · Skeleton numbers from production and hosted runners
  Every latency number of the skeleton so far is local ([ADR 0169](adr/0169-walking-skeleton-retrospective.md)). Measure the fitted view and the sharp view after a jump on `CMU-1.svs` against production, warm tile fetch p95 from the same region over HTTP/2 or HTTP/3 with the gateway's cache layer on, and the performance budget suite on the hosted runner.
  Done when a result file records those numbers with the machine, browser and network, and `perf-budgets.json` time limits are set from the hosted-runner numbers instead of twice the local baseline.
  Depends on SKEL-009, TILES-002.
  Size: S.

- [x] SKEL-012 · Viewer takes the slide format from ingest
  The live viewer route of SKEL-006 picks the reader from the original's file extension, although INGEST-004 already identifies the format from the bytes. The slide read returns the identified format and the viewer uses it.
  Done when an API test sees the format on the slide read and a viewer test opens a slide whose stored name has the wrong extension.
  Size: S.

---

## 03 IAM · Identity, tenancy, roles, guest access

- [x] IAM-000 · Research check for identity and authorization
  Done when STACK-023 and STACK-028 are confirmed or revised in an ADR.
  Both confirmed in [ADR 0041](adr/0041-identity-and-authorization-rechecked.md).

- [x] IAM-001 · IdP deployment and configuration
  The Zitadel config as an OpenTofu module: the project, a confidential client for the API's BFF login ([ADR 0003](adr/0003-pilot-platform-architecture.md)), and the login policy with TOTP and WebAuthn. Staging is dropped ([ADR 0331](adr/0331-no-staging-environment.md), no staging environment), so the module is proved on the local Zitadel that `make dev` starts (FOUND-009, local development environment). Applying it to the production organisation is out of scope and belongs to OPS-001 (base infrastructure as code).
  Done when `infra/tofu/idp-scratch/run.sh` applies the module from scratch to that local container twice, with an empty second plan and `check.py` passing each time, and the `idp` CI job runs it by starting that container.
  Depends on STACK-028.
  Size: L.

- [x] IAM-002 · Login, logout and session refresh through the BFF
  FastAPI runs the OIDC code flow and refreshes tokens server-side. The SPA only sees a session cookie ([ADR 0003](adr/0003-pilot-platform-architecture.md)). The session lookup is `authenticate` in `parfocal_api.auth` and returns a signed-in user or a platform operator, who is a row in `platform_operators` ([ADR 0024](adr/0024-workspaces-are-tenants.md), [ADR 0025](adr/0025-zitadel-bff-login.md)). IAM-005 turns a signed-in user into a member of the chosen workspace.
  Done when Playwright covers login, refresh after expiry, logout and redirect back to the deep link the user started from.

- [x] IAM-003 · Tenants and organisations
  Tenant table, slug, region, plan, status. An organisation can hold several workspaces (diagnostic, research de-identified, second-opinion network). Each workspace is a tenant and the organisation groups them ([ADR 0024](adr/0024-workspaces-are-tenants.md)).
  Done when API tests create, suspend and reactivate a tenant and a suspended tenant's users are refused.
  Refs kit IA "Other workspaces", mock 1 org switcher, [ADR 0024](adr/0024-workspaces-are-tenants.md).

- [x] IAM-004 · Tenant context and row-level security
  Every request sets the tenant in the database session. RLS policies on every tenant-owned table.
  Done when an isolation test suite runs every list and get endpoint as a user of tenant B against data of tenant A and gets nothing. The suite runs automatically on every new table.
  Depends on FOUND-013.

- [x] IAM-005 · Users, memberships and profiles
  User row linked to the IdP subject, membership per tenant (each workspace is a tenant, [ADR 0024](adr/0024-workspaces-are-tenants.md)), display name, initials, avatar colour, title (MUDr.). A member principal is accepted only with an active membership in its tenant.
  Done when API tests cover membership in two tenants and switching between them.

- [x] IAM-006 · Roles and permissions
  Roles: consultant pathologist, resident, lab lead, lab staff, administrator and outside consultant, with the UX kit's permission matrix ([ADR 0026](adr/0026-roles-and-permission-matrix.md)). A permission matrix in code and a generated doc page. Platform operators sit outside the matrix and only reach `/api/platform/*` ([ADR 0024](adr/0024-workspaces-are-tenants.md)).
  Done when a table-driven test asserts every endpoint's permission for every role.

- [x] IAM-007 · Invitations
  Admins invite by email with a role, invites expire, acceptance creates the membership.
  Done when E2E covers invite, accept and expiry, and the audit log records each step.
  Built as [ADR 0030](adr/0030-invitations-bound-to-verified-email.md) says. The `/invitations/{token}` page waits for the final UI.

- [x] IAM-008 · Workspace switcher
  The top-left organisation and workspace switcher from mock 1 and kit W1.
  Done when a component test and an E2E test switch workspace and the worklist reloads in the new scope.

- [x] IAM-009 · Session policies
  Idle lock after the lab-set time (default 15 min), "sign out on other devices", concurrent session list, and a session lifetime set per workspace instead of IAM-002's fixed 12 h. Built as [ADR 0031](adr/0031-idle-lock-from-explicit-activity.md) says.
  Done when tests cover lock, unlock by signing in again, and remote session revocation.
  The lock screen and the return to the same camera position moved to IAM-021. Refs mock §2.15 Privacy and session.

- [ ] IAM-010 · Idea: Guest consultant links
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Guest consultants belong to the second-opinion idea.
  Expiring, revocable links scoped to one case, optionally one view and its threads, for a user from another organisation. The guest signs in with their own IdP account or a verified email.
  Done when tests prove the guest can read only that case and post only in the shared threads, the link expires, and revocation takes effect within one minute.
  Depends on STACK-023. Refs kit Flow 3, mock 12.
  Size: L.

- [x] IAM-011 · Service accounts and API tokens
  For integrations (LIS adapter, import scripts), with scopes and rotation.
  Done when tests cover scope enforcement and token revocation.
  Built as [ADR 0029](adr/0029-service-accounts-with-own-api-tokens.md) says.

- [x] IAM-012 · Per-organisation SSO
  SAML or OIDC federation per tenant through the IdP, with just-in-time provisioning and role mapping.
  Done when an E2E test logs in through a test SAML IdP.
  Size: L.

- [x] IAM-028 · SSO from the sign-in screen and the SSO spec in CI
  IAM-012 (per-organisation SSO) built SAML sign-in through `/api/auth/sso?domain=`, but the web sign-in page has no SSO entry, the CI job for `apps/e2e/tests/sso.spec.ts` lacks the `STORAGE_*` settings its tenant setup needs, rerunning `connect-saml` on a connected workspace is untested, and a person who already has a password account under the same email is not linked.
  Done when the sign-in screen offers "Sign in with your organisation" that asks for the work email domain, the SSO spec passes in CI, a test reruns `connect-saml` without duplicating the connection, and a test links an existing password account by verified email.
  Depends on IAM-012.
  Size: M.

- [x] IAM-029 · Prove the SSO email domain by DNS
  IAM-028 (SSO from the sign-in screen) links an existing account when the workspace's email domain matches, and ADR 0352 (SSO links an existing account by verified email) leaves proving that the workspace owns the domain as a TODO. A workspace admin adds a DNS TXT record with a token, and the API checks it before `connect-saml` routes or links anyone for that domain.
  Done when tests show an unproven domain neither routes `/api/auth/sso` nor links an account, a proven one does, a lookup failure keeps the last proof, and the ADR's TODO is answered.
  Depends on IAM-028.
  Size: S.

- [x] IAM-013 · SCIM provisioning
  Done when a SCIM test client creates, updates and deactivates users.
  Depends on IAM-012.
  Size: M.

- [x] IAM-014 · Admin console for users and roles
  Admin page screen to list members, change roles and admin rights, deactivate and resend invites.
  Done when component and E2E tests cover each action and each action is audited.
  The screen is ADMIN-003 in the admin page.

- [x] IAM-015 · Availability status and back-up
  Each user can be available, busy until a time (for example during a tumor board) or away with a named back-up. Reassigning (BOARD-007), routing (CASES-011) and STAT notifications (NOTIF-003) respect it, and the account menu (SHELL-012) sets it.
  Done when API tests cover each status and its expiry, and a routing test sends a new case to the back-up of an away user.
  Refs [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md), [ADR 0051](adr/0051-availability-status-and-back-up.md).


- [x] IAM-016 · Roles narrowed by folders
  A membership carries the folders (services) the person works in. Permissions marked folder-scoped in the matrix (see cases, create and edit cases, upload, move slides, take cases, make calls, order lab work, ask for a second opinion, prepare a tumor board, read the team page) apply only inside those folders. Leads may be given every folder. Outside consultants never have folders and keep their guest grant.
  Done when the table-driven permission test from IAM-006 runs every folder-scoped permission inside and outside the folders, and an isolation test proves a list endpoint hides cases of other folders.
  Depends on IAM-006, CASES-003. Refs kit Roles and access page, [ADR 0023](adr/0023-gap-review-backend-first.md). Built as [ADR 0046](adr/0046-roles-narrowed-by-folders.md) says.

- [x] IAM-017 · Emergency access with a reason
  A person may open a case outside their folders after giving a reason. The grant lasts a lab-set time (default 4 h), covers that case only, is marked in the audit log and notifies the folder's lead. Administrators have no patient data permissions and use the same path when they must look at a case.
  Done when API tests cover grant, expiry and refusal without a reason, the audit entry carries the reason, and a permission test proves an administrator cannot read a patient without it.
  Depends on IAM-016, SEC-003. Refs kit W65, kit W71, [ADR 0023](adr/0023-gap-review-backend-first.md). Built as [ADR 0047](adr/0047-emergency-access-with-a-reason.md) says. Notifying the folder's lead waits for NOTIF-001 (notification service).

- [x] IAM-018 · Supervision and signing rights
  A person record holds whether they may sign alone, their supervisor if they may not, and whether a signature is on file. A resident's sign-out is refused and becomes a send-for-review (REPORT-019). A consultant without a signature on file cannot sign. Changing these is a lead's action and is audited.
  Done when API tests cover each combination and the refusal messages, and the audit log records every change.
  Depends on IAM-006. Refs kit W48, kit Flow 14. Built as [ADR 0032](adr/0032-signing-rights-on-the-membership.md) says.

- [ ] IAM-019 · Idea: Sign-in by emailed code for outside consultants
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Guest consultants belong to the second-opinion idea.
  An invited outside consultant signs in with a one-time code sent to the invited address. The code works once, for 10 minutes, and is rate limited per address and per IP. A code for one address never opens another account. The resulting session carries only the guest grants of IAM-010.
  Done when API tests cover success, reuse, expiry, a wrong address, the rate limit and a session that cannot reach anything beyond the grant.
  Depends on IAM-010. Refs kit W49, kit W62, kit Flow 21, [ADR 0023](adr/0023-gap-review-backend-first.md).
  Size: M.

- [x] IAM-020 · Deactivation with hand-over
  Deactivating a person first lists their open work: review tasks they are on, tasks they own, adjudications and open threads. Each item must be reassigned or returned before the deactivation is accepted, either now or at a chosen end date. At the end date their sessions are revoked and they cannot sign in. Their decisions, sign-offs and audit history stay.
  Done when API tests refuse a deactivation with open work, apply one with every item moved, run a scheduled end date with a fake clock, and confirm signed-off evaluations still verify.
  Depends on IAM-014, TASK-007, ADJ-003. Refs kit W51, kit Flow 25.
  Size: M.

- [x] IAM-021 · Lock screen that returns to the same view
  Split from IAM-009. The web app sends `recordActivity` on keyboard, pointer and viewer input at most once a minute, shows the kit's lock screen when the API answers `session-locked`, unlocks through `/api/auth/login?reauth=true` and comes back to the same view and camera position.
  Done when a component test and an E2E test lock an open slide, unlock and find the same camera position.
  After a session that ended, the sign-in page says so and names the last saved decision, as in "Your session ended after 8 hours. Sign in to go on. Your last decision, T5 on A1, is saved.", and signing in returns to that object.
  Depends on IAM-009 and the final UI shell. Refs mock 23 Sign in and lock, mock §2.15 Privacy and session, mock: signin/expired, doc 44.
  Size: M.

- [x] IAM-022 · Researcher, reviewer and admin roles with project roles
  Workspace roles researcher, reviewer and admin, and project roles owner, reviewer and viewer, replace the five membership roles left after ADAPT-001 in the permission matrix, in the `memberships` and `invitations` role checks and in the service account scopes. The kept and reworked permissions are renamed for the new product as [ADR 0054](adr/0054-hospital-code-inventory-and-revert-order.md) lists, and "assigned to them" becomes "in their tasks". No memberships are mapped, because the code is throwaway. A reviewer sees only the projects and tasks they are in. A researcher creates projects, uploads, runs models, creates tasks, resolves disagreements and signs off. An admin manages people, models, sources and security and sees no patient data without IAM-017.
  Done when the table-driven permission test from IAM-006 covers every new role on every endpoint, invitations keep working with the new roles, and an ADR supersedes ADR 0026. Hiding a project from a reviewer who is not in it is tested in PROJ-003.
  Depends on IAM-006, ADAPT-001. Refs doc 37 "Product and roles", [ADR 0053](adr/0053-ai-results-review-direction.md).

- [x] IAM-023 · Sign in and unlock with a passkey
  Sign in and the lock screen offer "Sign in with a passkey" and "Unlock with a passkey" next to the other ways in. The button starts the BFF login with the identity provider's passwordless flow, the browser shows its own passkey window, and a passkey on a phone or security key works through the browser's QR option. Unlocking returns to the same view as IAM-021. Enrolment prompts, a passkey list in settings and an admin policy are not part of this task ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)).
  Done when E2E with a virtual WebAuthn authenticator signs in with a passkey and unlocks a locked slide to the same camera position, and a test shows a cancelled passkey window leaves the sign-in page usable.
  Depends on IAM-001, IAM-002, IAM-021. Refs mock: signin/passkey, mock: signin/lockkey, doc 42.
  Size: M.

- [x] IAM-024 · Admin as a right of a researcher
  `Role` keeps `researcher` and `reviewer`, and `memberships` and `invitations` gain `admin_rights`, which only a researcher may hold. Admin rights grant `manage-people`, `workspace-settings`, `integrations`, `report-templates` editing and `audit-log`, and add no access to project data. Every admin membership and invitation becomes a researcher with admin rights. Removing the right from the last holder is refused, and giving or removing it is audited. The permission page is regenerated with the responsibilities of each role ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md), researcher and reviewer with admin rights).
  Done when the table-driven permission test covers a researcher with and without admin rights and a reviewer on every endpoint, a migration test turns an admin membership and an invitation into a researcher with admin rights, an API test refuses removing the last holder and refuses the right on a reviewer, and the audit entry is checked.
  Depends on IAM-022. Refs doc 43, kit: Pipeline and roles.

- [x] IAM-025 · Ask for a second factor at sign-in when a workspace requires it
  ADMIN-009 saves a workspace's two_factor_required switch from the Admin Security page, but sign-in does not read it, so the page says it is not enforced yet. When the switch is on, sign-in into that workspace asks the IdP for a second factor, through acr_values or the organisation's MFA policy, and a session without one is refused with a clear message. The Security page then drops its "not enforced yet" wording.
  Done when an API test refuses a one-factor session on a workspace that requires two and accepts it on one that does not, and the browser test for the Security page checks the new wording.
  Depends on ADMIN-009, IAM-001.
  Size: M.

- [x] IAM-030 · A SCIM-created person signs in through SAML without a duplicate
  IAM-013 (SCIM provisioning) creates people through Zitadel's own SCIM server, but a SCIM-created user's first SAML sign-in may collide with Zitadel's auto-creation because linking is off. Configure the SAML provider to link by email to the SCIM user, and check that one workspace's SCIM token cannot reach another workspace's endpoint and how fast an open session ends after deactivation.
  Done when a test on the local Zitadel creates a user by SCIM, signs them in through a test SAML provider into the same user, and refuses a cross-workspace SCIM token.
  Depends on IAM-013. Size: S.
- [x] IAM-031 · Requests from one session run in parallel
  Production on 2026-11-17 answered 20 parallel `/api/me` calls from one browser session one after another in 17 s, while 20 parallel calls without a cookie finished in 0.8 s. `authenticate` in `auth.py` takes `SELECT ... FOR UPDATE` on the session row and holds it through the session limits, membership, second factor and rate counter queries, each a round trip to the US database, and across a Zitadel refresh when the access token nears expiry, which costs 2 to 5 s. The rate counter upsert in the same transaction locks one counter row per person as well. Read the session without a lock, take `FOR UPDATE` only to refresh and check again under the lock that a refresh is still due, touch `last_seen_at` with a plain update, and count the rate limit in its own short transaction, so concurrent requests of one session never wait on each other except while one refreshes.
  Done when an API test fires 20 concurrent requests with one session cookie against the local stack and they finish in under three times the time of one, a test shows two concurrent requests near expiry refresh the tokens once, and the existing session, lock, two-factor and rate limit tests still pass.
  Size: S.
- [x] IAM-026 · A workspace on a shared mail domain is not open to strangers
  A person who creates a workspace saves their mail domain on it with the join policy `join`, and only a hand-kept list of 32 domains and 7 prefixes keeps consumer mail providers out ([tenant isolation review](results/2026-11-09-tenant-isolation-review.md), confirmed finding 1). On a provider missing from the list, such as `onet.pl`, `btinternet.com` or `comcast.net`, any stranger with a free mailbox sees the workspace's name, logo and counts and joins it as a reviewer. Decision 84 (a new workspace and its mail domain) chose 84a on 2026-11-13: a new workspace saves no domain, and an admin turns on joining by domain in the join settings, which already check that the domain is the admin's own and not public.
  Done when a test shows a stranger on an unlisted shared provider neither listing nor joining a workspace made there, and the chosen rule is recorded.
  Size: S.
- [ ] IAM-027 · Real sign-up and sign-in from the app's own screens
  The sign-up and sign-in screens run against draft auth calls that only the fake backend answers, so in production nobody can create an account from the app ([ADR 0267](adr/0267-sign-up-and-setup-flow.md), the sign-up and setup flow, says the screens swap their calls without a redesign). The API creates the person in Zitadel through its user API, Zitadel or the app's mail sends the six-digit code, confirming it verifies the email, and the person lands signed in on the first setup step. Sign-in with a password from the app's own screen goes through Zitadel's session API and finishes the OIDC request, so the BFF cookie stays as [ADR 0025](adr/0025-zitadel-bff-login.md) (Zitadel login through the BFF) built it. The service user and its key for production are created only after the owner's yes.
  Done when API tests cover create, code check, resend, an existing account and a wrong password against a faked Zitadel, an E2E signs up and reaches setup, and a manual run against the real Zitadel creates an account from app.parfocal.eu.
  Depends on IAM-002, ONB-002. Size: L.
- [x] IAM-032 · Passkeys and sign-in emails work on the deployed app
  The owner reported on 2026-11-17 that passkeys do not work on app.parfocal.eu and that he still types a password. Adding a passkey after sign-in or in settings saves it in the macOS or iCloud Keychain with the right relying party for app.parfocal.eu, the sign-in page offers a saved passkey through the browser's autofill (`autocomplete="username webauthn"`), and verification, password reset and passkey setup emails are sent from the deployed app.
  Done when unit and API tests cover passkey registration and passkey sign-in against a faked Zitadel, a Playwright spec with a virtual authenticator adds a passkey and signs in with it, and the Zitadel and Resend settings that send the emails are recorded.
  Depends on IAM-023, IAM-027. Size: M.
- [x] IAM-033 · Reset a forgotten password and manage passkeys from the app
  IAM-027 (real sign-up and sign-in from the app's own screens) dropped Forgot password from the app's sign-in page, so a person who forgets the password has no way back without the hosted Zitadel page. The app asks Zitadel for a reset code (`POST /v2/users/{id}/password_reset` with a returned or emailed code, sent through the Resend SMTP provider), takes the code and a new password on its own screen and signs in. Settings also lists saved passkeys with their device names and removes one, and an email can send a passkey setup link for another device.
  Done when API tests against a faked Zitadel cover the reset request, a wrong code and a new password, an E2E resets a password and removes a passkey, and one reset email sent from app.parfocal.eu to an agent test mailbox shows as delivered in Resend.
  Depends on IAM-032. Size: M.
- [x] IAM-034 · The reset email link opens the app's reset screen
  The password reset email from app.parfocal.eu has a Reset password button that opens Zitadel's hosted page (`/ui/v2/login/password/set`) instead of the app's own reset screen, where the six-character code from the same email works. Ask Zitadel for a link with a URL template that points to the app and opens the reset scene with the code filled in (the person's address is not in the template, so the link also needs a way to find the address, such as the user ID the template can carry).
  Done when API tests against a faked Zitadel check the URL template, a web test opens the link and lands on the reset screen with the code filled in, and a reset email from app.parfocal.eu shows a link to the app origin.
  Depends on IAM-033. Size: S.

---

## 04 SEC · Security and compliance (GDPR, HIPAA, ISO 27001 readiness)

- [x] SEC-000 · Research check for compliance controls
  Map GDPR articles, the HIPAA Security Rule safeguards and ISO 27001:2022 Annex A controls to the backlog.
  Done when a control matrix in `docs/compliance/controls.md` links each control to a task ID or marks it as policy work.
  The matrix is [compliance/controls.md](compliance/controls.md). Its 9 gaps are listed there as candidate tasks. TODO: control names were written from memory and must be checked against the standards' texts.

- [x] SEC-001 · Data classification and PHI inventory
  Classify every field (PHI, personal, operational, public). Generate a data map from model annotations in code.
  Done when a CI check fails if a new column lacks a classification.
  Classes and where they are declared are in [ADR 0028](adr/0028-data-classes-on-columns.md).

- [ ] SEC-002 · Encryption in transit and at rest
  TLS 1.2+ everywhere including internal traffic, encrypted volumes, buckets and backups, HSTS.
  Done when an automated config test (for example tfsec or checkov rules) passes and a TLS scan scores A.
  Size: L.

- [x] SEC-003 · Audit log
  Append-only audit table with hash chaining. Every PHI read (case open, slide open, report view), every write that matters clinically (annotation accept, review decision, sign-out, amendment), every permission change. Export for auditors.
  Done when tests prove entries cannot be updated or deleted by the app role, the chain verifies, and an auditor export lists a case's full history.
  Built as [ADR 0027](adr/0027-audit-log-hash-chain-in-postgres.md) says. PHI reads and clinical writes are recorded by the tasks that build them, through `parfocal_api.audit.record`.
  Refs Concentriq report (21 CFR Part 11, ALCOA+).

- [x] SEC-004 · Field-level encryption for direct identifiers
  Patient name, MRN and birth date encrypted with tenant data keys from `parfocal_common.envelope` ([ADR 0033](adr/0033-envelope-encryption-with-tenant-data-keys.md)), stored wrapped in a `tenant_keys` table. Search uses blind indexes under a per-tenant index key that is destroyed with the data keys.
  Done when tests show ciphertext at rest, correct search, and unreadable data after the tenant key is destroyed.
  Depends on STACK-037. Search is decided in [ADR 0034](adr/0034-blind-indexes-for-encrypted-patient-identifiers.md).

- [x] SEC-005 · Data residency enforcement
  Tenant region pins storage, database and GPU processing to that region. Not enforced during the pilot. Built before the first tenant with real PHI ([ADR 0003](adr/0003-pilot-platform-architecture.md)). Since 2026-11-16 this task builds the rule in the job claim behind a switch ([ADR 0345](adr/0345-job-claims-respect-the-tenant-region.md), job claims respect the tenant region behind one switch), and OPS-020 (pin storage, database and Modal functions per region) pins the cloud resources.
  Done when a test fails if a job for an EU tenant is scheduled on a non-EU queue.
  Size: L.

- [x] SEC-006 · Retention policies
  Per tenant retention for slides, annotations, reports and audit records, with legal hold.
  Done when a scheduled job test deletes expired data, skips held data and audits the deletion.
  Refs [ADR 0089](adr/0089-retention-purge-and-audit-re-anchor.md).

- [x] SEC-007 · Right to access and erasure workflows
  Export all personal data for a data subject. Erase or pseudonymise on request where law allows, with reports kept per legal duty.
  Done when tests cover both workflows end to end.
  Refs [ADR 0090](adr/0090-access-export-and-erasure.md).

- [x] SEC-008 · De-identified projects
  A de-identified project never holds a direct identifier. Upload strips names and record numbers from file metadata and hides label and macro images. Copying slides from a clinical project into a de-identified one replaces case IDs with stable pseudonyms and removes label images.
  Done when tests prove no direct identifier, label image or macro image with a barcode reaches a de-identified project, through upload, link import, webhook and copy.
  Depends on PROJ-002, SEC-009. Refs doc 37 "Data model", [ADR 0053](adr/0053-ai-results-review-direction.md).
  The label route already refuses every de-identified project ([ADR 0124](adr/0124-labels-and-macros-only-for-whole-project-readers-in-clinical-projects.md), labels and macros only for whole-project readers in clinical projects). Ingest still extracts labels and macros in a de-identified project, and this task stops that, so they are never stored and a later switch to clinical shows none, as the owner chose on 2026-11-02.
  Size: L.

- [x] SEC-028 · Identifying text in de-identified originals
  A slide file's own text tags can name the patient or the case, such as the `Filename` and user fields of an SVS ImageDescription, NDPI and Philips text tags and DICOM attributes. In a de-identified project none of that text may reach a reader. Ingest finds the identifying tags of each format and records their byte ranges, and in a de-identified project the slide byte route serves those ranges with the text replaced by spaces of the same length, so the stored original keeps its bytes and SHA-256 (the owner's answer to decision 16a on 2026-11-02). The same blanking closes header fields that hold a barcode, such as `<barcode>` in the Leica SCN header XML, for every reader who may not see labels, in any privacy mode (decision 17a, [ADR 0137](adr/0137-capability-tokens-for-slide-bytes.md), capability tokens for slide bytes).
  Done when an upload fixture with a name in its SVS ImageDescription is read through the slide byte route of a de-identified project without the name, the viewer still opens it, the stored original keeps its SHA-256, and a Leica SCN fixture read by a task reviewer without label rights shows no barcode.
  Depends on PROJ-002, TILES-001. Split from PROJ-002 (privacy modes) on 2026-11-02. Refs [ADR 0124](adr/0124-labels-and-macros-only-for-whole-project-readers-in-clinical-projects.md).
  Size: L.

- [x] SEC-029 · Security contact for each workspace
  SEC-018 (incident response runbook) tells workspaces about a breach within 24 hours, but a workspace has no security contact to tell. Add a security contact address to the workspace settings, shown to workspace admins and required before a workspace holds clinical data, and point the runbook at it.
  Done when API tests cover setting, reading and requiring the contact with isolation and audit, and a component test covers the admin field.
  Depends on SEC-018.
  Size: S.

- [ ] SEC-030 · Legal review of the GDPR documents before the first real tenant (on hold)
  The SEC-021 (GDPR documentation) drafts in `docs/compliance/` use generic defaults the owner accepted on 2026-11-04: the owner as the legal entity, no DPO, retention of 30 days for unaccepted invitations and ended sessions, 90 days for read notifications and 1 year for operator records, analytics without device storage treated as needing no consent ([ADR 0171](adr/0171-analytics-without-device-storage.md)), and no clinical use claimed, so no medical device assessment. Before the first tenant with real patient data, counsel reads the records of processing, the DPIA, the DPA template, the subprocessor list, the cookie and storage policy and the incident response runbook, and the owner fills every TODO they leave: the registered entity and address, whether a DPO is needed, the supervisory authority and national CSIRT, counsel's contact, the DPA notice hours and the consent reading in the first tenants' countries.
  Done when counsel's comments are applied, no TODO about the entity, DPO, authority or counsel remains in `docs/compliance/`, and the log records the review date.
  Depends on SEC-021.
  Needs: owner.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: M.

- [x] SEC-009 · Slide label and macro image handling
  Label and macro images can contain names and barcodes. They are stored separately, shown only to permitted roles, and excluded from guest and research access.
  Done when permission tests cover each role.
  INGEST-017 (publish step and slide status) stores them under `t/{tenant}/restricted/{slide}/` and records which exist in `slides.restricted_images` ([ADR 0122](adr/0122-ingest-publishes-the-slide-row-only-when-it-is-ready.md)). Guests no longer exist and research access means a de-identified project. `getRestrictedImage` serves them only in clinical projects to project owners and viewers and to emergency access, audits every read, and they are deleted with the slide by the retention purge and on patient erasure ([ADR 0124](adr/0124-labels-and-macros-only-for-whole-project-readers-in-clinical-projects.md), proposed).

- [x] SEC-010 · PHI-safe telemetry
  Analytics, logs, traces and error reports carry no PHI. URLs use ids, never names.
  Done when an automated scan of a full E2E run's telemetry finds no seeded patient names. The scan reads the console and file exporter output, because non-production environments do not export ([ADR 0005](adr/0005-external-sends-only-in-production.md)).
  Size: M.

- [x] SEC-011 · Security headers and CSP
  Strict CSP with nonces, COOP same-origin, COEP credentialless, CORP, Referrer-Policy, Permissions-Policy allowing WebHID and gamepad only where needed.
  Done when a header test runs against production after each deploy, through the production smoke step `workers/deploy/src/parfocal_deploy/smoke.py` (there is no staging, [ADR 0331](adr/0331-no-staging-environment.md), no staging environment), and the ONNX WASM threads and module workers still work.
  Refs doc 14.
  Size: M.

- [x] SEC-012 · Rate limiting and abuse protection
  Per user and per tenant limits on API and upload, bot protection on auth.
  Done when load tests show limits enforced with proper 429 responses.
  Refs [ADR 0088](adr/0088-rate-limits-in-postgres-and-at-the-edge.md). Per-IP limits and bot protection on login moved to SEC-027.

- [x] SEC-013 · Secrets management in all environments
  Done when no secret exists in the repo (scanner in CI), runtime secrets come from the secret store, and rotation is documented and tested in a drill environment.
  Depends on STACK-037.
  Size: L.

- [ ] SEC-014 · Backups and restore testing
  Point-in-time recovery for Postgres, versioned buckets for slides and results. TODO: confirm whether R2 supports object versioning, and if not, use write-once keys plus a protected copy.
  Done when a monthly automated restore into a scratch environment passes integrity checks.
  Size: L.

- [x] SEC-015 · Vulnerability management
  Container, dependency and IaC scanning with SLAs by severity.
  Done when the scanners gate CI and a weekly report is generated.
  Size: M.

- [x] SEC-016 · Threat model
  STRIDE threat model for upload, tile access, guest links, AI jobs and realtime.
  Done when `docs/security/threat-model.md` exists and each high risk links to a mitigation task.
  Refs [threat model](security/threat-model.md).

- [ ] SEC-017 · Access reviews and least privilege for staff (on hold)
  Break-glass access for support with justification and audit, quarterly access review export.
  Done when tests cover break-glass flow and its audit entries.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: M.

- [x] SEC-018 · Incident response and breach notification runbook
  Done when the runbook exists, a tabletop exercise is recorded, and contacts are configured for alerting.
  Size: M.

- [ ] SEC-019 · Policies for ISO 27001 readiness (on hold)
  Information security policy, access control, supplier management, change management, business continuity, asset inventory.
  Done when the documents exist in `docs/compliance/` and each references the technical controls implementing it.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: M.

- [ ] SEC-020 · HIPAA readiness pack (on hold)
  BAA template, list of subprocessors with BAAs, risk analysis, workforce training record.
  Done when the pack exists and every subprocessor in the infrastructure has a BAA status recorded.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: M.

- [x] SEC-021 · GDPR documentation
  Records of processing, DPIA for AI-assisted diagnosis, DPA template, subprocessor list, cookie and consent policy.
  Done when the documents exist and the consent banner (if any analytics need consent) is implemented and tested.
  Size: M.

- [ ] SEC-022 · External penetration test (on hold)
  Done when an external test covers web, API, guest links and tile access, and every high finding is fixed and retested.
  Depends on M5.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: L.

- [ ] SEC-023 · Idea: Electronic signature record for sign-out
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Sign-off of an evaluation confirms with single sign-on instead (ADJ-004), and so does the sign-out of a clinical report (REPORT-008, [ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Sign-out requires re-authentication within a short window and records meaning, signer, time and content hash.
  Done when tests prove a signed report's hash detects tampering.
  Refs REPORT-008.
  Size: M.


- [x] SEC-024 · Audit log queries and signed export
  Query the audit log by person, patient, case, kind of action and dates. Leads see their department, administrators everything, nobody can change it. An export is a signed file that lists every matching entry with emergency access and its reason marked, for a patient's access request or an inspection.
  Done when API tests cover each filter and the permission split, and a test verifies the export's signature and that it matches the hash chain from SEC-003.
  Depends on SEC-003, IAM-017. Refs kit W71, kit Flow 29. Built as [ADR 0073](adr/0073-audit-queries-and-signed-export.md) says: leads and departments are gone, so admins see the whole workspace.

- [x] SEC-025 · Origin check on cookie writes
  Requests with an unsafe method and the session cookie are refused unless their `Origin` header, or `Sec-Fetch-Site: same-origin` when it is absent, matches the app origin. SameSite=Strict does not stop a sibling subdomain of the same site ([threat model](security/threat-model.md) X1).
  Done when API tests refuse a write from another origin and from a same-site subdomain, accept one from the app origin, and leave service tokens and the login callback working.

- [x] SEC-026 · Isolated parsing of uploaded files
  Slide readers and result parsers run in a worker with no network egress except the job's own storage keys, no secrets beyond a job token scoped to one tenant and slide, a memory and time limit and a non-root user ([threat model](security/threat-model.md) U2).
  Done when a test shows a parser job cannot reach the network or read another key, and an oversized or slow parse is stopped and reported as a failed check.
  Depends on AIP-006, INGEST-003.
  Size: L.

- [x] SEC-045 · Isolate the remaining parse steps and run them in a Modal sandbox
  SEC-026 isolates identify, scan and validate in a child process with an audit hook, which native reader code can bypass. The index and derive steps, result-file parsing and patch export still read files inside the worker, and the parser runs as the worker's user. Move those steps into the same child, run the child as its own user, and run parses in a network-blocked Modal sandbox with the file passed in and the app-level secrets moved off.
  Done when tests show index, derive, result parsing and patch export run in the child with the same limits, a local test shows the parse user cannot read the worker's environment, and the ADR's sandbox TODOs are answered. Deploying the sandbox is an additive production write under ADR 0151 (standing approval within $30 a month).
  Depends on SEC-026.
  Size: L.

- [x] SEC-048 · Rotation commands for the keys secret
  Bootstrap writes the Modal secret `parfocal-api-keys` only when it is missing and then generates every key in it, so deleting it to rotate one value makes every tenant's encrypted fields unreadable ([knowledge/secrets.md](knowledge/secrets.md)). Add a deploy command that changes one value and keeps the rest: prepend a master key, retire one after `key_rotation check-retire` passes, replace the session or a token key in the secret and the Worker together, and reset the `parfocal_app` password with the new `DATABASE_URL`.
  Done when tests against fakes show each command keeps every other value, refuses to drop a master key that still wraps tenant keys, and never passes a secret as a command argument.
  Depends on SEC-013.
  Size: M.

- [x] SEC-049 · An overlap window for session and token keys
  `SESSION_KEY`, `TILE_TOKEN_KEY` and `ROOM_TOKEN_KEY` each hold one key, so rotating the first signs everyone out and rotating the others breaks open viewers for up to 10 minutes. Accept a list, newest first, sign with the first and verify with any, in the API and in the Worker.
  Done when API and Worker tests show a token or session sealed with the previous key still opens while it is listed and stops once it is removed.
  Depends on SEC-013.
  Size: M.

- [x] SEC-050 · The per-person rate limit fits a real viewer session
  TEST-019 (application performance on main paths) hit HTTP 429 from one person after about four rounds of opening slides, jumping and deciding, under the default `rate_limit_person_per_minute` of 600. Count the API requests a busy viewer session really makes per minute (opening slides, panning with annotations and overlays, deciding through a worklist), and set the limit, or exempt the read routes that the viewer calls per viewport, so one person never meets the limit while a script that floods the API still does.
  Done when a test replays a recorded busy session's request rate without a 429, a flood test still gets 429, and the chosen limit and its measured basis are in a result file.
  Depends on TEST-019.
  Size: S.

- [x] SEC-051 · Carry a slide into the parse sandbox once per job
  SEC-045 (isolate the remaining parse steps) starts one Modal sandbox per parse step and copies the fetched file into each. On the 1.1 GB `test_001.tif` the five copies took 81 and 90 percent of the sandboxed parse time in two runs, 63 of 77 s and 138 of 154 s, against 15 s for the same five steps as a local child ([result](results/2026-11-18-parse-sandbox-real-slide.md)). Carry the file once per job, either with one sandbox kept for the job's parse steps or with one per-job `modal.Volume` mounted read-only into each sandbox, and keep the network block, the memory cap and the per-step deadline.
  Done when the slide probe shows the file carried once for the five steps on a real 1 GB slide, the isolation tests still pass, and ADR 0325 (isolated parsing of uploaded files) names the chosen way.
  Depends on SEC-045.
  Size: M.

- [x] SEC-052 · The admin API and the Admin page agree on who may read workspace settings
  On 2026-11-23 the PILOT-011 walk (a numbered walkthrough page of the whole deployed app, per role) found that role-researcher, a researcher without admin rights, is refused by the Admin page but gets 200 from GET /api/tenant/overview, /storage, /webhooks, /security, /retention and /import-sources, while /api/tenant/audit-events answers 403. The routes check role permissions such as WORKSPACE_SETTINGS and INTEGRATIONS, which the permission matrix grants a researcher, and the page checks admin rights. Decide which is meant, write it in an ADR if it changes the matrix, and make the routes, the page and apps/api/tests/test_permissions.py agree. Webhook targets and security settings should not reach someone the page refuses.
  Done when the permission matrix test states the chosen rule for each admin read, a browser spec shows the page and the API agree for a researcher without admin rights, and the deployed check as role-researcher matches.
  Depends on nothing. Size: S.
- [x] SEC-053 · No API answer is kept in a shared cache
  On 2026-11-23 the deployed walk found that Cloudflare cached GET /api/review-tasks/ID/evaluation/exports/objects.csv for 4 hours (max-age 14400, CF-Cache-Status HIT), so a request with no cookie read 3 rows a researcher had fetched, and decisions.csv stayed stale after 30 new decisions. The API set no Cache-Control and Cloudflare caches .csv and .pdf by extension. The Worker now fetches the API with cache no-store and marks any API answer without its own rule private, no-store, and the API adds the same default in a middleware.
  Done when the edge and API tests prove the default, and on the deployed app a signed-out request for a fresh export URL answers 401 and the response carries private, no-store with CF-Cache-Status not HIT.
  Depends on nothing. Size: S.
- [x] SEC-027 · Edge limits per IP
  The edge Worker limits login, upload and tile requests per client address with Cloudflare's rate limiting binding, and adds bot protection to login ([threat model](security/threat-model.md) X3 and T4).
  Done when a local test shows a login flood from one address answered with 429 while another address signs in, and an on-demand check against production, a tiny login burst from one address that stops at the first 429 (there is no staging, [ADR 0331](adr/0331-no-staging-environment.md)), ends with a 429.
  Depends on SEC-012, STACK-025. Split from SEC-012 by [ADR 0088](adr/0088-rate-limits-in-postgres-and-at-the-edge.md).
  Size: M.

- [x] SEC-031 · Hard stops for destructive agent actions
  The production rules in `AGENTS.md` are prose. The owner's sessions run with permissions bypassed and no deny list, the connected MCP servers give every session and subagent tools that delete a Neon project or branch and an R2 bucket, and `.env` holds a Cloudflare token that writes R2 and DNS ([project review](results/2026-11-09-project-review.md)). Add deny rules or a `PreToolUse` guard in `.claude/settings.json` for destructive MCP tools and for commands that destroy, delete, purge, rotate or reset cloud resources, remove the two deprecated Cloudflare MCP servers (bindings and observability) from `.mcp.json`, and keep a token limited to dev and staging in `.env`, which the owner creates. Additive production writes under ADR 0151 (standing approval within $30 a month) stay allowed.
  Done when a guard test proves the listed tools and commands are refused for agents, the deprecated servers are gone, [knowledge/agent-tooling.md](knowledge/agent-tooling.md) lists what is refused and how the owner runs such an action, and `.env.example` names the limited token.
  Size: M.

- [x] SEC-032 · The API and the workers refuse a database role that bypasses row-level security
  Tenant isolation rests on the role in `DATABASE_URL` being neither a superuser nor a `BYPASSRLS` role, and nothing checked it ([tenant isolation review](results/2026-11-09-tenant-isolation-review.md), confirmed finding 3). With the owner connection string, which Neon hands out by default, every route would read and change every workspace's rows with no error. Add `require_row_security` to `parfocal_common.db` and call it when the API starts, in the worker loop and in the retention, stale upload and operator commands.
  Done when a db test shows the API, the worker loop and each command raising `UnsafeDatabaseRoleError` for the owner role and passing for `parfocal_app`, and [knowledge/database.md](knowledge/database.md) says how to create the role on Neon.
  Size: S.

- [x] SEC-033 · Isolation checks that read the policies and probe every table
  The isolation checks compare policy names and GET routes only ([tenant isolation review](results/2026-11-09-tenant-isolation-review.md), confirmed finding 2). A policy written as `USING (true)`, a second permissive policy, a tenant table with no seeded row and an unscoped write route all pass today, and 172 of 306 operations are not GET. Pin every policy's command, kind, roles and both expressions in a reviewed snapshot file, and probe every table with a `tenant_id` column as `parfocal_app` under another workspace's scope and under no scope. SEC-043 (every write route is sent as another workspace) covers the routes.
  Done when the snapshot test fails on a changed or added policy and the probe fails for a tenant table that shows a row or has none seeded.
  Size: S.

- [x] SEC-034 · Narrow three database escape hatches
  Three rules allow more than the code that uses them needs ([tenant isolation review](results/2026-11-09-tenant-isolation-review.md), confirmed finding 4). The auth scope may rewrite any column of any workspace's `api_tokens` row though it only sets `last_used_at`, a signed-in person may change their own `email` and `subject` in `users` though only the email schedule is self-service, and the join routes open a scope with platform and auth both on for a workspace id taken from the URL. None is reachable from a request today. Grant `UPDATE` on `api_tokens` by column, refuse a change of `email` or `subject` outside the auth and platform scopes, and make the join routes check under the platform scope first and then write under the tenant scope, as accepting an invitation does.
  Done when a database probe as `parfocal_app` fails to move or revive an API token under the auth scope and fails to change the person's own email under a member scope, and the join routes pass their tests without the platform flag in the write transaction.
  Size: M.

- [x] SEC-035 · Foreign keys to tenant tables carry the tenant
  About sixty foreign keys to tenant tables leave out `tenant_id`, and foreign key checks ignore row-level security, so a row in one workspace can name a parent in another when a route skips the parent check ([tenant isolation review](results/2026-11-09-tenant-isolation-review.md), suspicion 2). Eight sampled insert paths all check the parent first, the others were not read. Add `UNIQUE (id, tenant_id)` to the parents that lack it and make the single-column keys composite, starting with `resume_states`, `display_choices`, `display_presets`, `lab_model_projects` and `threads`, whose rows a client names directly.
  Done when a database probe as `parfocal_app` fails to insert a child that names a parent of another workspace for every key in the review's list, and the db tests pass.
  Depends on FOUND-035.
  Size: M.

- [x] SEC-046 · Composite foreign keys to tenant tables carry the tenant
  SEC-035 made every single-column key between workspace tables include `tenant_id`, but 44 composite keys of the form `(x_id, project_id)` or `(task_id, slide_id)` still leave it out, so a row can still name a parent pair in another workspace when a route skips the parent check. The list is in `docs/knowledge/database.md`.
  Done when the SEC-035 probe as `parfocal_app` also covers every composite key and fails each cross-workspace insert, the guard test rejects a new composite key without `tenant_id`, and the db tests pass.
  Depends on SEC-035.
  Size: M.

- [x] SEC-036 · A removed person cannot rejoin a room
  After a revoke closes the socket, the same room token joins again until it expires, and an older token that joins later overwrites the index entry so a revoke can miss a newer socket ([edge token review](results/2026-11-09-edge-token-review.md), finding C1). ADR 0140 (realtime rooms and room tokens) says a removed person stops receiving events at once.
  Done when edge tests show a refused rejoin with the token held before the revoke and a revoke that closes the newer socket after an older token joined.
  Size: M.

- [x] SEC-037 · Caps on room sockets and limits on the room routes
  A member can open thousands of sockets to one room with one token and send frames in a loop, the room routes have no limit class, and the internal route reads the whole body before it checks the signature ([edge token review](results/2026-11-09-edge-token-review.md), finding C2). Cap the sockets of one person in one room, count `/rt/` and `/rt-internal/` in the edge limits, and refuse a missing signature header or an oversized body before reading it. Belongs with SEC-027 (edge limits per IP).
  Done when edge tests show the ninth socket of one person in one room refused, both routes in a limit class, and an oversized or unsigned internal call refused unread.
  Size: M.

- [x] SEC-038 · Tile and room keys of at least 32 bytes
  The API signs tile tokens with an empty key when `TILE_TOKEN_KEY` is empty or a placeholder, because only the room issuer refuses an empty value and the decode drops characters outside the alphabet, and the Worker accepts a key of any length ([edge token review](results/2026-11-09-edge-token-review.md), finding C3).
  Done when an empty, placeholder or short key answers 503 for tile and room access in the API tests and the Worker's `signingKey` refuses a key under 32 bytes.
  Size: S.

- [x] SEC-039 · Every edge response carries the security headers, also after a throw
  `GET /rt/%zz` makes `decodeURIComponent` throw, and nothing catches it, so Cloudflare serves its own error page without the headers of ADR 0156 (security headers in the edge Worker). A missing binding takes the same path ([edge token review](results/2026-11-09-edge-token-review.md), finding C4).
  Done when an edge test shows a malformed room path answered as a 404 problem and any throw answered as a 500 problem, both with the headers.
  Size: S.

- [x] SEC-040 · Presence in a blinded task
  A reviewer in a blinded task receives `presence.joined` and `presence.left` with the other reviewers' user ids, and presence is also announced in task and user rooms, which ADR 0269 (realtime event model by room and kind) does not list ([edge token review](results/2026-11-09-edge-token-review.md), finding C5). Decision 85 (presence in a blinded review) chose 85a on 2026-11-13: a reviewer who has not submitted in a blinded task neither receives presence nor is announced.
  Done when the chosen rule has an API test and an edge test, and presence is sent only in the room kinds the record lists.
  Size: S.

- [x] SEC-041 · The closed range check does not trust the size in the token
  The check of restricted byte ranges uses the size in the tile token, so it would be skipped or misaligned if the stored object were ever larger ([edge token review](results/2026-11-09-edge-token-review.md), suspicion S2). The two sizes cannot differ today.
  Done when an edge test with a token whose size is smaller than the object shows no closed range read for the three ranges in the review, and a negative size is refused.
  Size: S.

- [x] SEC-042 · The edge limits and the bot check guard the real API path
  The Worker has no `/api` branch and no API origin, so the login and upload limits and the Turnstile check run on paths it answers with the app page, while the API would be reached at its own address with no edge limit ([edge token review](results/2026-11-09-edge-token-review.md), suspicion S1). The limits also fail open when a binding is absent, and the login match is exact. Decide the route with the staging slice: proxy `/api` through the Worker with a secret header that the API requires, fail closed outside local runs, and normalise the path before matching.
  Done when a Worker test shows `/api/health` forwarded to the API origin, the deployed check shows the API address refusing a request that skipped the Worker, and a missing limit binding answers 503 outside local runs.
  Depends on OPS-002.
  Size: M.

- [x] SEC-043 · Every write route is sent as another workspace
  The isolation suite lists and probes only GET operations, 134 of 306, and two hand-written tests cover the rest ([tenant isolation review](results/2026-11-09-tenant-isolation-review.md), confirmed finding 2). Classify every operation of every method, give each write operation a path and body built from one workspace's ids, send it as the other workspace and expect 403 or 404 with unchanged row counts.
  Done when a test fails when an operation of any method is missing from the suite and every write operation is refused for the other workspace.
  Size: L.

- [x] SEC-044 · A write on my own path that carries another workspace's id is refused
  SEC-043 (every write route is sent as another workspace) builds the whole request from the other workspace's ids, so the first lookup on the path refuses it before any id in the body or further down the path is read. Send each write on the caller's own path with the body or query built from the other workspace, and again with only the first path id the caller's own, and expect a 4xx with no row of either workspace changed.
  Done when both mixes run for every probed write that has an id to mix and none is accepted or changes a row.
  Size: S.

---

## 33 I18N · Internationalisation readiness

- [x] I18N-000 · Research check for i18n libraries
  Candidates: Lingui, FormatJS (react-intl), i18next with ICU. Default: Lingui with ICU messages and extraction.
  Done when an ADR exists.
  Size: S.

- [x] I18N-001 · String externalisation in the web app
  Done when the i18n layer, an extracted English catalogue, a pseudo-locale test and a lint rule that fails on new raw string literals in JSX are in, with the files not yet converted on a baseline list. The owner accepted this setup slice on 2026-11-14 and the conversion moved to I18N-004 and I18N-005.
  Uses Lingui 6 with ICU messages, PO catalogues and the `en-XA` pseudo locale per [ADR 0173](adr/0173-lingui-for-web-app-strings.md).
  Depends on I18N-000.
  Size: M.

- [x] I18N-004 · Convert the viewer, review and annotate screens to the i18n layer
  Move every raw string in the viewer, review, annotate and compare screens of `apps/web` into Lingui messages and drop those files from the I18N-001 baseline list.
  Done when those files are off the baseline, the pseudo-locale test covers one screen of each area and the English catalogue is extracted.
  Depends on I18N-001.
  Size: M.

- [x] I18N-005 · Convert the remaining screens and empty the baseline
  Convert every other file still on the I18N-001 baseline list, then delete the list so the lint rule covers the whole app.
  Done when the baseline list is gone, the lint rule passes with no exceptions and the pseudo-locale test renders the shell, home, settings and admin screens with every string translated.
  Depends on I18N-004.
  Size: M.

- [x] I18N-002 · Locale-aware formatting
  Numbers, dates, durations, lengths (µm and mm) and percentages formatted through one module that reads the user's settings.
  Done when unit tests cover each formatter, including tabular figures for measurements.
  Size: S.

- [x] I18N-003 · Backend messages and report templates are locale-ready
  Report templates and emails take a locale parameter even though only English ships.
  Done when a pseudo-locale test renders a report and an email with every string translated.
  Size: M.

---

## 05 INGEST · Slide upload, validation and indexing

Since [ADR 0053](adr/0053-ai-results-review-direction.md) an upload carries slides and their AI result files together through three steps, Files, Check and Upload (mock: upload, [ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)). Result files are read and checked by the RSET epic, and no model runs on arrival.

Formats in scope, all read natively: Aperio SVS (JPEG and JPEG 2000), generic tiled TIFF, OME-TIFF (8 and 16 bit), Hamamatsu NDPI (including files above 4 GB), Ventana BIF, Leica SCN, Philips TIFF, Huron TIFF, ARGOS TIFF, OME-Zarr v0.4 and v0.5 (sharded). Out of scope for v1 (later epic): MRXS, iSyntax, CZI, VSI, DICOM WSI. Doc 08 has the per-format findings.

Conversion policy: the original is never altered. A conversion to OME-Zarr is produced only when a trigger fires, and the viewer then reads the converted copy while the original remains the record. Triggers are an unreadable format, a reader correctness failure that cannot be worked around, or a performance budget failure from VIEW-040. Each trigger has an ADR.

- [x] INGEST-000 · Research check for upload and server readers
  Done when STACK-026 and STACK-039 are confirmed or revised in an ADR.
  Done in [ADR 0179](adr/0179-upload-and-server-readers-rechecked.md): STACK-039 stands, and STACK-026 stands with tifffile reading OME-TIFF and the worker's own OME-Zarr reader.
  Size: S.

- [x] INGEST-001 · Upload API with presigned multipart
  Create upload, get part URLs, list parts, complete, abort. Uploads land in a tenant-scoped quarantine prefix. Per [ADR 0116](adr/0116-resumable-uploads-with-s3-multipart-and-uppy.md) the routes follow Uppy's Companion S3 contract, the browser only sends part `PUT` requests to R2, and the API does create, ListParts with pagination, complete and abort itself, because R2 cannot presign POSTs. The API chooses the key `t/{tenant}/quarantine/{upload}/{name}` and the part size (16 MiB, grown to stay within 10,000 parts), stores both with an upload record, signs one part URL at a time for 15 minutes, and refuses a completion unless the parts run from 1 without gaps and every part but the last has the stored size, since MinIO accepts uneven parts that R2 refuses. A lookup by name, size and last-modified time returns the caller's open upload so a reloaded page can resume. A job aborts uploads with no new part for 24 hours, and an R2 lifecycle rule aborts incomplete uploads under the quarantine prefix after 1 day.
  Done when API tests cover the lifecycle, size limits, the equal part size check, ListParts beyond one page, the open upload lookup, the stale upload job, and that tenant B can neither sign, list, complete nor abort tenant A's upload, and INGEST-028 has confirmed the R2 behaviour the routes rely on.
  Depends on STACK-039. Refs `packages/upload-spike`.
  Built in `parfocal_api.uploads` with the S3 client of [ADR 0121](adr/0121-s3-client-signed-by-hand-on-httpx2.md) (S3 client signed by hand on httpx2) and tested against MinIO ([knowledge/uploads.md](knowledge/uploads.md)). The lifecycle rule sits on the prefix `t/`, because a prefix cannot skip the tenant in `t/{tenant}/quarantine/`. The tick waits for INGEST-028 (upload protocol check on the R2 dev bucket).
  Size: L.

- [x] INGEST-002 · Upload UI with resume
  Drag and drop or file picker on a case, per-file progress, pause, resume after reload, retry on failure, multiple files. The window and its states are INGEST-021.
  Done when an E2E test interrupts a throttled 1 GB upload, reloads the page, and the upload resumes to completion.
  Uses `@uppy/core` and `@uppy/aws-s3` in Companion mode against the INGEST-001 routes, and the throttle is the latency proxy's uplink limit ([ADR 0116](adr/0116-resumable-uploads-with-s3-multipart-and-uppy.md)). The spike in `packages/upload-spike` already does this headless.
  Size: M.

- [x] INGEST-003 · Ingest workflow skeleton
  Durable workflow per uploaded file: quarantine, scan, identify, validate, index, derive, publish. Each step idempotent, with status visible to the UI.
  Done when a workflow test kills the worker mid-step and the run completes after restart without duplicate outputs.
  Depends on STACK-022. Built on [ADR 0044](adr/0044-background-jobs-and-workflows.md) in `parfocal_common.jobs` ([knowledge/jobs.md](knowledge/jobs.md)). The steps are placeholders until INGEST-004 to INGEST-017.

- [x] INGEST-004 · Format identification
  Magic bytes and TIFF tag inspection to identify vendor and variant, including multi-file formats rejected with a clear message.
  Done when a table test identifies every fixture in the OpenSlide corpus and rejects unsupported formats with a named reason.
  Refs [`poc/scripts/probe-format.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/probe-format.mjs), doc 08.

- [x] INGEST-005 · Malware and integrity scan
  Done when an EICAR test file is rejected and a truncated TIFF fails validation with a user-readable error.
  The owner chose structure checks without an antivirus scanner ([ADR 0081](adr/0081-uploads-are-checked-by-structure.md)).

- [x] INGEST-006 · Pyramid and level validation
  Read every level's size, tile size, compression and photometric interpretation. Recover true downsample factors with the tile-padding rule. Pick the right pyramid in multi-pyramid files (Leica SCN). Record microns per pixel and objective power, with a fallback and a warning when missing.
  Done when fixture tests assert the level table for every supported format, including the SCN case that has a 1616×4668 decoy and the 36832×38432 real slide.
  Refs docs 03, 06 (confident wrong answers).

- [x] INGEST-007 · Sidecar tile index
  For TIFF-family files, write a compact sidecar with every IFD's tile offsets and byte counts, so the browser never walks the IFD chain over the network. NDPI gets its restart-marker tile index. BIF gets its stitching layout.
  Done when browser open time on a cross-region BigTIFF drops below 1 s (POC: 4.2 s walk) in a latency-proxy test at 100 ms RTT.
  Refs docs 03, 09, [`poc/src/slide/ndpi-directory.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/ndpi-directory.ts), [`poc/src/slide/ventana.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/ventana.ts).
  Size: M.

- [x] INGEST-008 · Sparse tile and absent chunk map
  Resolve absent tiles once at ingest (TileByteCounts 0, missing Zarr chunks) so the viewer never paints fill colour or solid green.
  Done when fixture tests on the Philips and sparse Zarr samples show the absence map, and the viewer golden test shows background, not green or black.
  Refs doc 06.
  Size: M.

- [x] INGEST-009 · Seams and correctness check
  Render a sample of tiles at two levels through the server reader and compare with the browser reader output. Flag seams, colour space errors (YCbCr shown as RGB) and offset errors.
  Done when the check catches each of the POC's known failures re-introduced as test cases.
  Refs [`poc/scripts/probe-seams.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/probe-seams.mjs), doc 06.
  Size: M.

- [x] INGEST-010 · Thumbnail and overview image
  Done when every fixture produces a thumbnail with correct colours, checked against a golden image.

- [x] INGEST-011 · Label and macro image extraction
  Stored separately under restricted access (SEC-009).
  Done when fixture tests extract them for SVS, NDPI and SCN where present.

- [x] INGEST-012 · Tissue mask
  Otsu or a small model at low resolution, stored as a raster for coverage tracking, job planning and the systematic scan path.
  Done when tests on CAMELYON16 slides cover more than 98% of annotated tumour and exclude glass, with a golden mask image.
  Refs [`poc/server/app/nuclei/wsi.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/app/nuclei/wsi.py) (tissue mask at 64 px cells).

- [x] INGEST-013 · Derived overview levels for ladder gaps
  Where a vendor pyramid skips levels and Viv's power-of-two ladder would read huge tiles, write small derived levels as a sidecar.
  Done when coarse-zoom tile reads on the affected fixtures drop from the POC's 19 to 85× cost to within 2× of a full ladder.
  Refs doc 03.
  Size: M.

- [x] INGEST-014 · JPEG 2000 performance decision
  Measure decode cost of J2K SVS in the browser (OpenJPEG WASM) against the VIEW-040 budgets. If it fails, the conversion trigger fires for J2K. Otherwise it stays native. HTJ2K is considered for the conversion target.
  Done when an ADR records the numbers and the decision.
  Refs [`poc/src/slide/codecs/openjpeg.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/codecs/openjpeg.ts), doc 03.
  Size: M.

- [x] INGEST-015 · Conversion fallback worker
  Convert to OME-Zarr v0.5 with all RGB channels in one chunk and JPEG chunks at q90 for brightfield, or lossless zstd for 16-bit and fluorescence. Write NGFF metadata. Only invoked by a trigger.
  Done when converting each trigger fixture produces a store that passes INGEST-006 and INGEST-009 and opens in Viv.
  Refs doc 32, [`poc/scripts/tiff-to-zarr.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/tiff-to-zarr.mjs), [`poc/server/tools/ome_tiff_to_zarr16.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/tools/ome_tiff_to_zarr16.py).
  Size: L.

- [x] INGEST-016 · 16-bit big-endian BigTIFF handling
  The browser reader misreads 64-bit offsets on big-endian BigTIFF. Detect at ingest and fix it with the sidecar index or the conversion trigger.
  Done when the MxIF fixture opens correctly.
  Refs doc 32.
  Size: S.

- [x] INGEST-017 · Publish step and slide status
  On success the slide becomes viewable in its project and case, paired result files are imported as result sets (RSET-001), and no model runs unless the user started one (JOBS-001).
  Done when an E2E test sees the slide go from uploading to processing to ready with live status.
  Built as [ADR 0122](adr/0122-ingest-publishes-the-slide-row-only-when-it-is-ready.md) (the slide row appears only when it is ready) says, with the polled `getUploadStatus` route as the live status until STACK-024 (realtime transport). Paired result files wait for RSET-004 (pairing results with slides), because the upload metadata cannot mark a result file yet.

- [x] INGEST-018 · Ingest failure UX
  Readable errors per failure class, retry for transient failures, support contact for permanent ones. A refused file sends the uploader an in-app notification of a new kind, upload refused, with its own line, as the owner chose on 2026-11-02.
  Done when component tests cover each failure class.
  Size: M.

- [x] INGEST-019 · Slide metadata editing
  Stain, block, level, slide label text (permission-gated), ordering within the case.
  Done when API and component tests cover editing and reordering.
  Size: M.

- [x] INGEST-020 · Bulk import tool for pilot onboarding
  A CLI that uploads a folder of slides with a CSV manifest mapping files to cases.
  Done when a test imports 20 fixture slides into 5 cases.
  Depends on CASES-006.
  Size: M.

- [x] INGEST-021 · Upload wizard with slides and results
  Opens from Upload in the top bar, the project page, Home's Start something and a drop anywhere on a project, with a drop overlay. Three steps, Files, Check and Upload, in one full-width wizard whose steps can be clicked once reached ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)). Files has one drop area for slides, result files or a whole folder, and when empty it explains the folder shape that works (a folder is a case, a result sits next to its slide with the same name or in a folder named like the slide). Dropped files are listed grouped by case and slide, with each result file under the slide it was paired with (RSET-004) and how it was paired, an "Add a result file" row per slide and a plain line for slides without results. Results that pair with no slide wait in "Not matched yet" with a slide picker and an Undo after placing. One line says how files were grouped and opens the pairing rule and the case choice (CASES-024). From a link or storage uses the same grouped list. Check shows one zone per problem with its fix (INGEST-022, RSET-005), including a result still not placed, and only Start upload is a filled button. Upload shows one bar for everything and one per file (INGEST-024). Closing keeps the upload going in the jobs tray (JOBS-003). A side summary shows where the files go, the privacy mode and the counts so far.
  Done when component tests cover each step and state, the folder shape help and placing an unmatched result, and E2E drops a folder of slides and results on a project, places an unmatched result on its slide, starts the upload, closes the window and finds the upload in the jobs tray.
  Depends on INGEST-002, INGEST-011, RSET-004, CASES-024. Refs mock: upload, doc 38, doc 39, doc 42, [ADR 0053](adr/0053-ai-results-review-direction.md).
  Size: L.

- [x] INGEST-022 · Per-file problems in the Check step
  One zone per problem, each with its fix: a slide that cannot be read, an MRXS without its data folder (add the folder), a duplicate already in the project (skip or keep both), and a result file with parse errors, a scale mismatch or new classes (RSET-005). Files with a problem wait and the rest upload. The step counts the open problems down to "Nothing needs you".
  Done when component tests resolve each problem class, and an E2E uploads a mixed set and ends with the fixed files uploaded and the others waiting.
  Depends on INGEST-021, INGEST-018, RSET-005. Refs mock: upload/check, doc 40 R3.
  Size: M.

- [ ] INGEST-023 · Idea: What the AI runs, per case
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Running a model is its own window (JOBS-002).
  An upload step that starts each case from the lab's plan for its specimen type (SET-011), for example tumor map then cells in the tumor areas first for a sentinel node, cells on all tissue for a breast biopsy. The doctor can change it for this case only: find tumor areas, find and type cells (where: tumor areas first, all tissue, or only where outlined, at quality Best, Good or Fast), unsure zones (always with the cells) and a second opinion on unsure cells. Options respect each other ("tumor areas first" needs the tumor map) and validation (AIP-005): a model not validated for the specimen is off and locked with the reason, and a stain with no model says so. A side column shows what runs on each slide, the time per slide from measured throughput (AIP-011) or "not measured yet", and the queue with a run-first switch for STAT cases that the lab can audit.
  Done when component tests cover a node case, a biopsy case, an IHC slide, each dependency and the estimate with and without measurements, and E2E starts the plan and sees the jobs created as planned.
  Depends on INGEST-021, AIP-005, AIP-010, SET-011. Refs mock 4 "Choosing what the AI runs", [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: L.

- [x] INGEST-024 · Upload progress with steps per slide
  One bar for the whole upload with the time left and one per file. Each file row opens its processing steps: uploaded, tiles built, tissue found, results read, placed on the slide and IDs given, or "no results" for a slide that came without them, with a check per finished step and a bar on the running one. "Open now with what is ready" appears once tissue is found. The last step lists slides without results with Run a model (JOBS-002) or leave them.
  Done when component tests cover running, waiting and finished slides, and E2E opens a slide while its results are still being placed.
  Depends on INGEST-021, RSET-001, OBJ-001. Refs mock: upload/progress, mock: upload/done, doc 39.
  Size: M.

- [x] INGEST-025 · Import slides from a link
  Besides files from the computer, the user can give a link to slides on another server. In v1 that is an HTTPS link or an object-storage link (S3 or Azure, usually presigned). The server, not the browser, reads what the link holds and lists the slides with their size and the project and case each matches (file name or embedded slide ID). It leaves out slides the project already has and downloads the chosen ones into the same quarantine as browser uploads (INGEST-001), so the normal workflow and status follow, and result files next to the slides are imported as result sets (RSET-001). Fetching is protected against server-side request forgery: allowed schemes only, no private or link-local addresses after DNS resolution or redirects, size and time limits, and no platform credentials sent to the link.
  Done when API tests refuse private addresses, redirects to them and oversize files, E2E imports a fixture slide from a test HTTP server into a project, a duplicate is left out by checksum, and the imported slide goes through INGEST-003 to published.
  Depends on INGEST-001, INGEST-003, INGEST-021. Refs mock 4 "From a link", kit W36, kit Flow 7, [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: L.

- [x] INGEST-026 · Saved import sources
  Researchers with admin rights save a source once (name, type, address, credentials kept in the secret store), and users pick it when importing. Credentials never reach the browser. In v1 the types are HTTPS and object storage. DICOMweb, SFTP and scanner shares wait for their later epics.
  Done when permission tests restrict editing to researchers with admin rights, a test confirms credentials never appear in API responses or logs, and E2E imports from a saved source.
  Depends on INGEST-025, SEC-013. Refs [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

- [x] INGEST-027 · Tissue box that ignores specks
  The tissue mask gets a bounding box computed from its largest connected regions, so a few stray cells near the slide edge do not stretch it to the whole scan. The box is stored with the mask in level-0 pixels.
  Done when tests on CMU-1.svs and CAMELYON16 slides give a box tighter than the all-cells box and still containing more than 98% of annotated tumour.
  Depends on INGEST-012. Refs [ADR 0110](adr/0110-native-jpeg-decode-and-tissue-fit.md).
  Size: S.

- [x] INGEST-028 · Upload protocol check on the R2 dev bucket
  The upload spike ran against MinIO, which differs from R2 in ways that matter. Repeat its protocol checks against the `parfocal-dev` bucket with a per-run prefix that is deleted afterwards: a presigned part `PUT` from the dev app origin with the CORS policy of [ADR 0116](adr/0116-resumable-uploads-with-s3-multipart-and-uppy.md) and the ETag readable, R2 refusing uneven parts with error 10048, a presigned POST being refused, an expired part URL answering 403 without CORS headers, ListParts over more than one page, the `AbortIncompleteMultipartUpload` lifecycle rule being accepted, whether parts accept `x-amz-checksum-sha256`, and the `UploadPartCopy` with `x-amz-copy-source-range` that the ingest job of INGEST-017 (publish step and slide status) uses to move a file out of quarantine. The bucket CORS and lifecycle settings go through `infra/tofu`, and their `tofu apply` needs the owner's yes.
  Done when `packages/upload-spike` runs against `parfocal-dev` at 1 GiB with every check passing or ADR 0116 revised, and a result file records the numbers and the R2 operation count.
  Depends on STACK-039. Refs [ADR 0115](adr/0115-production-access-and-spend-caps.md).
  Size: L.

---

- [x] INGEST-029 · Shared test slides bucket
  The owner's public test slides, such as the OpenSlide and Camelyon sets, are uploaded once under a `fixtures/` prefix of `parfocal-dev`, and CI and production read them there with a read-only R2 key limited to that bucket, so nothing copies them around. The owner chose `parfocal-dev` over a bucket of its own on 2026-11-02, knowing that a mistake with a dev write key could delete them, so no test or cleanup ever deletes under `fixtures/` and the manifest's SHA-256 shows a damaged copy. No slide with patient data goes there. The read-only key goes through `infra/tofu` as an additive write under the standing yes of ADR 0151 (standing approval within $30 a month), so it needs no question when the plan only adds it.
  Done when `parfocal-dev/fixtures/` holds the manifest's fixtures with matching SHA-256, `pnpm fixtures` can read from it, the read-only key is refused a write, and the R2 storage cost is logged.
  Depends on INGEST-028. Refs [ADR 0115](adr/0115-production-access-and-spend-caps.md), [ADR 0151](adr/0151-standing-approval-for-production-within-30-dollars.md), [knowledge/test-fixtures.md](knowledge/test-fixtures.md).
  Size: L.

- [x] INGEST-030 · Name the OME-TIFF reader after tifffile
  The ingest worker reads OME-TIFF with tifffile, but `Reader.TIFFSLIDE` in `parfocal_ingest.pyramid` stores the string `tiffslide` in each slide's `reader` column. Rename the value to `tifffile` and add a migration that updates existing slide rows, so the stored reader names the library that read the file.
  Done when worker tests read `tifffile` for the OME-TIFF fixture and a migration test shows an old `tiffslide` row read back as `tifffile`.
  Depends on INGEST-000. Refs [ADR 0179](adr/0179-upload-and-server-readers-rechecked.md).
  Size: S.

- [x] INGEST-031 · Skipped status for a duplicate in a link import
  Decision 71a (a duplicate left out of a link import). A slide whose checksum the project already has shows as "Skipped, already in this project" with its own neutral status in the upload status and the wizard, not as failed with the reason duplicate. The API returns a `skipped` state with the reason, and the counts of failed uploads leave it out.
  Done when API tests return the skipped state for a duplicate, a component test shows the neutral status and wording, and the failed count leaves skipped slides out.
  Depends on INGEST-025.
  Size: S.

- [x] INGEST-032 · Every slide on the deployed app has a thumbnail
  Slide previews fail on app.parfocal.eu because `getSlideThumbnail` reads `thumbnail.jpg` only under the slide's own folder, while seeded slides keep their derived files in the shared sample folder next to the original. The thumbnail endpoint finds the folder the way tile access does, new uploads and the seed always store a thumbnail, and a one-off backfill writes the missing thumbnails for existing slides.
  Done when an API test returns the thumbnail of a slide whose original lives in a sample folder, a test shows the seed leaves no slide without a readable thumbnail, and every slide on the deployed app returns 200 from its thumbnail URL.
  Depends on INGEST-010.
  Size: M.

- [ ] INGEST-033 · Uploaded MIRAX and DICOM zips open in the viewer
  Found while writing thesis section 3.7 (implementation). ADR 0408 (MIRAX and DICOM slides are served as a lossless pyramid TIFF made at ingest) converts only the seeded gallery zips, and its consequences say an uploaded zip is still published as the archive and does not open, while FR1 (slides open from the uploaded file) counts DICOM. The ingest workflow runs the same converter on an uploaded MIRAX or DICOM zip, publishes `original.tiff` with its derived files as the slide's original, keeps the format `mirax` or `dicom` with the variant `pyramid-tiff`, and refuses a zip the converter cannot read with a clear reason.
  Done when an ingest test uploads both gallery zips through the upload workflow and gets a slide whose original is a pyramid TIFF, a browser test opens and draws an uploaded MIRAX zip, and the deployed app opens a freshly uploaded DICOM zip.
  Depends on VIEW-081.
  Size: M.

- [x] INGEST-034 · The Check step fixes act on the real upload
  Found while writing the thesis user guide on 2026-11-25: on the real API the upload's Check step lists the problems, but its fix buttons from INGEST-022 (per-file problems in the Check step), such as adding a MRXS data folder, skipping or keeping a duplicate and mapping new classes, are wired only to the imitated API. First confirm this on the local stack, then connect each fix to the real upload, so a fixed file uploads and an unfixed one waits.
  Done when a real-stack end-to-end test uploads a mixed set, resolves a duplicate and a result file with new classes through the Check step, and ends with the fixed files stored and the others waiting.
  Depends on INGEST-022.
  Size: M.

## 06 TILES · Tile delivery

- [x] TILES-000 · Research check for tile delivery
  Done when STACK-025 is confirmed with measured CDN numbers.
  Size: S.

- [x] TILES-001 · Signed access to slide bytes
  Short-lived capability tokens minted by the API, scoped to tenant and slide, verified by the edge Worker without a database call ([ADR 0003](adr/0003-pilot-platform-architecture.md)), and refreshed before expiry without interrupting the viewer.
  Done when tests show expired or cross-tenant signatures are refused and a two-hour viewing session never fails a tile.
  The original file holds the label and macro pages on SVS, NDPI, SCN, BIF and similar formats, so a token must not let a reader who may not see labels fetch those bytes ([ADR 0124](adr/0124-labels-and-macros-only-for-whole-project-readers-in-clinical-projects.md), labels and macros only for whole-project readers in clinical projects, ). Ingest records the byte ranges of the label and macro pages and the edge refuses any range that overlaps them, so the stored original keeps the bytes and SHA-256 of the upload, as the owner chose on 2026-11-02.

- [x] TILES-009 · A rewritten original never comes from a stale cache
  TILES-002 caches tile ranges at the edge keyed on the original's signed size, so an original rewritten at the same size is served stale for up to a day. Add an optional ETag field to the tile token, have `head_object` return it, and make the Worker add it to the cache key and refuse to cache on a mismatch.
  Done when a test shows a same-size rewrite misses the cache, and a check against real R2 confirms the S3 ETag of a multipart upload equals the Worker's `etag`.
  Depends on TILES-002.
  Size: S.

- [x] TILES-010 · A slide opens in under 3 s: the directory offsets come with levels.json
  OPS-033 (home under 500 ms and a slide opens in under 3 s) measured test_065 on the deployed app: tile-access 0.8 to 1.1 s, levels.json 0.29 s, then 9 TIFF directory blocks read one after another, 2.6 s warm and 4.8 s cold. Ingest records every directory offset and size in levels.json so the viewer reads all directories at once, tile-access starts before the viewer code loads and runs fewer queries, and a backfill writes the offsets for the slides already stored.
  Done when engine tests show an indexed open reads the directories in parallel with no chain walk, Viv golden and engine tests still pass, the backfill is tested, and a result file holds the before and after numbers.
  Depends on OPS-033.
  Size: M.

- [x] TILES-011 · A slide opens in under 3 s from navigation
  On v0.12.2 the owner opened test_065 from a fresh navigation: tile-access done at 3.87 s, levels.json at 4.09 s and the 10 original.tif ranges at 6.15 s, so the app boot and the calls before tile-access are now the larger part. The route loader asks for tile access before the viewer code and the session check finish, the viewer waits on as few API calls as it can, and the original's ranges are checked to run in parallel. The per-set Hide and Show buttons at the bottom left of the stage are clipped and get room.
  Done when a Playwright check shows tile-access starts before the viewer chunk arrives and the set buttons sit fully inside the stage, Viv golden tests still pass, and a result file holds the before and after numbers.
  Depends on TILES-010.
  Size: M.

- [x] TILES-012 · The slide's ranges arrive in two rounds after levels.json
  TILES-011 (a slide opens in under 3 s from navigation) found that a located open reads levels.json, then the TIFF header, then all directories at once, then a re-read of the last directory, then the tile byte count arrays, then the first tile, five rounds after levels.json at about 400 ms each deployed. Carry the header facts in levels.json, drop the re-read, and ask for the byte counts with the directories.
  Done when the latency proxy test shows a located open in at most three rounds after levels.json, a Philips fixture included, and Viv golden and engine tests still pass.
  Depends on TILES-011.
  Size: M.

- [ ] TILES-002 · CDN in front of slide storage
  HTTP/2 or HTTP/3, Range requests through the Worker gateway, and a Cache API layer keyed per object and byte range without the token if STACK-025 shows it is needed.
  Done when the latency test shows warm tile fetch p95 under 60 ms in the same region.
  Size: L.

- [x] TILES-003 · Same-origin data path
  Serve slide bytes under the app origin through the CDN so CORS round trips and preflights disappear.
  Done when a test confirms no preflight and the open-time numbers match INGEST-007.
  Refs doc 09 (4.3 s to 90 ms).
  Size: M.

- [x] TILES-004 · Correct status codes on data paths
  No SPA fallback under data and model paths. Missing objects return a real 404.
  Done when a test requests a missing `zarr.json` and a missing model and receives 404, not HTML.
  Refs docs 06, 15.

- [x] TILES-005 · Range coalescing for sharded Zarr
  When OME-Zarr v0.5 sharded stores are read, coalesce adjacent inner-chunk ranges.
  Done when the request count for a viewport drops as in doc 32 (194 to 39) in the latency-proxy test.
  Size: S.

- [x] TILES-006 · Latency proxy test harness
  A configurable RTT and bandwidth proxy used by perf tests.
  Done when perf suites can run at 0, 50, 100 and 200 ms RTT.
  Refs [`poc/scripts/latency-proxy.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/latency-proxy.mjs).
  Size: S.

- [x] TILES-007 · Access logging for tiles without PHI
  Done when a test confirms tile access logs carry slide id and tenant id only, and aggregate slide-open events go to the audit log once per open, not per tile.


- [x] TILES-008 · Refuse a malformed capability token with 401
  `verifyCapability` in `apps/edge/src/capability.ts` throws on a token such as `a.b` whose parts are not valid base64, so the edge answers 500 instead of 401. Found by SKEL-006 (open the slide in Viv) on 2026-11-02.
  Done when edge tests send tokens with bad base64, a missing part and a wrong signature, and each gets 401 with reason `malformed` or `bad-signature`, never 500.
  Size: S.
---

## 07 VIEW · Viewer core (Viv primary, alternates behind one interface)

The viewer lives in `packages/viewer-engine`, a framework-free package that owns renderers, camera, tile loading, decode workers and overlays. React talks to it through a small typed API (STACK-006).

- [x] VIEW-000 · Research check for the viewer stack
  Done when STACK-006, STACK-015, STACK-016 are confirmed and the ADR records the Viv and deck.gl versions in use.

### Engine foundation

- [x] VIEW-001 · Engine package API
  Mount and unmount on a container, open slide, set camera, subscribe to camera, events for pointer on slide coordinates, overlay layer registration, dispose.
  Done when unit tests cover the API contract and a mount, unmount and remount cycle leaves no listeners (memory test from VIEW-030).

- [x] VIEW-002 · Viv route on WebGL2 for RGB brightfield
  `MultiscaleImageLayer` or equivalent driven by our PixelSource, with a controlled view state and our own camera controller.
  Done when golden-image tests of fitted, 10× and 40× views on CMU-1.svs match in CI with software rendering.
  Refs [`poc/src/viv/baseline.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/viv/baseline.ts).

- [x] VIEW-003 · PixelSource interface and registry
  One interface for every format. It provides `getTile`, `getRaster`, levels, tile size, microns per pixel, photometric mode, dtype and channel info. Selection by the ingest format id, reading the sidecar index.
  Done when unit tests run the interface conformance suite against every implementation.

- [x] VIEW-004 · Decode worker pool
  Six workers by default (tunable), transferable buffers, priority by distance to viewport centre, cancellation of queued work only, never of completed downloads.
  Done when tests prove late completed chunks are still used. A pan test reproduces the POC fix, with no fetch storm (POC regression: 10,324 fetches and 7.7 GB against a correct 19 and 14 MB).
  Refs doc 06, [`poc/src/viv/plane-pool.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/viv/plane-pool.ts).

- [x] VIEW-005 · Native JPEG decode with per-file validation
  Use `createImageBitmap` for JPEG tiles. At open, decode one tile both natively and through the JS decoder and compare. Fall back per file when they differ (Aperio JPEGTables splicing case).
  Done when the SVS fixture that decodes wrong natively (mean absolute error 47.7) is detected and falls back, with a golden-image test.
  Refs doc 06, [`poc/src/viv/native-jpeg.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/viv/native-jpeg.ts).

- [x] VIEW-006 · Shared decode cache across channels
  Viv requests R, G and B planes separately. One decode serves all three.
  Done when a test counts one decode per tile, not three.
  Refs doc 06, [ADR 0110](adr/0110-native-jpeg-decode-and-tissue-fit.md).

- [x] VIEW-007 · Interpolation rule
  Nearest at the finest level, linear at coarser levels, half-texel inset to avoid bleeding across tiles.
  Done when golden tests at 40× and above (digital zoom) show crisp pixels and no seams at tile borders.
  Refs doc 06, [ADR 0112](adr/0112-finest-level-sampling-and-webgl-context-recovery.md).
  The owner kept nearest when magnifying and linear when shrinking on 2026-10-31 and asked to compare it with how the POC samples the finest level before ticking.
  Size: S.

### Format readers (each is a PixelSource)

- [x] VIEW-010 · Generic tiled TIFF and SVS JPEG
  Done when CMU-1.svs and generic TIFF fixtures pass the conformance suite and golden images.
  Refs [`poc/src/slide/tiffsource.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/tiffsource.ts), [`poc/src/viv/tiff-source.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/viv/tiff-source.ts).
  Size: M.

- [x] VIEW-011 · SVS JPEG 2000 through OpenJPEG WASM
  Lazy-loaded codec, damaged tile detection with a grey placeholder, no main-thread fallback.
  Done when J2K fixtures pass, a corrupted tile renders grey, and the codec is not downloaded for non-J2K slides.
  Refs [`poc/src/slide/codecs/openjpeg.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/codecs/openjpeg.ts), doc 24, [ADR 0111](adr/0111-jpeg-2000-in-the-decode-workers-and-ome-channel-pages.md).
  The owner kept the grey placeholder on 2026-10-31 and suggested a grey checkerboard instead of flat grey. TODO: decide at the screens stage, because VIEW-041 (how a slide loads) already uses a quiet checker for places where no level has loaded, so the two must not look alike.
  Size: M.

- [x] VIEW-012 · OME-TIFF 8-bit and 16-bit
  Done when the 8-bit and 16-bit multichannel fixtures pass, with 16-bit going through Viv's channel contrast path. Mounting the channel levels in the route belongs to VIEW-018 (multichannel fluorescence display).
  Refs [ADR 0111](adr/0111-jpeg-2000-in-the-decode-workers-and-ome-channel-pages.md).
  Size: M.

- [x] VIEW-013 · NDPI including above 4 GB
  Tiles cut from the restart-marker index, 64-bit offsets rebuilt, YCbCr handled.
  Done when CMU-1.ndpi and a file above 4 GB pass and colours match the golden image.
  Refs [`poc/src/slide/ndpi*.ts`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/slide).
  Size: L.

- [x] VIEW-014 · Ventana BIF with frame stitching
  Done when the BIF fixture shows no duplicated tissue and matches the golden image.
  Refs [`poc/src/slide/ventana.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/ventana.ts), doc 06.
  Size: M.

- [x] VIEW-069 · Ventana BIF with several scan areas, research first
  Since [ADR 0307](adr/0307-a-bif-is-refused-only-when-its-frame-overlap-is-unknown.md) (a BIF is refused only when its frame overlap is unknown), a BIF with several scan areas is refused because the reader cannot place them, while OpenSlide opens such files. First research how common such files are from Roche DP 200, DP 600 and iScan output, OpenSlide's Ventana test data and public datasets, and what OpenSlide does with them. Then decide: place each area by its own joints and origin in ingest and the browser reader through the one `frame_placement` rule, or keep the refusal with a clear message. The owner asked for research before any build (2026-11-14).
  Done when a result file records the sources, how often the files occur and a recommendation, and either the placement is built (a synthetic two-area BIF matches an OpenSlide reference window, with the refusal kept for areas of unknown overlap) or the refusal stays and its message says why.
  Depends on VIEW-014.
  Size: M.

- [x] VIEW-015 · Leica SCN multi-pyramid
  Done when the main pyramid opens, not the decoy.
  Size: S.

- [x] VIEW-016 · Philips TIFF, Huron and ARGOS
  Done when each fixture passes conformance and golden tests, and the Huron uncompressed file does not block the main thread during zoom (POC: 100 to 200 ms per gesture).
  Refs doc 24.
  Size: M.

- [x] VIEW-017 · OME-Zarr v0.4 and v0.5 sharded with JPEG and lossless codecs
  zarrita store, the `imagecodecs_jpeg` codec registered in workers, NGFF 0.5 `ome` nesting, absent chunks from INGEST-008.
  Done when the converted fixtures from INGEST-015 and public IDR samples pass.
  Refs [`poc/src/slide/omezarr.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/omezarr.ts), [`poc/src/slide/codecs/jpeg-chunk.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/slide/codecs/jpeg-chunk.ts).
  Size: L.

- [x] VIEW-018 · Multichannel fluorescence display
  Channel visibility, colour, contrast limits per channel, up to Viv's channel limit, contrast change in one frame.
  Done when the 16-bit fixture shows contrast changes within one frame (POC: 16 ms) in a perf test. This includes mounting `createVivChannelLevels` in `createVivRoute` and channel-aware region reads in the decode workers.
  Refs doc 32, [ADR 0111](adr/0111-jpeg-2000-in-the-decode-workers-and-ome-channel-pages.md).
  Size: M.

### Camera and interaction

- [x] VIEW-020 · Camera controller
  Pan, zoom to cursor, inertia, zoom limits defined in one place, objective-based zoom presets, fly-to with duration by distance (400 to 700 ms), cancellation by any new input.
  Done when unit tests cover the camera physics and limits, and a test flies between two areas and checks the endpoint.
  Refs [`poc/src/camera/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/camera), kit motion spec.

- [ ] VIEW-021 · Wheel, trackpad and pinch handling
  Wheel zooms by default. Pinch is told apart from ctrl+wheel by delta shape. Each event is capped at half an octave. Middle-drag and Space+drag pan in any tool. Settings choose wheel mode, and the default `auto` mode tells a trackpad from a mouse wheel. Shift+wheel pans sideways in pan mode. Double-click zooms in 2× about the cursor and Alt+double-click zooms out 2×, unless the click lands on a shape the active tool edits.
  Done when unit tests replay recorded event traces from a mouse, a Mac trackpad and a Windows precision touchpad.
  Refs doc 16, doc 34 §1.
  Size: M.

- [x] VIEW-056 · Guided trace recorder for wheel, trackpad and pinch
  The owner records the device traces VIEW-021 needs, but only when a mouse is at hand (decision 30 of 2026-11-02). A dev page at `/spikes/input-traces` walks through each gesture one at a time: it names the device and the gesture, such as "Mac trackpad, pinch in slowly", counts down 3 seconds, records the raw wheel, pointer and gesture events for 5 seconds with a visible timer, and moves to the next step. At the end it downloads one JSON file per device that VIEW-021's tests can replay, and the owner commits it or hands it to an agent.
  Done when a Playwright test drives the page with synthetic wheel events through every step and the downloaded JSON replays in a unit test, and the page lists the steps for a mouse, a Mac trackpad and an optional Windows touchpad.
  Size: M.

- [x] VIEW-057 · Place BIF frames by their stitch positions in the browser reader
  INGEST-009 (seams and correctness check) found on 2026-11-03 that the browser reader ignores the BIF stitching layout the sidecar tile index carries (ADR 0153), so OS-1.bif differs from OpenSlide by 52 to 65 grey levels with a seam ratio of about 3.
  Done when `reader-check.ts` passes on OS-1.bif within 2 grey levels of the reference tiles with a seam ratio under 2, and the existing BIF golden is updated.
  Size: M.

- [x] VIEW-058 · Sharper tiles fade in and failed tiles retry
  VIEW-041 shows the coarse level under missing tiles and a loading hint, but sharper tiles pop in at once and a failed tile has no Retry. Fade sharper tiles in over the coarse level without showing white or black, and keep a failed tile as the grey placeholder with a Retry that refetches only that tile, as ADR 0095 (upload by slide and decision notes) describes.
  Done when a golden test catches a frame mid-fade with no white or black pixels, and a browser test fails one tile, sees the placeholder with Retry and sees it load after Retry.
  Depends on VIEW-041.
  Size: S.

- [x] VIEW-059 · No black edge row on virtual levels
  A virtual level whose backing level is stored one pixel short gets a black last row or column, because the read window is clamped to the backing level and the output size is not, so the last row averages zero samples ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 1). `CMU-1.svs` has it at 4x, 8x and 16x. A second form leaves an empty window that throws for a one-pixel tile column. Repeat the edge sample in both downsample functions and keep the window inside the backing level, for RGB and for channels.
  Done when a unit test shows no zero in the last row of a short backing level for both routes, a tile column with an empty window reads, and the golden images still pass.
  Size: S.

- [x] VIEW-060 · A decode worker that fails to start is an error, not a hang
  A worker script that fails to load fires `error` and never posts, and the reader listens only for `message`, so its slot, its tiles and the stage hang on "Loading the slide" with no error ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 2). The patch worker client has the same gap. A worker whose overview levels file fails once at open also keeps fewer levels than the page for the whole session (suspicion 1).
  Done when a unit test shows `ready` and every read sent to a failed worker rejecting, the pool idle afterwards, the same for the patch worker client, and a failed overview levels open failing the worker's open.
  Size: S.

- [x] VIEW-061 · A slide the route cannot draw leaves no decode workers behind
  `showSlide` spawns the decode workers and then builds the levels, which throw for a slide the RGB route cannot draw, so each attempt and each "Try again" leaks six workers ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 3).
  Done when a test with a counting worker factory shows every spawned worker terminated after `showSlide` throws.
  Size: S.

- [x] VIEW-062 · Single-channel grey slides draw through the channel route
  A one-sample BlackIsZero TIFF or a one-channel OME-Zarr is labelled "grey" and sent to the RGB route, which refuses it, though the channel route would draw it ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 3).
  Done when a grey fixture opens and draws in a browser spec with a golden image.
  Depends on VIEW-061.
  Size: S.

- [x] VIEW-063 · Sharded OME-Zarr through the byte cache and the worker relay
  zarrita reads a shard index with a HEAD request unless the store uses suffix requests, and the page byte cache and the worker relay forward only the URL and the Range header, so the HEAD becomes a full download and the next range is invalid ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 4).
  Done when the sharded fixture opens through `cachedFetch` with the expected pixels and no request without a Range header for a shard file.
  Size: S.

- [x] VIEW-064 · Failed tiles on multichannel slides show, retry and report
  The channel levels keep no failed tile map, so a tile that fails once on a fluorescence slide stays blank with no placeholder, no retry and no slow-load hint, and a disposed decode pool is not mapped to Viv's abort sentinel there ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 5).
  Done when a unit test shows a failed channel tile listed in `failures()` and gone after a retry, and a disposed pool answering with the abort sentinel.
  Size: S.

- [x] VIEW-065 · The range cache refuses a short 206 reply
  A 206 reply with fewer bytes than asked for, not at the end of the file, is cached as complete and padded with zeros ([viewer engine review](results/2026-11-09-viewer-engine-review.md), finding 6).
  Done when a unit test shows the read rejecting and nothing cached.
  Size: S.

- [x] VIEW-066 · Settle three viewer engine suspicions
  Not proven by reading ([viewer engine review](results/2026-11-09-viewer-engine-review.md), suspicions 2, 3 and 4): an OME-Zarr level with no declared scale gets a downsample that is not snapped to a power of two, the patch reader ties a shared read to the first caller's abort signal, and the ids `hamamatsu-ndpi`, `ventana-bif`, `mirax` and `dicom` have no registered reader though signed slides map file names to them.
  Done when each has a test that shows the fault or a note in a new result file that says why it cannot happen.
  Size: S.

- [x] VIEW-067 · A range far past the file cannot freeze the byte cache
  The range cache walks every block of a range before it knows the file's size, so a range with a huge end, which a corrupt offset in a slide file or a shard index produces, blocks the page or the decode worker for good. Found while reproducing VIEW-063 (sharded OME-Zarr through the byte cache), where it turned a wrong shard index into a hang.
  Done when a unit test shows a range longer than the cache can hold answered straight from the network, without one block entry made for it.
  Size: S.

- [x] VIEW-068 · An inference worker that stops is an error, not a hang
  `createSamClient` in `packages/viewer-engine/src/sam/worker-client.ts` listened only for `message`, so a worker script that failed to load, a worker that crashed or a reply that could not be read left `ready` and every request pending for ever. Found while fixing VIEW-060 (a decode worker that fails to start), which had the same fault. The client now uses the shared `onWorkerFailure` and rejects `ready`, the waiting requests and every later one.
  Done when unit tests show `ready`, a waiting request and a later request rejected after the worker fires `error` or `messageerror`.
  Size: S.

- [x] VIEW-022 · Keyboard navigation
  Arrows pan, Shift for 3×, plus and minus zoom by 1.35×, 0 fits, Alt+1 to Alt+6 objective presets. A held arrow pans smoothly, easing up to speed and easing out on release, instead of repeating steps at the key repeat rate.
  Done when tests cover each binding through the key registry (CMD-001).
  Size: S.

- [x] VIEW-023 · Touch navigation
  One finger pans, pinch zooms, double tap to 40×, two-finger double tap for the whole slide.
  Done when Playwright touch emulation tests cover each gesture.
  Refs [ADR 0113](adr/0113-interaction-signal-units-and-touch-gestures.md).

- [x] VIEW-024 · Coordinate systems and units
  Level-0 pixels as the canonical space, microns through microns per pixel, screen mapping, and the "digital" label above the scan objective.
  Done when unit tests cover conversions on slides with different microns per pixel.
  Refs [ADR 0113](adr/0113-interaction-signal-units-and-touch-gestures.md).

- [x] VIEW-025 · Coverage tracking
  Record which tissue has been seen at 10× or more, per user and slide, persisted to the server in batches.
  Done when tests on a scripted pan path produce the expected coverage raster and percentage, and coverage survives reload.
  Refs kit W19, mock 5 and 17.
  Size: M.

### Overlays

- [x] VIEW-026 · Overlay layer system
  Typed layers for human annotations, AI proposals, nuclei results, heatmaps, coverage, comment pins and measurements, drawn in a fixed z-order with per-layer visibility and opacity.
  Done when golden tests render each layer type over a slide.
  Refs [ADR 0108](adr/0108-overlay-layers-as-typed-data-over-deck-gl.md).

- [x] VIEW-027 · Outline rendering with casings
  Class colour outline plus a thin near-black casing, proposals as near-black dashes on a white casing, brightness that never affects overlays.
  The owner kept the VIEW-026 (overlay layer system) placeholder styles on 2026-10-31: fill opacity 0.18 for human annotations, 0.12 for AI proposals, 0.3 for nuclei and 0 for measurements, 2 px lines and 1 px for nuclei, blue open pins and grey resolved pins. Before this task is ticked, compare them with the POC's overlay styles and with published conventions for pathology annotation display, and record where each final value comes from.
  Done when golden tests match the kit specimens and a contrast test over sampled H&E pixels shows under 10% of pixels below 3:1.
  Refs doc 35 colour method.
  Size: M.

- [x] VIEW-028 · Overlay level of detail
  A density texture below 2 px nucleus size, dots from 2 to 7 px, outlines above 7 px. Large shapes always outlined. LOD engages only from 500 nucleus-sized shapes.
  Done when a manual measurement on the owner's Mac with 81k real nuclei, recorded as a result file, shows overlay GPU time under 1 ms at overview ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Refs doc 27, [`poc/src/annotations/lod.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/annotations/lod.ts).
  Size: M.

- [x] VIEW-029 · Cull grid for overlays
  Cells of 16 median nucleus diameters, contiguous ranges per row, a window 2 cells wider than the view.
  Done when a manual measurement on the owner's Mac, recorded as a result file, shows the Viv route's detail-zoom GPU time at 1.6M nuclei under 6 ms ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Refs doc 31, [`poc/src/annotations/cull-grid.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/annotations/cull-grid.ts).
  Size: M.

### Memory, idle and robustness

- [x] VIEW-030 · Memory and teardown correctness
  Destroy the canvas context on dispose, lose the WebGL context, remove every listener, keep one stable `selections` array per slide, upload uint8 as r8unorm, MSAA off, picking off, precomputed polygon indices (built in VIEW-026, [ADR 0108](adr/0108-overlay-layers-as-typed-data-over-deck-gl.md)).
  Done when a CI memory test opens 20 slides in sequence and the heap returns to within 10% of baseline with exactly one Deck alive.
  Refs doc 24.

- [x] VIEW-031 · luma.gl debug-string cost patch
  luma.gl 9.4.2 no longer builds the sampler debug string, so no patch is needed and the perf test stays as a regression check ([ADR 0098](adr/0098-viv-and-deck-gl-versions.md)).
  Done when a perf test shows no frame over 50 ms during wheel zoom on the Huron fixture.
  Refs doc 24.
  Size: S.

- [x] VIEW-032 · Idle means zero work
  No animation loop callbacks when the camera, tiles and overlays are idle.
  Done when a test counts zero rAF callbacks over 10 s of idle and main-thread time under 20 ms per 10 s. The page's own main-thread time is read from a Chrome trace without Chrome's periodic internal tasks (a 5 to 30 ms memory reclaim task runs once per 10 s in every renderer).
  Refs doc 24, [ADR 0109](adr/0109-idle-means-zero-frames-and-hidden-tabs-keep-loading.md).

- [x] VIEW-033 · Hidden tab and background scheduling
  A watchdog keeps rendering correct after the tab returns, a camera motion started or running while the tab is hidden settles on its target at once (animation frames are suspended, not throttled, in a hidden tab), a loop generation counter restarts parked loops, and long work is sliced with `scheduler.yield` or MessageChannel.
  Done when a test hides and shows the tab mid-load and the view is complete within 1 s of becoming visible. Headless Chrome cannot be hidden, so the test emulates a hidden tab and a one-off check in headed Chrome is recorded as a result file.
  Refs docs 01, 06, [ADR 0109](adr/0109-idle-means-zero-frames-and-hidden-tabs-keep-loading.md).

- [x] VIEW-034 · GPU error handling
  Error scopes and uncaptured error listeners on WebGPU routes, context loss recovery on WebGL, user-facing message on unrecoverable loss.
  Done when tests force a context loss and the viewer recovers to the same view.
  Refs doc 06, [ADR 0112](adr/0112-finest-level-sampling-and-webgl-context-recovery.md).
  Size: M.

- [x] VIEW-035 · Model inference pause during camera motion
  A shared interaction signal that background inference respects. Pause while moving, resume 200 ms after rest.
  Done when the perf test keeps 60 fps while panning during a region pass (POC without pause: 28 to 32 fps). It is measured against a stand-in busy job until the first browser inference task exists, and then repeated with the real region pass.
  Refs [ADR 0113](adr/0113-interaction-signal-units-and-touch-gestures.md), doc 31, [`poc/src/app/interaction.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/app/interaction.ts).

- [x] VIEW-041 · How a slide loads
  The coarse level shows first, stretched under the view, and sharper tiles fade in over it without ever showing white or black. A quiet checker in chrome colours marks only places where no level has loaded, and outside the slide bounds the canvas is the plain background. Overlays draw at once over soft tiles and the checker. A hint by the magnification chip ("Loading sharper tiles · 12 left") appears after 1 s of waiting, and after 5 s it names the slow source and how long it answers, with a link to its status. Failed tiles keep the grey placeholder with Retry ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)).
  Done when golden tests show the coarse level under missing tiles, the checker only where no level loaded and the background past the edge, a test with a delayed tile server checks the hint at 1 s and the slow source at 5 s, and no frame shows an empty tile during a fling on the throttled fixture.
  Depends on VIEW-002, VIEW-004, NAV-001. Refs mock: states/loading, mock: states/unloaded, mock: states/slow, doc 42.
  Size: M.

### Alternate renderers (developer drawer only)

- [x] VIEW-042 · Camera bounds at the slide edges
  The zoom range follows the slide: out to half the fitted size, in to 16 device pixels per level-0 pixel, both from the one place that holds the limits. The view centre stays on the slide, so the tissue can never be thrown off screen. A coast that hits an edge stops on that axis instead of grinding along it. A resize or a slide switch re-clamps the camera.
  Done when unit tests throw past each edge and check the camera stops there, check the zoom range on slides of different sizes and viewports, and check a resize re-clamps.
  Depends on VIEW-020. Refs [`poc/src/camera/viewport.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/camera/viewport.ts), [`poc/src/camera/camera-controller.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/camera/camera-controller.ts), doc 06 §17, [ADR 0104](adr/0104-camera-controller-motion.md).
- [x] VIEW-043 · Drags that always end
  Pointer capture is attempted but never relied on. `pointerup`, `pointercancel`, `lostpointercapture` and window `blur` all end a gesture, and pointer state lives in one map cleared by any of them. The canvas has `touch-action: none` and `user-select: none`, the page has `overscroll-behavior: none`, and read-only overlays such as the readout have `pointer-events: none`. The cursor shows grab at rest and grabbing while panning. Drags and pinches read `getCoalescedEvents()` where the browser has it, so a fast stroke keeps every sample for the release velocity.
  Done when browser tests release the button outside the viewer, over an overlay, after a lost capture and after a window blur, and the drag ends every time with no pan on the next mouse move.
  Depends on VIEW-020. Refs doc 06 §15, doc 16.
- [x] VIEW-044 · Prefetch where the view is heading
  Predict the next view from a fast, straight pan or a steady hover and request its tiles at low priority before they enter the view. Velocity is weighted over the last 160 ms with a 55 ms half-life, a path straighter than 0.7 is needed, the lead is 300 ms and at most 1.25 viewports. Prefetch jobs go through the decode pool behind visible tiles and are dropped by its queue rules, never by aborting a download. The developer drawer can turn it off and show the vector.
  Done when a test on a scripted straight pan shows the predicted tiles requested before they enter the view, a zig-zag pan prefetches nothing, and a result file records time to a sharp view at 100 ms RTT with and without prediction.
  Depends on VIEW-004, VIEW-020. Refs [`poc/src/camera/motion-predictor.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/camera/motion-predictor.ts), doc 34 §2.
  Size: M.
- [x] VIEW-045 · Camera feel profiles
  Every camera tunable lives in one typed profile that the controller reads live: coast decay and release speed, zoom ease, wheel and pinch rates, the per-event zoom cap, flight duration bounds, keyboard pan speed and the zoom anchor (cursor or view centre). Three presets ship. Smooth is the default with the POC's tuned values, Precise has no coasting and short eases, and Instant turns every motion into a cut. Reduced motion forces Instant. SET-006 (navigation and devices section) maps the settings onto a profile.
  Done when unit tests replay the same scripted input under each preset and check the expected differences, and switching profile mid-motion neither jumps nor leaves a motion running.
  Depends on VIEW-020. Refs [ADR 0104](adr/0104-camera-controller-motion.md), [`poc/src/camera/camera-physics.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/camera/camera-physics.ts).
- [x] VIEW-046 · Objective detents on wheel zoom
  An optional setting, off by default. A continuous wheel or pinch zoom that crosses 5×, 10×, 20× or 40× holds there briefly, so a pathologist can land on an objective without the keyboard. The hold is released by continuing to zoom, and keyboard and preset zooms ignore it. TODO: the hold length and the zoom distance that releases it need a manual check with a mouse and a trackpad, recorded as a result file.
  Done when unit tests replay mouse and trackpad traces through each detent and check the stop and the release, and a test confirms nothing changes when the setting is off.
  Depends on VIEW-021, VIEW-045.
  Size: S.
- [x] VIEW-047 · View history
  Jumps (fly-to, presets, fit, minimap clicks, area and object navigation) record the view they left. Continuous pans and zooms count as one entry once the camera rests. Back and forward keys from the key registry move through the last 50 views with a fly-to, and the history is per slide and cleared on a slide switch.
  Done when unit tests cover recording, coalescing a pan into one entry, back and forward, and the cap, and a browser test goes back after a minimap jump and lands on the old view.
  Depends on VIEW-020, CMD-001.
  Size: M.
- [x] VIEW-048 · Open fitted to the tissue
  A slide opens fitted to the bounding box of its tissue mask with a small margin instead of the whole scan with its empty glass. `0` and the fit command use the same box. Without a mask the whole slide is fitted.
  Done when unit tests fit a slide with and without a mask, and a golden test opens a CMU-1.svs fixture with a mask fitted to its tissue.
  Depends on VIEW-020, INGEST-012. Refs [ADR 0110](adr/0110-native-jpeg-decode-and-tissue-fit.md).
- [x] VIEW-049 · Deliver the tissue box to the viewer
  The tissue box that VIEW-048 (open fitted to the tissue) reads reaches the viewer with the slide, from the slide index or the slide record, instead of being passed by hand. A slide without a stored mask opens fitted to the whole scan.
  Done when a test opens a slide through the real opener and the camera is fitted to the stored box, and a slide with no box opens fitted to the whole scan.
  Depends on VIEW-048, INGEST-007. Refs [ADR 0110](adr/0110-native-jpeg-decode-and-tissue-fit.md).
  Size: S.
- [x] VIEW-050 · Polygons with holes in overlay batches
  Overlay polygon batches accept rings with holes. The triangulation, the outline loops and the precomputed indices all follow the holes.
  Done when a golden test renders a polygon with a hole and an island inside the hole, and unit tests check the triangle count and that no triangle covers the hole.
  Depends on VIEW-026. Refs [ADR 0108](adr/0108-overlay-layers-as-typed-data-over-deck-gl.md).
  Size: M.
- [x] VIEW-051 · Triangulate large result sets off the main thread
  A polygon batch of a large result set is triangulated in a worker or comes with its indices from the server, so a 1M polygon layer does not block the page for 273 ms.
  Done when a test shows the longest main-thread task while a 1M polygon batch is prepared stays under 50 ms and the pixels match the main-thread batch.
  Depends on VIEW-026. Refs [ADR 0108](adr/0108-overlay-layers-as-typed-data-over-deck-gl.md), [result](results/2026-10-25-overlay-polygon-indices.md).
  Size: M.
- [ ] VIEW-052 · Hidden tab check in headed Chrome
  Run the hidden-tab loading test by hand in headed Chrome on the owner's Mac, with a real tab switch, and record how long the view takes to complete after the tab returns.
  Done when a result file records the run, including a real context loss and restore while the tab is hidden and a run on a hardware GPU, with the Chrome version, the slide, the RTT and the times, next to the emulated numbers.
  Depends on VIEW-033. Refs [ADR 0109](adr/0109-idle-means-zero-frames-and-hidden-tabs-keep-loading.md), [result](results/2026-10-25-idle-and-hidden-tab.md).
  Size: S.
- [ ] VIEW-053 · Touch tap values on real hardware
  Try the double tap to 40x and the two-finger double tap on a real tablet and a touchscreen laptop, and tune `touchTuning` (tap slop 10 px, tap length 300 ms, double-tap window 350 ms and 40 px) from what feels right.
  Done when a result file records the devices, the values tried and the values kept.
  Depends on VIEW-023. Refs [ADR 0113](adr/0113-interaction-signal-units-and-touch-gestures.md).
  Size: S.
- [x] VIEW-054 · JPEG 2000 slide in the viewer fixture group
  The real JPEG 2000 goldens and the CMU-1.tiff golden run in browser CI, which needs `CMU-1-JP2K-33005.svs` (132,565,343 bytes) and `CMU-1.tiff` (204,117,846 bytes) in the `viewer` fixture group and its CI cache.
  Done when the `browser` CI job fetches them under the cache key and the goldens run instead of skipping.
  Depends on VIEW-011. Refs [ADR 0111](adr/0111-jpeg-2000-in-the-decode-workers-and-ome-channel-pages.md).
  The owner chose on 2026-10-31 to add both slides, about 510 MB for the whole group.
  Size: S.
- [x] VIEW-055 · JPEG 2000 coarse level differences from OpenSlide
  On JP2K-33003-1.svs and JP2K-33003-2.svs one tile at each of levels 1 and 2 differs from OpenSlide by up to 47 while level 0 is within 0.5. Find out whether the cause is the reference, the level table or the decoder.
  Done when a result file names the cause and a test pins it.
  Depends on VIEW-011. Refs [result](results/2026-10-26-jpeg-2000-in-the-decode-workers.md).
  Size: M.
- [x] VIEW-036 · Renderer interface and route switching
  One interface implemented by Viv (primary), deck.gl 9.4 WebGPU and the custom WebGPU engine. Switching remounts cleanly and keeps the camera.
  Done when the same golden tests pass on all three routes for 8-bit RGB slides and switching 10 times passes the memory test.
  Refs [`poc/src/app/renderer.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/app/renderer.ts).
  Size: L.

- [x] VIEW-037 · deck.gl 9.4 WebGPU route
  TileLayer over BitmapLayer from the same PixelSources, SolidPolygonLayer for outlines, with known gotchas handled (redraw with a reason, minZoom, adapter limits for buffer size).
  Done when the route plugs into the VIEW-036 renderer interface, the same golden tests that Viv passes pass on this route, perf tests pass, and uncaptured errors are counted and zero. The error helpers are in `src/viv/webgpu-errors.ts` ([ADR 0112](adr/0112-finest-level-sampling-and-webgl-context-recovery.md)).
  Refs [`poc/src/deck94/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/deck94), doc 23.
  Size: L.

- [x] VIEW-070 · Dashed AI proposals on the deck.gl WebGPU route
  On the VIEW-037 route AI proposals draw solid, 0.625% of pixels off the Viv golden, because deck.gl's `PathStyleExtension` injects GLSL only. Draw the dash in WGSL through a small layer extension, or as screen-space dash geometry rebuilt per zoom step with the extension's phase and caps.
  Done when the AI proposals golden passes on the route at Viv's 0.1% tolerance and `routes-cmu1.spec.ts` drops its 2% bound.
  Depends on VIEW-037.
  Size: M.

- [x] VIEW-071 · Pick the renderer route per slide, checked on a real GPU
  `mountSlideViewport` always mounts Viv, so the deck.gl WebGPU route of VIEW-037 is reachable only through `PARFOCAL_RENDERER_ROUTE`. Add the route picker behind a developer setting, run the route goldens and the pan and budget specs once on the Mac's real GPU, and check translucent outlines, where the route's wrapped third ring vertex draws one edge twice.
  Done when the developer setting switches the route on an open slide, a result file records the real-GPU golden and perf numbers, and a translucent outline golden passes on both routes.
  Depends on VIEW-037.
  Size: M.

- [x] VIEW-072 · Draw the first edge of a dashed ring once on Viv
  The shared overlay builder draws the first edge of each dashed AI proposal ring twice at two dash phases on Viv, which is the whole 0.085% left between the WebGPU route and the Viv golden (VIEW-070).
  Done when each dashed ring edge is drawn once, the AI proposals golden is regenerated and the WebGPU route's difference from it falls below 0.02%.
  Depends on VIEW-070.
  Size: S.

- [x] VIEW-073 · Finish the custom WebGPU route
  VIEW-038 draws the slide and seven of eight overlay kinds on the custom WebGPU route, but not ID labels, and it has no compute culling, no level-of-detail tiers for many nuclei, no buffer size guard and no device-loss recovery. Translucent outlines also blend twice at round caps there. The developer route picker offers the route with a note that it is incomplete, since only developers see it.
  Done when the ID labels and translucent outline goldens pass on the route at Viv's tolerance, compute culling and the detail tiers draw 1.6M nuclei within the VIEW-029 budget on the Mac's GPU, and a test loses the device and the route recovers.
  Depends on VIEW-038.
  Size: L.
- [x] VIEW-074 · Every viewer screen draws the real slide through one engine stage
  The owner opened a review task's full viewer on app.parfocal.eu on 2026-11-17 and found a blurred broken image in place of Huron-1-40x.tif, half the buttons doing nothing, the slide not panning under the tools, and an oversized "Hide while panning" checkbox. The full viewer (`screens/viewer/full-viewer.tsx`), guided review, annotate and compare screens came over from the prototype (ADR 0129, the prototype moves into React) and draw `SlideStill`, a fixed photo from `/mock-assets/` with outlines on top, and use the real Viv engine only as an optional backdrop. `/mock-assets/overview.jpg` is not deployed, so production shows a broken image whenever the backdrop fails. The real engine stage (`viewer/slide-stage.tsx`, route `/slides/$slideId/live`) is a separate viewer. 29 source files still read `lookUrl`, `coverTile` or `/mock-assets/`.
  Make every screen that shows a slide (full viewer in and out of a task, guided review, annotate, annotate task, compare) draw it through the one engine stage with the mock's frame around it, so pan, zoom, tools, overlays and the minimap act on the real slide. A slide that cannot open shows the stage's "format cannot be opened" notice, never a stand-in picture. Remove the prototype stills and mock assets from every production path, keep them only for Storybook and the fake API if needed, and make every visible control either work or not be shown. Fix the oversized checkbox.
  Done when a guard test fails on any `lookUrl`, `coverTile` or `/mock-assets/` use outside Storybook and the fake API, browser tests pan, zoom, use the select, ruler and comment tools and decide an object on the real stage in the full viewer, guided review and annotate task, the viewer golden images pass, and a walk on the deployed app opens a review task's slide with real tiles.
  Size: L.
- [x] VIEW-075 · The rest of the viewer runs on the engine stage
  VIEW-074 put the full viewer, guided review, annotate and annotate task on the one engine stage, but cells and the cell type bar, compare, focus mode, coach marks and writing decision notes still live only in the prototype screens, and 21 files stay on the STILL_TO_REPLACE list in `apps/web/test/no-prototype-in-production.test.ts`. The deployed seed now holds real InstanSeg cells on test_065, CMU-1-Small-Region and Philips-4.
  Bring cells and the cell type bar, compare, focus mode, coach marks and decision notes onto the engine stage, in that order, clear STILL_TO_REPLACE and delete `screens/thumbnails.ts`.
  Done when the engine viewer draws a task's cells and AI regions with a working cell type bar, the whole slide minimap falls back to the slide's own lowest level while the thumbnail is missing, compare, focus and decision notes act on the real stage in browser tests, STILL_TO_REPLACE is empty and the viewer golden images pass.
  Depends on VIEW-074. Size: L.
- [x] VIEW-076 · Every cell of a result set draws on the engine stage
  VIEW-075 draws every cell of a ready result set as a dot at its centre, coloured by score, from the cell summary route (centre, size, class index and score per cell), and a task's picked cells and AI regions as outlines from the review objects. The seed holds 2,038, 1,418 and 5,719 InstanSeg cells on test_065, CMU-1-Small-Region and Philips-4. No route serves a result set's cell chunks, so whole-set cells have no outlines, and none names a set's class indexes, so they cannot be coloured by class. AI regions outside a task are not drawn either. The cells grid needs a real crop source before it can come back, because its tiles drew the prototype photo.
  Add a cell chunk route and the set's class names, draw a result set's cells and regions through the engine's paged cells (`PagedCells`, `httpCellSource`) in and out of a task with a show and hide switch per set, and build the cells grid from real crops.
  Done when the deployed app shows the seeded cells as outlines coloured by class on the three slides on Viv within the VIEW-029 budget, and a browser test shows, hides and pages cells and picks one from the grid.
  Depends on VIEW-074. Size: L.

- [x] VIEW-077 · Focus mode opens without error responses from the fake API
  Opening the viewer with `focus=true` makes the engine viewer get 403 twice (hidden AI results) and 409 once (a slide with no measured size) before its first read, and TEST-050 (repair three web tests after the engine viewer move) made `apps/web/e2e/viewer-tools.spec.ts` allow exactly those three. The 403s are a fake API fault: the slide's result set list hides the first-read-only set by the task in the page address, but the set detail, cell summary, cell chunk and region routes hid it for any page, so a page of another task asked for a set the list had just offered. The real API answers both from the same per-person state, so the deployed app does not see it (found by reading `blinding.py` and the list SQL, not by signing in). The 409 is the coverage read: the fake refused every slide nobody had covered yet, while the real API answers an empty bitset for a measured slide and 409 only when the slide has no stored size, which the web has no field for, so the app keeps its single read and its ten minute pause.
  Done when the fake offers and hides the first-read-only set by the same rule on all its routes, a scenario slide nobody has looked at reads back empty coverage, `viewer-tools.spec.ts` no longer allows any HTTP error on the Focus mode scene, and the API client coverage test passes.
  Size: S.

- [x] VIEW-078 · A new review task's cells get crops when its order is written
  VIEW-075 cuts cell crops in the parse sandbox after a result import and in the `backfill_cell_crops` Modal function, choosing the cells in every stored review order of the slide first and then the twelve best scored cells of each class, at most 240 a slide. A task created after the import has its order written later, so its cells show the grid without pictures until the backfill runs again, and seeded sets get crops only from the backfill.
  Cut the missing crops of a slide when its review order is written, in the ingest worker after the order job and for orders the API writes directly, with the same cap and the same sandbox.
  Done when a worker test writes an order for cells without crops and finds their crops stored under the slide, and a browser test opens the cells grid of a fresh task with every tile answered by the crop route.
  Depends on VIEW-075. Size: M.

- [x] VIEW-079 · Panning stays prompt on a software renderer with many cell outlines
  On CI's software renderer each pan frame of tumor_044 took about 400 ms, so `polygon.spec.ts` (a keyboard pan during a polygon draft) and `follow-view.spec.ts` (a follower within 300 ms) failed. VIEW-077 (focus mode without fake API errors) made the fake show a result set's 900 cells on that slide, and their casing and outline path layers, 12,600 segments each, cost almost all of the frame in vertex work. The slide-reading change of TILES-012 is inert there, because the dev tile server's level table has no primed ranges. Compare on the engine stage also stopped drawing the per side "Tumor map outline" although its toggles remain.
  While the camera moves on a software renderer, draw cells that would show as outlines as dots and bring the outlines back once it rests. Draw the tumor map outline on each compare side again.
  Done when a pan frame of tumor_044 on SwiftShader takes under 100 ms, the settled frame and the Viv golden images are unchanged, the two specs pass in CI, and the compare spec asserts the outline draws on each side.
  Size: S.

- [x] VIEW-080 · The compare tumor map outline draws on a slide outside the task
  VIEW-079 draws the compare pane's "Tumor map outline" from the task's review objects, so it draws on the task slide's side only. A second slide that is not in the task has a toggle that draws nothing.
  Draw that slide's tumor regions from its ready result sets (`useListResultSetRegions`) when the task has none for it.
  Done when a browser test turns the outline on for the second slide in compare and sees it drawn.
  Depends on VIEW-079. Size: S.

- [x] VIEW-038 · Custom WebGPU engine route
  Render worker with OffscreenCanvas, tile atlas, compute culling, instanced polygons with instance-step attributes, 8-bit only.
  Done when the route plugs into the VIEW-036 renderer interface, the same golden tests that Viv passes pass on this route, perf tests pass and annotation set updates take one buffer write (the POC's advantage).
  Refs [`poc/src/webgpu/*`](https://github.com/fedasevich/pathlogy-poc/tree/master/src/webgpu), docs 04, 07.
  Size: L.

- [x] VIEW-039 · Renderer head-to-head benchmark
  Automated benchmark of the three routes on fixed camera paths with GPU-completion timing (fences, not `gl.finish`) and pixel assertions so empty frames cannot pass.
  Done when a manual benchmark run on the owner's Mac produces a result file with a table comparable with doc 31 ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Refs doc 23.
  Size: M.

- [x] VIEW-040 · Viewer performance budgets
  Budgets per format and RTT: time to first fitted image, time to sharp viewport after a jump, frame p95 while panning, heap ceiling.
  Done when CI enforces the CPU-side budgets on hosted runners, the frame and GPU-time budgets are checked by a manual run recorded as a result file ([ADR 0011](adr/0011-hosted-ci-only.md)), and an ADR records the numbers derived from the POC.
  Depends on TEST-006.
  Size: M.

---

## 31 LAB · Developer drawer and HUD

- [x] LAB-000 · Research check
  Done when the drawer's control list is confirmed against doc 34 lab-tagged leaves and kit W25.
  Size: S.

- [x] LAB-001 · Developer drawer
  Opens with Ctrl+Shift+D or `?lab`, only for users with the developer permission. The ten sections of the mock in four groups, as [ADR 0189](adr/0189-developer-drawer-control-list.md) lists them. Renderer, culling, detail level, interpolation, synthetic nuclei, prefetch, motion vector, HUD and pause models drive the viewer. The heatmap, model, typing and job zones drive their features once those tasks land.
  Done when component tests cover each control and a permission test hides it from doctors.
  Refs mock `developer` screen, kit gallery "Developer mode, Viv by default", [ADR 0189](adr/0189-developer-drawer-control-list.md).
  Size: M.

- [x] LAB-018 · Drawer controls drive the viewer
  LAB-001 saves all nine developer drawer controls, but only interpolation and prefetch change the Viv route. Make the renderer choice switch the route behind the renderer interface, and make culling, detail level, synthetic nuclei, the HUD, the motion vector and pause models change what the viewer does.
  Done when a test per control shows the viewer reading the saved choice, and a browser test changes one control and sees the viewer change.
  Depends on LAB-001.
  Size: M.

- [x] LAB-002 · Performance HUD
  Fps, frame time, resident tiles, inflight requests, atlas use, decode p95, annotations drawn and culled, LOD tier. Atlas use shows only on the WebGPU route. Floats in a free corner (top left, top right or bottom left) and can be hidden.
  Done when a test confirms the HUD costs under 0.5 ms per frame.
  Refs [`poc/src/app/hud.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/app/hud.ts).
  Size: M.

- [x] LAB-003 · Sample slides and synthetic data
  Format samples (15 sample slides and 5 large files) and CAMELYON slides loadable for developers, synthetic nuclei at 10k, 100k, 500k and 1M, with a visible "synthetic" chip.
  Done when tests confirm synthetic layers are always labelled.
  Refs doc 25.
  Size: M.

- [x] LAB-004 · Pan sweep benchmark and export
  Done when the sweep runs from the drawer and exports CSV with the 16 columns the drawer lists.
  Refs [`poc/src/app/benchmark.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/app/benchmark.ts).
  Size: S.

- [x] LAB-005 · Debug handle
  A typed `window.__parfocal` handle in non-production builds for tests and debugging, starting from the 20 members the mock lists for `window.__wsi`. The drawer's reference text changes to the new name ([ADR 0189](adr/0189-developer-drawer-control-list.md)).
  Done when E2E tests use it to read camera state.
  Size: S.

---

## 08 DS · Design system

- [x] DS-000 · Research check for the design system tooling
  Done when Tailwind CSS v4, shadcn/ui on Base UI and Storybook are set up as [ADR 0130](adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md) says, and axe passes over the stories of the controls in its table, which ticks STACK-007 (component primitives and styling) in the same change.
  Refs [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md), [ADR 0130](adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md).

- [x] DS-001 · Design tokens package
  Product tokens from the frozen kit's Design system page ([docs/design/](design/README.md)) for dark and light: surf-page, surf-panel, surf-section, surf-field, chrome-3, canvas, line, line-strong, fg, fg-dim, fg-faint, accent, accent-fill, ok, warn, bad, research-fg, the decision colours v-agree, v-disagree, v-unsure and v-open, plus class colours, the proposal colour and `unsure` (#cbd5e1 dark, #475569 light, used as a hatch or with a pattern, never as a fill alone). Sizes are space-zone 28, space-in 10, pad-zone 18, pad-modal 24 (20 in a small modal), r-zone 12, r-ctl 8, control heights 28, 32 and 40, tag height 20 and count height 16. The kit's pink mock marker colour is left out. Exported as CSS variables and TS constants.
  Done when unit tests assert every token exists in both themes and a visual test renders the specimen page.
  Depends on PROTO-011. Refs kit Design system page, mock token block, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] DS-002 · Colour measurement scripts in CI
  WCAG 2 contrast and APCA Lc 60 or more for every text pair, CIEDE2000 between classes after protan, deutan and tritan simulation (Machado), outline contrast over sampled real H&E pixels. Start from the POC's `scripts/color-check.mjs`, which already implements all four.
  Done when CI fails if a token change breaks any threshold, with the doc 35 numbers as the baseline (closest class pair 15.1 under deuteranopia, proposals at least 40 from every class, unsure marks at least 13 from every class on the slide and 15 in the panel).
  Depends on PROTO-011. Refs doc 35, kit decision D12, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md). Use the limits that the API applies to class colours ([ADR 0067](adr/0067-class-taxonomy-and-colour-check.md)) so tokens and taxonomies never disagree.
  Size: M.

- [x] DS-003 · Typography
  IBM Plex Sans and IBM Plex Mono, self-hosted. Nine sizes and nothing between them: label 11/600 in capitals, caption 12, body small 13, body 14, lead 16, title small 18/600, title 20/600, page title 24/600 and display 28/600. Running text is never under 12 px, and 11 px is only for capital labels, tags, counts and keycaps. Mono only for IDs, numbers in columns, file names and keys.
  Done when the type specimen story passes visual tests, fonts load without layout shift, and a lint check fails on a font size off the scale.
  Depends on PROTO-011. Refs doc 41, kit: UI kit: tags, icons and type, doc 40 D5.
  Size: M.

- [x] DS-004 · Icon set with key badges
  The SVG icon set from the mock (select, hand, smart, auto, poly, free, rect, ellipse, marker, ruler, arrow, text, comment, brush, slides, sun, gear, help, share, back, next, popout, device icons, panel, home, check, warn, eye, lock, search, flag and others) as React components. Five sizes: 12 inside tags and checkboxes, 16 by default, 20 for sidebar navigation, large buttons, tiles and zone headers, 24 for drop zones and empty states, and 40 for state badges. Icons take the text colour, the accent only for a selected state and a status colour only when the icon is the status. One stroke width. Tools show their key in the tooltip.
  Done when every icon has a story and an accessible name, and a test fails on an icon size off the scale.
  Depends on PROTO-011. Refs doc 41, doc 40 D4.
  Size: M.

- [x] DS-005 · Theme switching
  System, dark and light, with the user setting stored per device. Neutral chroma near zero for chrome.
  Done when visual tests cover both themes for every component.
  Depends on PROTO-011.
  Size: M.

- [x] DS-006 · Buttons and icon buttons
  Primary, secondary, ghost. One filled primary button per screen, so the top bar's Upload is a normal button (doc 40 D2). States are default, hover, pressed, focus and disabled. Inline key hints. 32 px height, 24 px minimum target.
  Done when stories, interaction tests and axe pass.
  Depends on PROTO-011.
  Size: S.

- [x] DS-007 · Segmented control, toggle, slider, stepper
  A segmented control for 2 to 4 short options, a select for more, and plain radio rows with a sentence when an option needs one. No bordered radio or checkbox cards. The chosen segment has the accent fill and an accent ring (doc 39, doc 40 D1). The small number stepper is the one the Counts as line of the decision styles uses. Every control has a locked state that reads as dim text with a lock icon and the reason under it, such as "Locked by RT-14: confidence hidden this round".
  Done when stories, keyboard tests and axe pass.
  Depends on PROTO-011.
  Size: M.

- [x] DS-008 · Tags
  Nine tag types cover the app. Status is round with a dot and a word, in the tones neutral, accent, ok, warn, bad and research. Category has square corners, is gray and may carry a 12 px icon. Object ID is monospace with a border, at 20 px and 28 px. Result set has a layers icon and a tone by its source. Count is 16 px, blue when it needs the person and gray for totals. Keycap (DS-009), token (DS-020) and filter chip, a control with a check when on, complete the set, with mock-only markers kept out of the product. Tags are 20 px, never clickable, in sentence case, and a status always has its dot and a word.
  Done when stories exist for every type and tone in both themes, and a test fails on a tag height or tone outside the set.
  Depends on PROTO-011. Refs doc 41, kit: UI kit: tags, icons and type, doc 40 D3, [ADR 0053](adr/0053-ai-results-review-direction.md).
  Size: M.

- [x] DS-009 · Keycap component
  Done when keycaps render the user's current binding from the key registry, not a hard-coded letter.
  Depends on PROTO-011.
  Size: S.

- [x] DS-010 · Tool rail button
  38 px, key badge, active state, AI dot.
  Done when stories and tests cover each state.
  Depends on PROTO-011.
  Size: S.

- [x] DS-011 · Popover, dialog, menu, tooltip, toast
  Toasts last 1.6 s by default and never cover the slide centre.
  Every overlay of the mock has one kit component with a story for each state it supports: empty, many items, long text, disabled or locked with its reason, open and closed, in dark and light. The layer, result set and template menus are plain Dropdown menus with items, and the passkey sheet is the browser's own window drawn only in the mock, so neither needs a component of its own.
  Done when focus trapping, Esc handling and axe tests pass.
  Depends on PROTO-011.
  Size: L.

- [x] DS-012 · Inspector primitives
  Section label, card, warn bar, region row with size and category tag, class bars, staging hero with the log size scale, count bar with the 200 line, step block ("1 · Is it tumor?") and the done state of a step, zone row with its pin, number line with sure and unsure parts, cell crop, the back link with its key, and the fact list of icon, key and value rows (the mock's `kvList`).
  Done when stories render the mock 6 data and a unit test checks the range bar geometry.
  Depends on PROTO-011.
  Size: L.

- [x] DS-013 · Gallery tile
  92 px and 120 px sizes. States are to check, current, done. Dashed ring on the cell, label in AI wording.
  Done when stories and tests cover each state.
  Depends on PROTO-011.
  Size: S.

- [x] DS-014 · Avatar, avatar stack, presence dot
  A person is always an avatar with a name. A stack shows the names in a tooltip and a +N count (doc 38).
  Done when stories exist and colours come from the user profile.
  Depends on PROTO-011.
  Size: S.

- [x] DS-015 · Skeletons and placeholders that hold space
  Nothing jumps when data arrives.
  Done when a layout-shift test on the case inspector reports a CLS of zero while findings stream in.
  Depends on PROTO-011. Refs kit W18.
  Size: M.

- [x] DS-016 · Motion tokens and reduced motion
  Durations 120 to 400 ms, easing tokens, a slow presenting mode at one third speed, reduced motion turns every transition into a cut.
  Done when tests run with `prefers-reduced-motion` and assert no animation.
  Depends on PROTO-011. Refs kit motion page.
  Size: M.

- [x] DS-017 · Density modes
  Comfortable and compact.
  Done when visual tests cover both densities for lists and inspector.
  Depends on PROTO-011.
  Size: M.

- [x] DS-018 · Surfaces and zones
  Three surface levels and one highlight: the page, a panel or modal body one step up, a section inside it one more step up, and the accent tint for the part that needs attention now. Information is split into zones by background, with 8 to 12 px inside a zone, 24 to 32 px between zones and at least 24 px of modal padding. A zone can fold to a one-line summary of its settings, such as "Outline 2 px · by class · IDs on" in the Display panel.
  Done when stories show each level in both themes and a visual test covers a modal with three zones.
  Depends on PROTO-011. Refs doc 38 "Surfaces and spacing".
  Size: M.

- [x] DS-019 · Progress bar, ring and stacked bar
  One thin bar for files, jobs and tasks with the label on the left and the value or time left on the right, one ring for review progress split by decision colour (agree, disagree, not sure, open) with the percentage in the middle, and one stacked bar in the three decision colours for a split such as the one under the Counts as line, which says when no answers are in yet.
  Done when stories cover each state, a unit test checks the ring arcs and the stacked bar's parts add up, and the bar and ring expose progressbar and image roles with their values.
  Depends on PROTO-011. Refs doc 38 "One component per job".
  Size: M.

- [x] DS-020 · Type-to-find token field
  A field where a person types a name or a slide, a list shows matches with avatar, name and role or a thumbnail, and picked items sit in the field as chips with a remove cross. It also offers to invite an email that matches nobody.
  Done when component tests cover typing, picking by keyboard, removing and inviting, and axe passes.
  Depends on PROTO-011. Refs doc 39, mock: task/find.
  Size: S.

- [x] DS-021 · Undo toast
  A toast that names what just happened ("T1 marked agree", "Run cancelled") with an Undo link, kept for 4 s and not covering the slide centre. Undo restores the exact state before the action.
  Done when component tests cover undo within and after the window, and E2E undoes a decision and a cancelled run.
  Depends on PROTO-011. Refs doc 40 G2 and R1, doc 41.
  Size: M.

- [x] DS-022 · Small modal
  One small modal anatomy for every short form, at 480 px for one group of fields or 560 px for two or three zones and no other width. A title at 18/600 with the close cross, a 13 px subtitle in the dim text colour, zones as plain groups on the modal background 20 px apart with 12 px between rows, and a footer with a hint on the left, then Cancel and one primary, never two primaries. With one blocker the primary is off and the hint says why, and with two or more the Before you can list (DS-027) sits above the footer. Esc and the cross close without saving, Enter runs the primary when it is on, focus starts on the first field, and the scrim is 62% black in dark. Every form longer than three zones is a flow page (DS-023), so the round 6 mock has no full-width wizard.
  Done when stories cover both widths, one blocker and a blocker list, a test checks the width never changes with the content, and focus trapping, Esc, Enter and axe pass.
  Depends on PROTO-011. Refs kit: small modals and flow pages, mock: team/nudge, mock: disagree/sendadj, mock: signoff/ready, POC doc 44 (the round 6 working mock) section 1.
  Size: M.

- [x] DS-023 · Flow page with the shared stepper
  One page shape for every long form: New review task, upload, the clinical report, Connect a model, sign-up, setup and the invite landing. A breadcrumb, a 24 px title and a 13 px subtitle, then one stepper row where every visited step can be clicked and opens that step and a step that cannot be reached yet says why in its tooltip. The main column, up to 760 px, holds the step's zones, with no summary panel, and the last step is the one place that sums everything up, with a Change link on each row. A sticky bottom bar has Back, the reason or hint and Next or the primary, a disabled Next names its reason, a shadow over the bar shows when more content follows, and leaving with a draft keeps it.
  Done when stories cover a flow at its first, a middle and its last step, a test opens a visited step from the stepper and finds an unreached step refused with its reason, keyboard tests move through the stepper, and axe passes.
  Depends on PROTO-011. Refs kit: small modals and flow pages, mock: task, mock: upload, mock: creport, POC doc 44 (the round 6 working mock) section 2.
  Size: M.

- [x] DS-024 · Form fields with labels, hints and inline errors
  The text field, the textarea with a character count, the select, the checkbox and the radio row, each with a label, an optional help line, a Required mark where it applies and the one inline error style of SHELL-010 (error and issue states in every flow) under the field. The error names what is wrong and how to fix it, and typed text is never cleared by an error.
  Done when stories cover each control in its default, focus, filled, error and disabled states in both themes, a test checks that every label, help line and error is tied to its control for assistive technology, and axe passes.
  Depends on PROTO-011. Refs kit: small modals and flow pages, mock: signin/email, mock: task/send, mock: admin/addmodel.
  Size: M.

- [x] DS-025 · Tabs
  Three kinds of tabs: the page tabs of My work, the project page, Team and Admin, the side panel tabs of the full viewer with their counts (Objects, Display, Comments, Opinion), and the quiet tabs of guided review's right column (Review, Comments, Display).
  Done when stories cover each kind with and without counts in both themes, keyboard tests move between tabs with the arrow keys and Home and End, and axe passes.
  Depends on PROTO-011. Refs mock: worklist, mock: case/objects, mock: guided/comments, mock: guided/display.
  Size: M.

- [x] DS-026 · Table
  One table for lists of rows across the app: the admin sections, the project's slides, the object table, the disagreement queue and the deposits of the clinical report. Header cells in the 12 px label style, numbers in tabular figures and IDs in monospace, row hover and a selected row, an optional checkbox column for picking several rows, sortable columns that say their order, and one empty row that says why the table is empty.
  Done when stories cover selection, sorting and the empty row in both themes, keyboard tests reach every row and its actions, and axe passes.
  Depends on PROTO-011. Refs mock: admin/people, mock: project/slides, mock: layers/table, mock: disagree/queue, mock: creport/deposits.
  Size: M.

- [x] DS-027 · Before you list with Go to links
  The list that names everything that blocks a primary action, one row per blocker with a Go to link that opens the object, the first open cell, the field or the question. It reads "Before you submit" on the Slide done card, "Before you can sign out" on the clinical report and "Before you can" in small modals and on flow pages. With a single blocker there is no list, and the reason sits under the disabled primary instead.
  Done when stories cover one blocker and several, a test checks that Go to moves focus to its target and that the disabled primary's description names the reason, and axe passes.
  Depends on PROTO-011. Refs kit: submit and Slide done, mock: guided/skipped, mock: signoff/blocked, mock: creport/missing.
  Size: S.

- [x] DS-028 · Decision buttons in the four decision styles
  The answer buttons of a decision with their keycaps in each of the four styles: 5-point certainty (1 to 5), Agree with the AI (K, X, U), Yes or no (Y, N, U) and Pick the class blind (one key per project class and U). Every style has Not sure. They come in the large guided size, 40 px with 24 px keycaps, and the compact size of the Objects tab, the cells panel, the disagreement queue and the adjudicator view, with the chosen answer marked. GUIDE-015 (decision styles with the raw answer and Counts as) owns what each answer means.
  Done when stories cover each style in both sizes and themes, a test checks that the keys come from the key registry and match the style, and axe passes.
  Depends on PROTO-011. Refs kit: decision styles, mock: guided/certainty, mock: guided/yesno, mock: guided/blind, mock: gallery/blind, mock: disagree/adjudicate.
  Size: M.

- [x] DS-029 · Visible focus ring on every control
  DS-006 (buttons and icon buttons) found that `outline-none` next to `focus-visible:outline-2` left the button focus ring invisible. Other kit components combine the same classes. Check every interactive component in packages/ui and apps/web and make the ring draw.
  Done when a test tabs through the kit stories and asserts a visible outline on each focused control, and axe passes.
  Depends on DS-006.
  Size: S.

- [x] DS-030 · Every key hint from the key registry
  DS-009 (keycap component) moved keycaps onto the key registry, but the tool rail key badges still come from hard-coded keys in `apps/web/src/screens/viewer-tools/rails.ts`, and "Add a note" shows N from a hard-coded handler while N is also No in the yes or no decision style. Register the note action, settle the N clash, and read the rail badges from the registry.
  Done when a test changes a binding and the rail badge and the note hint follow it, and a test proves no two actions in one decision style share a key.
  Depends on DS-009, DS-010.
  Size: S.

- [x] DS-031 · Fixed durations onto the motion tokens
  DS-016 (motion tokens and reduced motion) added the duration and easing tokens, but the dialog, small modal and dropdown still use `duration-100` and the magnification bar a fixed 280 ms, so they do not slow down in presenting mode ([ADR 0187](adr/0187-motion-tokens-scale-and-global-reduced-motion.md)).
  Done when no component in packages/ui or apps/web uses a fixed transition duration, and a test checks a dialog's duration in presenting mode.
  Depends on DS-016.
  Size: S.

- [x] DS-032 · Steady axe run on animated stories
  DS-029 (visible focus ring) found that axe reads `components-settings--key-states` mid-way through the pulsing shortcut key animation, so its contrast check passes or fails from run to run in both themes. Run the axe spec with reduced motion or stop the pulse before the check, without excluding the story.
  Done when the axe spec passes `components-settings--key-states` ten runs in a row in both themes.
  Depends on DS-029.
  Size: S.

- [x] DS-033 · Density for page gaps and every list row
  DS-017 (density modes) put table rows, the inspector and the My work to-review rows on the `--density-*` variables, but page gaps (the mock's `.wl-main` 22 to 14 px) and the other list rows still use fixed spacing.
  Done when every list row and page gap reads a density variable, and the density spec checks a page gap and one more list in both modes.
  Depends on DS-017.
  Size: S.

- [x] DS-034 · App tables on the shared table
  DS-026 (table) added sortable headers, a checkbox column, `selected` rows, number and ID cells and an empty row in packages/ui. Move the admin sections, project slides, object table, disagreement queue and clinical report deposits onto them. The object table picks a row by mouse click only, so its rows cannot be reached by keyboard.
  Also put the project and My work table headers on `--density-head-y`, and the project slide set rows (9 px) and the Team reviewer rows on the density variables, which DS-033 left out.
  Done when each of those tables uses the shared table, a test tabs to an object table row and opens it with Enter, and axe passes on each screen.
  Depends on DS-026.
  Size: M.

- [x] DS-035 · Warn tag contrast in the light theme
  DS-026 (table) found the amber "warn" status tag at 4.3:1 against the light page background, below the 4.5:1 axe needs.
  Done when the warn tag passes 4.5:1 in both themes, the colour measurement scripts agree, and axe passes on every story that shows it.
  Size: S.

- [x] DS-036 · Preload the main Plex fonts
  DS-003 (typography) committed the IBM Plex woff2 files with font-display optional (ADR 0227), so a first visit on a slow link may draw in the fallback font. Preload the two main files in apps/web index.html.
  Done when a browser test on a throttled first load sees Plex rendered, and the preload names files that exist in the build.
  Depends on DS-003.
  Size: S.

- [x] DS-037 · Flow screens keep their step and draft
  DS-023 (flow page with the shared stepper) added a furthest-step `reached` value and the `useFlowSteps` hook, but the app's flow screens do not pass `reached` and lose the draft and step when you leave. Use `useFlowSteps` with the web app's `useKeptDraft` on every flow screen.
  Done when a test on each flow screen visits a later step, leaves, comes back to the same step with the draft kept, and reopens a visited step from the stepper.
  Depends on DS-023.
  Size: M.

- [x] DS-038 · Flow page density token
  Flow pages keep the mock's fixed 20 px gap in the main column (`.fp-main`) while other pages tighten in compact density (DS-033). The owner chose on 2026-11-04 to add a flow page token, 20 px in comfortable and 14 px in compact.
  Done when a test reads the computed gap of `.fp-main` as 20 px and 14 px in the two densities, and the flow page stories show both.
  Depends on DS-023, DS-033.
  Size: S.

- [x] DS-039 · Animated loaders instead of loading text
  Screens wait with plain text such as "Loading your home…", which the owner finds poor. Propose five animated loaders that fit the mock's dark, precise look, each either built from a small maintained library (for example a Lottie or CSS loader set) customised to the design tokens, or drawn fresh in CSS or SVG. Show all five side by side in a Storybook story with light, dark, compact and reduced motion variants, plus the bundle size each adds, and put the choice for the owner in `docs/decisions.md`. After the owner picks one, add it to `packages/ui` as one `Loader` component with inline, block and full page sizes, and replace every loading text in `apps/web` with it, keeping an accessible label for screen readers. Reduced motion shows a still state.
  Done when the five proposals are in Storybook with their sizes and an open decision exists, and after the owner's pick a test finds no loading text left in `apps/web` outside the `Loader` label, the loader honours reduced motion, and the golden images of the main screens show it.
  Depends on DS-023.
  Size: M.

---

## 09 SHELL · Application shell and layout

- [x] SHELL-000 · Research check
  Done when STACK-003 and STACK-005 are confirmed for the shell.
  Confirmed in [ADR 0182](adr/0182-shell-routing-and-state-confirmed.md): no upgrade due.
  Size: S.

- [x] SHELL-001 · Routes and code splitting
  Home, My work (with its tab), project (with tab and filters), slide (with project, task, slide, camera and selected object in the URL), guided review, evaluation report, setup, settings deep links and admin as its own page. The viewer engine is split into its own chunk.
  Done when routing tests cover deep links and the initial home bundle stays under the budget set in TEST-006.
  Size: M.

- [x] SHELL-002 · Global top bar and sidebar
  One top bar outside a slide, with the Parfocal logo and the workspace's name and logo with its switcher (IAM-008), search that opens the palette and accepts object IDs, New project, Upload as a normal button, the jobs ring (JOBS-003), the bell (NOTIF-002) and the account menu (SHELL-012). The sidebar holds Home, My work with its count, the projects with their slide counts, New project and, for admins, Admin under Workspace. Mentions live only behind the bell. Settings and theme are reached through the account menu and Cmd+comma.
  Replace the hand-written `apps/web/src/shell/shell-store.ts` (SHELL-012, built on useSyncExternalStore) with the Zustand shell store ADR 0182 asks for.
  Done when component and E2E tests cover each control, every control is reachable by keyboard, and a test confirms the sidebar has no Mentions entry.
  Refs mock: home, doc 39, doc 41, [ADR 0053](adr/0053-ai-results-review-direction.md).
  Size: M.

- [x] SHELL-003 · Slide top bar
  A quiet bar: icon-only back, the slide picker (thumbnail, slide, case, n of N and a count of result sets per slide) that opens the slides popover (CASE-002), the Guided, Full viewer and Annotate switch, the progress ring (CASE-015), the panel toggle, a more menu (share, add a result set, run a model, compare, focus mode, shortcuts, settings) and Submit review as the primary button for reviewers. Popovers close on Esc and on an outside click.
  Done when component tests cover each element and each popover, and E2E covers keyboard access to all of them.
  Refs mock: case, doc 38 "Viewer".
  Size: M.

- [x] SHELL-004 · Workspaces Review and Annotate
  Guided review (GUIDE-002), Review and Annotate save to one review, and an annotate task opens in Annotate. Switching between Review and Annotate changes the rail, the drag behaviour (pan in Review, marquee in Annotate) and the inspector defaults, without moving the slide.
  Done when tests assert the camera is unchanged across a switch.
  Size: M.

- [x] SHELL-005 · Inspector panel with resize and hide
  Default 340 px, drag between 280 and 560, drag below 220 hides it, I toggles it, a floating tab shows the active section and count when hidden. Option "hides while panning".
  The rail's Hide the side panel button already fires the `panel` action on I (CMD-007), but ViewerFrame has no hidden state, so I does nothing on the viewer yet.
  Done when interaction tests cover resize, hide, restore and persistence per user.
  Refs kit W10, mock §2.3.
  Size: M.

- [x] SHELL-006 · Left rail and bottom dock layouts
  The rail by default. A bottom dock in the Figma UI3 style as a setting, moving the magnification bar and context bar accordingly.
  Done when visual tests cover both layouts for Review and Annotate.
  Refs kit W9, decision D6.
  Size: M.

- [x] SHELL-007 · View transitions
  My work to slide (the row grows into the canvas), tile to focus review, submit back to My work. Built on the View Transitions API, with a new key press cancelling the current transition.
  Done when tests confirm input is never blocked during a transition and reduced motion cuts.
  Refs kit motion table.
  Size: M.

- [x] SHELL-008 · Focus mode
  Cmd+\ hides the top bar, rail and inspector, shows the focus pill and the area card, keeps the minimap and magnification bar.
  Done when E2E covers enter and exit and the screen-coverage measurement drops to the expected value.
  Refs mock 16, kit W23.
  Size: S.

- [x] SHELL-009 · Screen coverage measurement
  A test utility that measures the share of the canvas covered by chrome at 1280, 1440 and 1920 widths.
  SHELL-008 (focus mode) measures the chrome share in place in apps/web/e2e/viewer-tools.spec.ts (chromeShare over 0.2 before focus, 0 in focus). Replace it with this utility and its expected value.
  Done when CI enforces under 35% in Review at 1440×900 (KPI).
  Refs doc 35.
  Size: M.

- [x] SHELL-010 · Error and issue states in every flow
  One banner style and one inline error style serve every issue state in the app, and each state lives in its own flow. Every state says what happened, what still works and the one action that fixes it, and never loses anything typed. Parfocal has no offline mode, so a lost connection shows "Connection lost" under the top bar and retries by itself with a "Retry now" in the banner. The actions that would save are disabled with the reason, the current object, the chosen answer and any typed note stay on screen, and a toast confirms the pending save when the connection is back. The shell also covers session expired (IAM-021), no access, which names the project's owner and offers "Ask for access", not found and server error. The flows' own states use the same styles and are built by their flow's task: upload (a duplicate slide, storage full, a result with no slide, a source that stops answering), the New review task flow (no result set, a due date in the past, a reviewer away, a retired template, nobody picked), review (a slide that fails to load, no results, connection lost, a withdrawn task, read-only after sign-off), submit, the disagreement queue, sign-off, the evaluation report (a retired template, a failed export), the clinical report, Team, the shortcuts in Settings and connecting a model.
  Done when component tests cover the banner and the inline error, Connection lost with its retry and a kept note, session expired, no access with its request, not found and server error, and axe passes on each.
  Refs mock: states, mock: guided/connlost, mock: case/connlost, mock: signin/expired, mock: signin/noaccess, kit: issue states, doc 44.
  Size: L.

- [x] SHELL-015 · One connection banner and issue pages everywhere
  Review of SHELL-010 (error and issue states) found the shell banner only inside the global shell. Show it in guided review and the full viewer by reading `useConnection` in place of their prototype scene banners, make `holdSaveUntilBack` run the held saves on reconnect or remove it with its toast text, route the real expired and no-access cases of sign-in to the shared issue pages and retire the copies in the sign-in screens, fold the `/issue-pages` preview into the `/issue-states` dev index, and make `issue-states.spec.ts` fail when the root server error page renders.
  Done when browser tests show the banner in guided review and the full viewer, a held save runs on reconnect, sign-in shows the shared pages, and the issue states spec catches a crashed scene.
  Depends on SHELL-010.
  Size: M.

- [x] SHELL-011 · Second-monitor pop-out windows
  The minimap and the inspector can pop out into a second window that stays in sync (BroadcastChannel), using the Window Management API where available.
  Done when an E2E test with two pages confirms camera sync both ways.
  Refs doc 35, mock 7 pop-out icon.
  Size: M.

- [x] SHELL-012 · Account menu
  Opens from the user's avatar wherever the global bar shows. It holds the user's name and role, availability status (IAM-015), theme (DS-005), initials only (WL-013), settings, keyboard shortcuts (CMD-003), profile and signature (SET-010), help and what's new, and log out. Theme and initials only apply at once. Log out ends the session, keeps unsaved drafts, and is never worded like signing out a case.
  Done when component tests cover each item, axe passes, keyboard users reach every item, and E2E logs out and back in with a draft intact.
  Depends on IAM-002, IAM-015. Refs mock 1, kit W35, [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

- [x] SHELL-013 · Help and what's new
  The account menu (SHELL-012) shows "Help and what's new" disabled. Build the page it opens: short help per screen, the keyboard map link and release notes from the release versioning (FOUND-017).
  Done when the menu item opens the page, a component test covers it, and axe passes.
  Depends on SHELL-012.
  Size: S.

- [x] SHELL-014 · Lock the screen from the account menu
  The account menu (SHELL-012) shows "Lock the screen" disabled. Make it lock the session at once, the same lock IAM-021 (lock screen that returns to the same view) shows after idle, with LockCard wording for a manual lock, such as "You locked the screen", instead of "after N minutes". Unlock returns to the same view and camera.
  Done when an API test locks a session on request, a component test covers the menu item and the manual wording, and E2E locks from the menu, unlocks and finds the same camera position.
  Depends on IAM-021, SHELL-012.
  Size: S.

- [x] SHELL-016 · Signed-out and expired sessions go straight to sign-in, with a loader while the app boots
  The production smoke after the v0.4.0 deploy (run 44046440491) failed because a signed-out visitor fires about a dozen `/api/*` data calls, such as `/api/me/jobs`, `/api/projects` and `/api/me/notifications`, before reaching sign-in. A browser whose session had expired saw the lock screen with no name, reading "Not ? Log out, 's work is saved.", while every call answered 401 and `/api/me` was asked three times. The first load shows a blank dark page for several seconds before any screen. Ask `/api/me` once first and start no other data query until it answers. A 401 goes to sign-in with the return path, and the lock screen shows only for a known person whose session is locked, never after a 401. Show a loader with the product name in `index.html` until the app mounts.
  Done when a browser test signed out finds no `/api/*` call other than `/api/me`, `/api/status` and the auth routes before sign-in, a test with an expired session lands on sign-in and not the lock screen, the lock card never renders an empty name, and a test finds the boot loader in the first paint.
  Size: S.

- [x] SHELL-017 · Every screen says it is loading, and failing background calls back off
  A click-through of the local real stack on 2026-11-17 with 700 ms added to every API call, about what app.parfocal.eu answers in, found the app silent while it waits. After a sidebar click the address changes but the old screen stays up, unchanged, until all of the new screen's calls answer. The project's slides tab shows "14 slides" over an empty table for about 2 s, because the rows wait for a second round of calls. The viewer shows a black or checkerboard stage with only a small mark in the corner for 2 to 5 s before tiles or the "format cannot be opened" notice. `/api/rooms/{room}/access` answers 503 when realtime is not configured and is asked again about once a second on every screen, and `/api/slides/{id}/coverage` answering 409 is asked again too. Home greets "Welcome to Parfocal, Workspace" instead of the person's name, and the admin overview reads "0 TB stored" beside "2.2 GB used".
  Show a thin progress bar at the top and dim the old screen on every route change, give every list and table a skeleton of rows while it loads, fetch a screen's queries in parallel instead of in rounds where the data allows, label the viewer stage "Loading slide" until the first tiles or a notice show, stop asking for room access after a 503 and try again only on reconnect or after minutes with backoff, back off on the coverage 409, greet by display name with the email's local part as fallback, and show storage in the largest unit that keeps a non-zero number.
  Done when a browser test with a delayed API finds the progress bar and a skeleton on Home, My work, the project slides tab and Team before the data arrives, a test finds the viewer's loading label before the first tile, a test counts at most two room access calls in a minute after a 503, and unit tests cover the greeting fallback and the storage unit.
  Size: M.
- [x] SHELL-018 · A key event without a key no longer crashes the screen
  The production click-through on 2026-11-17 found the project's review tasks tab replaced by "Something went wrong on our side". Chrome sends keydown events without a `key` when it autofills a field, and the shortcut step read the length of that missing key.
  Ignore a key event that has no key, before any binding is matched.
  Done when a unit test feeds the shortcut step an event without a key and nothing fires or throws.
  Size: S.
- [x] SHELL-019 · An address with an unknown search value opens the screen with its default
  The production click-through on 2026-11-17 opened a project with `?tab=review-tasks` and got "Something went wrong on our side", because the route's search schema threw on a value it did not know. The 32 routes with search schemas hold 51 enums that behave the same, so any stale bookmark, old link or typo breaks a whole screen. The invite route also defaults a missing token to the prototype's `rt14-simona`.
  Make every route's search schema fall back to its default, or drop the key, when a value is unknown or malformed, with one shared helper rather than a catch on each field. Drop the invite route's demo token default, so a missing token shows the invalid invite notice.
  Done when a unit test runs every route's search schema against an unknown value for each enum key and none throws, and a browser test opens a project with an unknown tab and sees the slides tab.
  Size: S.
- [x] SHELL-020 · Screens stop repeating calls they do not need and show slide thumbnails
  The production click-through on 2026-11-17 found the viewer asking for `/api/slides/{id}/model-runs` every 5 s for as long as it is open, `/api/slides/{id}/tissue` answering 404, and the shell asking all 22 of its calls again after leaving the viewer, as if it remounted. Project cards on Home and the slide list show blank tiles, and the app never asks for a thumbnail.
  Poll model runs only while one is queued or running and stop when none is, treat a 404 tissue answer as no tissue mask and do not ask again, keep the shell mounted or its queries cached across the viewer route, and request and show slide thumbnails on Home cards and in the slide list, falling back to a neutral tile with the format name when the API has none.
  Done when a browser test counts no model-runs call in 30 s on a slide with no running run, one tissue call for a slide without a mask, no repeat of the shell's calls on leaving the viewer, and a thumbnail image on a Home card and a slide row.
  Size: M.
- [x] SHELL-021 · Home and My work tell the truth about the person and their progress
  The production click-through on 2026-11-17 found the owner named "Workspace owner", a seeded name the account adopted instead of the Zitadel profile name, so Team reads "Workspace owner (you)". The "New here?" tour card covers the Activity panel and clips it. The checklist item "Open the sample project" stays unticked after opening it. My work shows "Slide 2 of 13" beside "0 of 13 slides" and "about 3 h 28 min left" before anything is reviewed.
  Take the display name from the identity provider's profile at sign-in when the stored one is a seeded placeholder, place the tour card so it covers no panel, tick checklist items from what the person actually did, make the slide position and the reviewed count read from one source, and show no time estimate until at least one slide is reviewed.
  Done when unit tests cover the name choice and the estimate rule, and a browser test on Home finds the Activity panel unobscured with the tour card shown and the sample project item ticked after opening it.
  Size: M.
- [x] SHELL-022 · The shell uses the right icons, a status dropdown, one full screen loader and skeletons that fit each page
  The owner's review of app.parfocal.eu on 2026-11-17 found the Settings entry in the account menu and Project settings in the project menu drawn with a sun instead of a gear, the account menu's availability row toggling between Available and Away without showing which statuses exist, the slide row's "File into a case" and "Open" buttons stacked and overlapping, and screens loading with a small loader or blank space instead of the app's main loader or a skeleton of the page.
  Use a gear for every settings entry, make availability a dropdown that lists each status with its meaning, lay the slide row's actions out in one row that never overlaps, show the main reticle loader full screen when a whole page loads, and give every list, table, card grid and side panel a skeleton shaped like its content, outside the viewer stage, which VIEW-074 owns.
  Done when a guard test finds no `sun` icon on a settings entry, a browser test picks Busy from the availability dropdown, the slide row buttons do not overlap at 1280 and 1920 px wide, and a browser test with a delayed API finds a skeleton or the full screen loader on every top-level route before data arrives.
  Size: M.
- [x] SHELL-023 · A screen's explanatory notes show once and stay findable afterwards
  On 2026-11-17 the owner asked that the helper sentences printed on screens, such as "Team shows you as away, so tasks can be reassigned" and the viewer's tool hint bars, show once and then hide, and asked Fable where they should live afterwards. The viewer already shows hint bars once per tool per device (`apps/web/src/annotations/hints-once.ts`).
  Apply Fable's recommendation recorded in the log to every such note outside the settings screens, which SET-015 owns: one show-once mechanism, one place the note lives afterwards, a way to reset all hints, and warnings and irreversible actions kept always visible.
  Done when a unit test covers the seen state and the reset, and a browser test sees a note the first time, not the second time, and finds it again in its afterwards place.
  Depends on SHELL-022. Size: M.
- [x] SHELL-024 · A member can set their status to Busy
  SHELL-022 (the account menu's status dropdown) lists only Available and Away, because the API and the `memberships` availability check know only those two. The owner's review asked for every status the avatar dot can show, and the dot already draws Busy.
  Add `busy` to the availability enum, a migration that widens the memberships availability check so Busy takes no end and an optional note, the regenerated client and fake handler, and a Busy row with its meaning in the dropdown. Team and the new task form keep treating only Away as absent.
  Done when an API test sets and reads Busy and the check refuses an end on Busy, and a browser test picks Busy from the availability dropdown and sees the avatar dot turn Busy.
  Depends on SHELL-022. Size: S.
- [x] SHELL-025 · Fixes from the walk after the EU move
  A walk of app.parfocal.eu on 2026-11-17 found six faults. The Home Activity panel shows rows with no text. The Home "Start here" row prints a double separator when a part is empty. Review task progress differs between My work, its list and Team. The viewer's Result sets names are clipped. The project slides Reviews column repeats one person per task. The admin overview prints "0 TB more read in place".
  Fix each with one source of truth or by dropping empty parts, and give each fix a unit or browser test.
  Done when each of the six has a test that fails before and passes after.
  Size: M.

---

## 10 HOME · Home

The launchpad is everyone's home ([ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md), [ADR 0053](adr/0053-ai-results-review-direction.md)). The department dashboard is an idea. The feed and search-first ideas live on as the launchpad's activity, the bell and the search page.

- [x] HOME-000 · Research check
  Done when the data each variant needs is mapped to API endpoints in an ADR.
  Refs [ADR 0085](adr/0085-home-aggregate-api.md).

- [x] HOME-001 · Home API aggregates
  Resume target (task, slide, object, camera), the user's tasks with due dates, projects with a strip of slide thumbnails and review progress, the week in numbers (objects checked, share agreeing with the AI, open disagreements), what is coming up and announcements, as one `GET /api/me/home`.
  Done when API tests cover each aggregate with tenant isolation.
  Depends on HOME-000, HOME-011. Refs [ADR 0085](adr/0085-home-aggregate-api.md).

- [x] HOME-002 · Launchpad home
  A greeting with the date and what is due, then a large continue card with the slide image, the task, slide n of N, progress and the due date, with Continue and Open in the full viewer. Start something tiles with one line each (Upload, Run a model, New review task, Find an object, New project), the projects as cards with a strip of their slides and review dots, and a side column with the week in numbers, coming up and announcements. A first-week variant leads with the sample project and the getting-started checklist (ONB-006).
  Done when component tests cover each block with seeded data and E2E continues at the exact saved slide and object.
  Refs mock: home, doc 39, [ADR 0053](adr/0053-ai-results-review-direction.md).
  Size: L.

- [x] HOME-003 · Resume state
  Persist the last task, slide, camera, mode, selected object and review position per user. The home aggregate prefers the stored state when it is newer than the review activity it derives the resume target from ([ADR 0085](adr/0085-home-aggregate-api.md)).
  Done when E2E closes the browser mid-review and resumes at the same object.
  Size: M.

- [ ] HOME-004 · Idea: Variant B Department dashboard
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Today, week and month toggle. KPIs for received, AI pre-read share, median turnaround against target, STAT open, second opinions. Pipeline funnel, team load with rebalance suggestion, turnaround chart, needs-attention list.
  Done when component tests render seeded data and permission tests restrict it to lab leads and admins.
  Size: M.

- [ ] HOME-005 · Idea: Department metrics pipeline
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Turnaround, throughput and funnel computed from case and job events.
  Done when unit tests compute metrics from a seeded event log.
  Size: M.

- [ ] HOME-006 · Idea: Rebalance suggestion
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Suggest moving cases between pathologists by load and specialty. The suggestion only proposes, and a lead confirms.
  Done when unit tests cover the heuristic and E2E applies a suggestion with an audit entry.
  Size: M.

- [x] HOME-007 · Activity on the launchpad and in notifications
  Replies, mentions, new tasks, finished model runs and imports, and sign-offs, shown on the launchpad and in the notification centre, filterable by everything, mentions and jobs. Each item links to the slide, object, thread, task or job.
  Done when component tests render seeded events with each filter and the activity updates in realtime.
  Depends on COLLAB-001, NOTIF-002. Refs mock 1 scene C, [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: L.

- [x] HOME-008 · Search page
  A full search page reached from the sidebar and from the palette's "all results", with scopes (all, projects, cases, slides, object IDs, people, actions), grouped results, and an ID result that opens the slide at the object.
  Done when E2E searches `T2·C145` and part of a full path and opens the slide at the object.
  Depends on CASES-009, CMD-002. Refs mock 1 scene D, [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

- [x] HOME-009 · Announcements
  Researchers with admin rights post announcements, shown on Home with a coloured dot by kind (a new model, a slow server, a change).
  Done when component tests cover create, list and expiry.
  Depends on HOME-011. The API moved to HOME-011 by [ADR 0085](adr/0085-home-aggregate-api.md).
  Size: M.

- [x] HOME-010 · Role-based default home
  The launchpad for everyone. A reviewer's continue card and tasks come first, a researcher's projects and Start something come first, set from the role chosen at setup (ONB-004) and changeable in settings.
  Done when tests cover defaults per role and the override.
  Size: S.

- [x] HOME-011 · Announcements API
  Workspace admins post announcements with a kind (`model`, `slowdown`, `change`), a text and an optional end time, end them early, and members list the current ones newest first.
  Done when API tests cover create, list, ending early and expiry, with permission and tenant isolation tests.
  Depends on IAM-004. Split from HOME-009 by [ADR 0085](adr/0085-home-aggregate-api.md).

- [x] HOME-012 · Search text out of the page URL
  Decision 72a (search text kept out of URLs). The search page keeps the typed text in page state instead of `/search?q=...`, so names and identifiers never reach the address bar, history, logs or analytics. The scope may stay in the URL. The palette's all results row opens the page with the text carried in router state, and a reload starts with an empty box. Sharing a search waits for saved searches with their own ids.
  Done when component tests show the text never enters the URL, the palette hand-off carries the text, and the search browser spec passes with no `q` parameter.
  Depends on HOME-008.
  Size: S.

---

## 11 WL · My work

My work replaces the worklist ([ADR 0053](adr/0053-ai-results-review-direction.md)). To review lists the reviewer's tasks behind one Continue card, Assigned by me shows the researcher's tasks with progress per reviewer, and All slides is a filterable table. The worklist views, the case preview and the AI queue are ideas.

- [x] WL-000 · Research check
  Done when the My work query API and the data needs of its three tabs are captured in an ADR.
  Decided in [ADR 0082](adr/0082-my-work-query-api.md).

- [x] WL-001 · My work query API
  Tasks for me with my progress and due date, tasks I created with progress per reviewer and their status (in review, not started, disagreements, ready to sign off), and all slides I can see with project, result sets, reviews and status. Filters by project, status, result set and reviewer, and a label search. Cursor pagination. The storage filter moved to REMOTE-001 ([ADR 0082](adr/0082-my-work-query-api.md)).
  Done when API tests cover every filter and tenant isolation.

- [ ] WL-002 · Worklist sidebar (moved)
  Moved to SHELL-002, which holds the sidebar ([ADR 0053](adr/0053-ai-results-review-direction.md)).
  Size: S.

- [ ] WL-003 · Idea: AI status line
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  The segmented bar and the sentence "The AI has read 6 of 8 cases ...", with a link to the queue.
  Done when component tests cover every AI state mix.
  Size: S.

- [ ] WL-004 · Idea: AI cell and dot semantics
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Dot colours and one-sentence AI result per case. Red means tumor flagged, green nothing flagged, blue reading, amber decision needed, grey no model applies. Progress bar while running.
  Done when unit tests map every case AI state to its dot and sentence.
  Refs mock 2 caption.
  Size: S.

- [x] WL-005 · To review tab
  One Continue card for the task in progress with the slide image, progress and time left, then each of my tasks with its project, scope, due date, blinding, my progress and a status tag, with Continue or Start. A side column shows mentions and replies. Opening the next slide is one action.
  Done when component tests cover a task in progress, a new task and a finished one, and E2E continues from My work into guided review at the next object.
  Refs mock: worklist/review.
  Size: M.

- [x] WL-006 · Keyboard navigation in the worklist
  Arrow keys and J and K move the selection in each tab, Enter opens the task or slide and Esc clears the selection.
  Done when E2E drives the whole list by keyboard.
  Size: S.

- [ ] WL-007 · Idea: Case preview on demand
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Selecting a case shows a preview next to the list without leaving it: the slide with the AI map faintly over it, the AI result and how sure it is, the case's slides, specimen, clinical note, due time, status and who else is on the case, and open lab work (BOARD-001). From the preview the user can open the case, reassign it (BOARD-007) and open its ticket on the board. The preview never shows until asked for, the list stays usable while it is open, and whether it opens on select is remembered per user.
  Done when component tests cover a ready, a running and a not-run case, E2E selects by keyboard and opens by Enter, and the remembered choice survives a reload.
  Refs mock 2 scene "A with B's preview open", [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

- [ ] WL-008 · View C Status board (dropped)
  Dropped. The status board is a page of its own, see the BOARD epic ([ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md)).
  Size: S.

- [ ] WL-009 · Idea: View D Day plan
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Timeline 9:00 to 16:00 with a now line, cases placed by due time and estimated reading time, fixed commitments, unscheduled list, re-plan.
  Done when unit tests cover the estimate (slide count, specimen, AI pre-read) and the placement algorithm.
  Size: M.

- [ ] WL-010 · Idea: Reading-time estimate model
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A simple estimate from slide count, specimen type and AI result, calibrated later from task timing (EXP-006).
  Done when unit tests cover the formula and it is versioned.
  Size: S.

- [ ] WL-011 · Idea: View E Slide grid
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Card per case with thumbnail and faint AI map, progress ring and time left while running.
  Done when component tests cover ready, running and queued cards.
  Size: S.

- [ ] WL-012 · Idea: View switcher and persistence
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  List, day and grid views and the case preview on demand, remembered per user, overridden by experiment assignment when one is active.
  Done when tests cover persistence and experiment override.
  Size: M.

- [x] WL-013 · Hide names
  Swap names for initials across the app for screen sharing and teaching.
  Read `useShell((s) => s.initialsOnly)` from the shell store, which the account menu already sets (SHELL-012).
  Done when E2E confirms no full name appears anywhere in the DOM with the toggle on.
  Size: M.

- [ ] WL-014 · Idea: AI queue panel
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. The jobs tray (JOBS-003) replaces it.
  Jobs per slide in run order, stage pills (scan, tissue, tumor map, cells), ETA, throughput sparkline, held job with run anyway or skip AI, pause queue, run STAT first.
  Done when component tests cover every job state and action shown in the mock 2 queue scene, and API tests cover each action with permissions.
  Depends on AIP-010.
  Size: M.

- [ ] WL-015 · Idea: Star and assign
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Star a case, and assign it to yourself from the list. Reassigning to someone else goes through the picker in BOARD-007.
  Done when API and E2E tests cover each action with audit entries.
  Size: M.

- [x] WL-016 · Realtime worklist updates
  New tasks, reviewer progress, finished jobs and status changes update without reload.
  Done when E2E with two sessions shows an update within 2 s.
  Depends on COLLAB-001.
  Size: M.

- [x] WL-017 · Filter popover
  Project, status, result set and reviewer, for the All slides tab, kept in the URL. Storage joins with REMOTE-001 ([ADR 0082](adr/0082-my-work-query-api.md)).
  Done when component tests cover combined filters and URL persistence.
  Size: S.

- [x] WL-018 · Assigned by me tab
  The researcher's tasks as a table with the result set, each reviewer as avatar and name with a progress bar, the due date, a status tag and one action by status: Nudge, Resolve for disagreements or Sign off when ready. A more menu reassigns slides, changes the due date or adds a reviewer (TASK-007).
  Done when component tests cover each status and its action, and E2E nudges a reviewer and opens the disagreement queue.
  Depends on WL-001, TASK-007. Refs mock: worklist/assigned.
  Size: M.

- [x] WL-021 · Assigned by me lists the tasks of projects you own
  The Assigned by me tab lists every open task in a project the person owns, like Team, instead of only the tasks they created (owner's answer to decision 143, which tasks the tab lists), so Reassign slides always finds the task.
  Done when an API test shows a task leaving the tab of a person who no longer owns its project and joining the new owner's tab.
  Depends on WL-018. Size: S.

- [x] WL-019 · All slides tab
  Every slide the person can see, with project and case, result sets, reviews by person and status, a search that filters as you type and the filters of WL-017. A row opens the slide.
  Done when component tests cover the filters and the search, and the table virtualises 10,000 rows.
  Depends on WL-001, WL-017. Refs mock: worklist/all.
  Size: M.

- [x] WL-020 · The API announces worklist changes
  WL-016 refreshes My work and Home when the `user:<id>` realtime room announces `worklist.changed`, but the API never publishes it, so only fake mode updates live. Publish it after a new task, reviewer progress, a finished job and a status change, to every user the change touches, with ids only and no names.
  Done when API tests show each of the four changes publishes to the right user rooms with an ids-only payload, and a failed publish does not fail the request.
  Depends on WL-016.
  Size: S.

---

## 12 CASE · Slide view

The case view becomes the slide view ([ADR 0053](adr/0053-ai-results-review-direction.md)). The inspector has Objects, Layers, Comments and Opinion tabs (CASE-014). Sentinel-node staging is a project analysis template (PROJ-005), so the staging tasks here and in REVIEW apply only in projects that turn it on.

- [x] CASE-000 · Research check
  Done when the case view state model (slide, workspace, inspector tab, area, review position) is captured in an ADR.
  Size: S.

- [x] CASE-001 · Case loader
  Load the project, the optional case, the slides, their result sets, the review task and the person's decisions, and open the slide fitted. Patient fields load only in clinical projects.
  Done when E2E opens a slide from My work and from the project page and the slide is fitted within the TEST-006 budget.
  Size: M.

- [x] CASE-002 · Slides popover
  The top bar's slide button opens the case's slides with thumbnail, case, block and stain, the number of result sets, review progress and processing progress. Q and E step through slides. Every other slide has a "Side by side" button (CMP-007), and the footer has "Compare slides" and "Add slides" (INGEST-021). The permanent tray is an optional pinned strip in settings, off by default.
  Done when tests cover switching from the popover and by key, switching preserves per-slide camera, and the pinned strip setting works.
  Refs mock 5, kit W33, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

- [x] CASE-003 · Per-slide view memory
  Each slide remembers its camera while the case is open.
  Done when tests switch slides and come back to the same view.
  Size: S.

- [x] CASE-004 · AI state: pre-read ready
  Heat overlay and area outlines with numbered badges. The panel leads with the staging question for a sentinel node: "Metastasis likely, largest about 7.7 mm", a chip "Macro if confirmed", and a size scale with the 0.2 and 2 mm lines (REVIEW-004). The area list is largest first with size and category per row. The footer says "Start with area 1". Once the largest area is confirmed and measured the hero reads "Macrometastasis, 8.0 mm, settled" with the suggested pN stage, the smaller rows say they cannot change the category, and the footer offers submit.
  Done when component tests cover the content and behaviour of the mock 5 "Large deposit found" scene in both the open and the settled state.
  Refs kit W2, doc 36, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Only in projects with the sentinel node staging template (PROJ-005).
  Size: M.

- [x] CASE-005 · AI state: still running
  The map fills in as computed, with a dashed line where the AI has reached. Stage progress card. Areas appear as found, with placeholders. The view never moves.
  Done when E2E with a simulated job stream shows areas appearing and zero layout shift.
  Refs kit W18.
  Size: M.

- [x] CASE-006 · AI state: no tumor flagged
  "Needs review" chip (never "negative"), systematic scan path at 10× in reading order, coverage bar, start systematic scan.
  Done when tests confirm the path covers the tissue mask and the scan advances one field per step.
  Refs kit W19.
  Size: M.

- [x] CASE-016 · Systematic scan on the real tissue mask
  CASE-006 (AI state: no tumor flagged) steps a 10x field through a tissue mask traced from the mock `overview.jpg` on a 50 pixel grid (apps/web/src/screens/review/tissue-mask.ts). Serve the slide's real tissue mask from the API (VIEW-049 delivers the tissue box) and size the 10x field from the real viewport.
  Done when a browser test on a real slide steps the scan with ] and reaches full coverage of the stored mask.
  Depends on CASE-006, VIEW-049.
  Size: S.

- [x] CASE-017 · Remember a slide's camera across visits
  A slide reopened later on the same device starts where the person left it, as the owner chose on 2026-11-04 ([a slide's camera remembered on the device across visits](adr/0229-slide-camera-remembered-per-device.md)). The per-slide memory of CASE-003 moves into `localStorage` under `parfocal.slide-cameras`, keyed by the user's opaque id and the slide id, written when the camera rests, read when a link is built and when a slide opens with no camera in its URL and no object. Entries older than 30 days are dropped, at most 200 slides are kept per user, and sign out keeps them. The cookie and storage policy gains the row.
  Done when unit tests cover the camera order, the expiry, the cap and two users on one device, the device storage test passes with the new key, and a browser test reloads the app and opens a slide at its remembered view.
  Depends on CASE-003.
  Size: S.

- [x] CASE-007 · Systematic scan mode
  Step field by field along the serpentine path with a key, marking seen tissue.
  Done when E2E completes a scan on a small slide and coverage reaches 100%.
  Size: M.

- [ ] CASE-008 · Idea: AI state: model not validated
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. It depends on per-specimen validation, which is an idea.
  Warning bar, areas shown for reference only, no tumor share result, amber chip.
  Done when component tests cover the state and the report draft notes it.
  Depends on AIP-005.
  Size: M.

- [x] CASE-009 · Viewed ring
  Share of tissue seen at 10× or more, in the top bar, opens peek on click.
  Done when tests check it against the coverage raster.
  Size: S.

- [x] CASE-010 · Patient banner
  Only in clinical projects (PROJ-002). A lab-locked setting that keeps name, sex, age and record number visible on every case screen.
  Done when tests cover the setting and initials mode.
  Size: S.

- [x] CASE-011 · Case header details
  Project, case, specimen, blocks, the task and its researcher, and in clinical projects the clinical note, in the slide picker's details (SHELL-003).
  Done when component tests cover each field and missing data.
  Size: S.

- [ ] CASE-012 · Idea: Case state transitions (dropped)
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Review tasks carry the slide pipeline (TASK-002), and ADAPT-007 reverts the case state machine.
  Scanned, AI reading, to review, waiting on others, draft report, signed, amended.
  Done when unit tests cover the state machine and every transition is audited.
  Size: M.

- [x] CASE-013 · AI state: only a small cluster
  When the largest area sits near 0.2 mm, the hero says both its size and its tumor cell count decide between isolated tumor cells and a micrometastasis, and lists the steps still open (confirm, measure, count cells).
  Done when component tests cover the content and behaviour of the mock 5 "Only a small cluster" scene and the step list follows the staging state.
  Depends on REVIEW-003. Refs doc 36, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Only in projects with the sentinel node staging template (PROJ-005).
  Size: M.

- [x] CASE-014 · Inspector with Objects, Layers, Comments and Opinion
  Four tabs with counts. Objects lists the object IDs with their decisions and, with the staging template, the staging hero and area list. Layers holds the result sets and their styles (VIZ-001). Comments lists the threads by ID (COLLAB-005). Opinion holds the form (GUIDE-007). The template line names the project's analysis template.
  Done when component tests cover each tab with seeded data, the counts follow changes, and a project without a template shows no staging.
  Depends on CASE-001, OBJ-001, GUIDE-001. Refs mock: case, mock: layers, doc 37 "Viewer".
  Size: M.

- [x] CASE-015 · Progress ring in the slide top bar
  One ring split by decision colour (agree, disagree, not sure, open) with this slide's percentage. Clicking it opens a popover with the task, slide n of N, the due date, time left and a button for the next slide.
  Done when component tests cover an empty, a partial and a finished slide, and E2E opens the next slide from the popover.
  Depends on DS-019, TASK-003. Refs doc 38 answer 3, mock: case.
  Size: S.

---

## 13 NAV · Navigation aids

- [x] NAV-000 · Research check
  Done when the minimap state machine and placement algorithm are written as an ADR from kit and mock specs.
  Size: S.

- [x] NAV-001 · Magnification bar
  Presets 1.25×, 2.5×, 5×, 10×, 20×, 40× with Alt+1 to Alt+6, nearest preset highlighted, option to label as zoom percent. Folded by default to a chip with the magnification and the scale bar, opening to the presets, readout and brightness on hover and focus, while Alt plus a number is held, for 2 s after a zoom and while the brightness popover is open. Brightness shows when folded only if it is not 100%. No animation under reduced motion. Overlays that keep clear of the bar use its current size ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)).
  Done when tests cover preset jumps, highlighting at intermediate zooms, each way the chip opens and folds back, and the blocked area in both states.
  Refs mock §2.6.
  Size: M.

- [x] NAV-002 · Scale bar and readout
  Nice values from 10 µm to 5 mm, mm at 1000 µm and above, readout with objective and microns per pixel, "digital" above the scan objective.
  Done when unit tests cover the scale bar choice at every zoom.
  Size: S.

- [x] NAV-003 · Slide brightness dial
  Popover with slider from 20 to 140%, Alt+Up, Alt+Down, Alt+0 reset. Affects the slide only, never the UI or overlays. Remembered per device. Accent colour when not 100%.
  Done when golden tests confirm only slide pixels change and overlays keep their colour.
  Refs mock §2.7, kit D11.
  Size: M.

- [x] NAV-004 · Area list and go to area
  Areas sorted by size with real dimensions and category (macro, micro, ITC size), G then n flies to area n, `[` and `]` go to previous and next. Each row says its role: "Largest, sets the category" for the lead area and, once the category is settled, "Can't change the category" for the others.
  Done when E2E flies to each area and marks it visited at 10× or more.
  Size: M.

- [x] NAV-005 · Edge cues
  Pills at the screen edge pointing to off-screen areas with their distance, clickable to fly there.
  Done when unit tests cover cue placement and distance, and E2E clicks a cue.
  Refs mock §2.8, NaviPath evidence.
  Size: M.

- [x] NAV-006 · Smart minimap state machine
  States hidden, reading, area, locator, travel, faded and peek, with the transitions from the kit spec (hidden while more than half the tissue is on screen, area mapping from 20×, locator in focus review, travel on `]` or G+n from any visible mode, as the owner chose on 2026-11-04, faded within 40 px of the pointer).
  Read the minimap setting through `shownMinimap` in packages/ui/src/lib/minimap-box.ts (NAV-009).
  Done when model-based tests drive every transition.
  Refs kit Interaction spec, mock 7. Built on STACK-005 state machine choice. [ADR 0185](adr/0185-smart-minimap-state-machine-and-placement.md) has the states, edges, weights and the gaps to close.
  Size: M.

- [x] NAV-007 · Minimap placement scoring
  Score each corner by preference plus weighted hot points under it (tumor edge, measurement, current cell, doubtful cells, proposals, pins) plus blocks for chrome. The lowest score wins, ties go to bottom right. Move with a 300 ms ease, never while panning. The kit gives no weights for an open thread, the floating cells panel, proposals and pins, so this task picks them and records them in [ADR 0185](adr/0185-smart-minimap-state-machine-and-placement.md), as the owner agreed on 2026-11-04.
  Done when unit tests reproduce the mock's placement decisions for each scene.
  Refs mock 7 placement algorithm. [ADR 0185](adr/0185-smart-minimap-state-machine-and-placement.md) has the states, edges, weights and the gaps to close.
  Size: M.

- [x] NAV-008 · Minimap content
  Seen trail, area outlines with badges, viewport rectangle (crosshair below 8 px), cell dots in area mode, header and footer text. The map is a button: a click opens the whole-slide peek (NAV-010), with a corner "open" hint and a hover ring. Dragging the viewport rectangle still moves the view.
  Done when golden tests cover reading, area and travel modes and E2E opens the peek by clicking the map.
  Refs [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md). [ADR 0185](adr/0185-smart-minimap-state-machine-and-placement.md) has the states, edges, weights and the gaps to close.
  Size: M.

- [x] NAV-009 · Minimap settings
  When useful, always, never. The settings catalogue still says corner or hidden, and the help text must match the half of the tissue rule, see [ADR 0185](adr/0185-smart-minimap-state-machine-and-placement.md).
  Done when tests cover each mode.
  Size: S.

- [x] NAV-010 · Whole-slide peek
  Hold Z for the whole slide over a dimmed case and release to return. A tap under 350 ms keeps it open until Z, Esc or a click. It also opens from the viewed ring and from a click on the minimap. Click a place to go there. Seen trail, AI areas, checked ticks, you-are-here box, and a "return" hint while latched.
  Done when E2E covers hold, tap-to-latch, opening from the ring and the minimap, click-to-go and release.
  Superseded behaviour: the earlier "tap toggles the last two magnifications" is dropped, see [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Refs mock 17, kit W12.
  Size: M.

- [x] NAV-011 · Travel animation and route line
  Camera flight with a route line to the target, skip with `]` again.
  Done when tests confirm a new key press cancels the flight at its current position.
  Size: M.

- [x] NAV-012 · Zoom to selection
  ⇧F zooms to the selected shape or area. Shift+1 to Shift+4 stay the display presets, as the owner kept on 2026-11-04, and people can rebind it (CMD-006).
  Done when a test confirms the selection is fitted with margin.
  Size: S.

- [x] NAV-013 · Feed the selection to zoom to selection
  NAV-012 (zoom to selection) added the `zoomsel` action and `engine.flyToSelection`, but the live slide stage passes no selection, so the key does nothing there. Feed the selected shapes, or the focused AI area, into `useViewerKeys` once a select tool or area focus reaches the live stage.
  Done when a browser test selects a shape on the live stage, presses the key and the camera fits it with the 48 px margin.
  Depends on NAV-012, ANN-004.
  Size: S.

- [x] NAV-014 · Area navigation in the engine viewer
  NAV-004 (area list and go to area) built the list, G then n, [ and ], row clicks and visited marks on the prototype full viewer. On the live route the area keys do not reach the engine. Fly to each area's bounds through the engine, which records view history itself, and mark visits from the engine's magnification.
  Done when a browser test on a real slide steps through the areas with ] and [, marks one visited past 10x and goes back with Alt+Left.
  Depends on NAV-004.
  Size: S.

- [x] NAV-015 · Real area bounds and the area list on the live route
  NAV-014 (area navigation in the engine viewer) flies to areas from three dev-only bounds in apps/web/src/viewer/slide-areas.ts, shown only under the fake API, and the live route has no area list panel. Serve each slide's area bounds from its result objects through the API, feed SlideStage from them and show the NAV-004 area list on the live route.
  Done when API tests return area bounds for a slide with isolation, and a browser test on a real slide picks an area from the list and steps with ] from it.
  Depends on NAV-014.
  Size: M.

- [x] NAV-016 · Minimap weights in every scene
  NAV-007 named the minimap weights and tests them on hand-built hot points, but no scene feeds the open thread or the floating cells panel as blocks, and only `ViewerMinimap` holds its corner while panning. Feed every scene's hot points and blocks from the screen state, and hold the corner while panning in the navigator, annotate and focus views too.
  Done when unit tests build each mock scene's hot points from the scene code and reproduce the mock's placement, and a browser test pans and sees the corner stay.
  Depends on NAV-007.
  Size: S.

---

## 14 REVIEW · Review workspace

Cell findings and node staging run in the Objects tab of the slide view (CASE-014). Decisions on whole objects come from GUIDE-001 and use K, X and U in both modes ([ADR 0053](adr/0053-ai-results-review-direction.md)). Node staging applies only with the sentinel node template (PROJ-005).

- [x] REVIEW-000 · Research check
  Re-read docs 28 and 33 and confirm the confidence rules below still hold for the typer chosen in AINUC.
  Done when an ADR lists the display rules and their evidence.
  Size: S.

- [x] REVIEW-001 · Review rail
  Five tools: select V, hand H, ruler L, comment C, smart select S (routes to Annotate).
  Done when component tests cover each tool and routing.
  Size: S.

- [x] REVIEW-002 · Findings tab layout
  Two layouts, chosen by the specimen. Cell findings, the default: the panel shows only what is selected. With nothing selected, one number line (REVIEW-005) for the slide and the zones where the AI is unsure (REVIEW-018), most unsure first, then the scattered unsure cells, a drawn outline and the "Changed after your corrections" zone when they exist. A zone opens to its number line and a gallery of its unsure cells (REVIEW-007). A selected cell shows its crop, the AI call and the zone's cells as small tiles, with the type bar on the slide (REVIEW-019). Extras such as the track record are collapsed rows, and hovering a zone or cell on the slide shows its numbers. Node staging, for sentinel nodes: per area, a header that states the area's role (the largest "sets the category", a smaller one "can't change the category"), the size scale, then three steps in order: 1 is it tumor (REVIEW-016), 2 how big is it (MEAS-006), 3 how many tumor cells, only for a cluster near 0.2 mm (REVIEW-008). Model warning bar on top when needed in both layouts.
  Refs doc 36, mock 6, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md), [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Done when component tests cover what the panel shows and does in every situation of mock 6 (nothing selected, zone, cell, outline, after learning, node staging).
  Size: L.

- [x] REVIEW-003 · Staging computation API
  Per node, the lead area (the largest not ruled out), its size (the measurement when there is one, else the AI size with its evaluated range), its category (over 2 mm macro, over 0.2 mm or more than 200 cells micro, else ITC), whether it needs a cell count (size at or under 0.2 mm), the suggested pN stage with the (sn) suffix, and the state open, so far or settled. Settled means the lead area is confirmed tumor, measured, and its count range is under 200 when a count is needed. The count range reuses doc 33's expected-mistakes method.
  Done when unit tests cover each category boundary, a lead area ruled out (the next largest takes over), the count rule and an area that could still outrank the lead.
  Refs doc 33, doc 36, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md), [ADR 0086](adr/0086-node-staging-rules.md). The validation fixture property moved to REVIEW-020.

- [x] REVIEW-004 · Staging hero and size scale
  Plain-words heading, chip, sub-line and a log size scale from 0.05 to 20 mm with ITC, micro and macro zones, a dot per area, and the current area's range band and numbered point. For a cluster, a count bar with the 200-cell line.
  Done when component tests cover every state and a unit test checks the scale geometry at the 0.2 and 2 mm lines.
  Refs [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

- [x] REVIEW-005 · Number line
  One line with the tumor share and its likely range for the slide, the open zone or a drawn outline. Opening it shows counts per class, each bar split into cells the AI is sure about (solid) and unsure cells (hatched in the unsure token), a total row split into checked by you, sure and unsure, and the cutoff result chip from REVIEW-017 when the lab sets a cutoff. Every answer moves cells from unsure to checked at once.
  Done when component tests render seeded counts in each state and a unit test checks that the parts add up to the total.
  Refs mock 6, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] REVIEW-006 · Cells to check selection
  Per zone (REVIEW-018), contested-first order (tumor probability nearest 50%), excluding reviewed cells. Every cell is walked, not only the unsure ones ([ADR 0194](adr/0194-confidence-display-rules-and-evidence.md), confidence display rules). Zones are ranked by unsure cells, and the cells outside every zone come last. Built in `packages/ui/src/lib/cells-to-check.ts`.
  Done when unit tests confirm ordering within and across zones on a seeded result.
  Refs doc 33, mock 6, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: S.

- [x] REVIEW-007 · Cells gallery in the zone view
  The open zone's unsure cells as tiles in the findings panel, each marked on the slide. Click a tile or a cell on the slide to select it, J for the next unsure cell, "Rest look right" (Shift+K) keeps every remaining call in the zone. There is no separate gallery screen, mock 9 opens a zone in findings.
  Done when E2E checks a zone by mouse and by keyboard and every decision is persisted.
  Refs mock 6, mock 9, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] REVIEW-008 · Settled rule
  For a small cluster, the tumor cell count settles when its range can no longer cross 200. Chip moves from open to settled with a toast "You can stop here". The same rule drives REVIEW-017 for cellularity cases.
  Done when unit tests cover the rule and E2E sees the toast after the expected number of decisions.
  Size: M.

- [x] REVIEW-009 · Focus mode for one cell
  Enter on a selected cell zooms in with every other cell faded and zone outlines hidden. The type bar, keys and arrow jumps are the same as in findings (REVIEW-019). Enter or Esc goes back. Minimap shrinks to the locator.
  Done when E2E reviews a zone by keyboard only in focus mode and the bar never covers the cell.
  Refs mock 10, kit W5, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] REVIEW-010 · Review decisions API
  Keep, retype, not a cell, skip, with reviewer, time, AI call and confidence at decision time. Reviewed shapes are never re-typed by a model afterwards.
  Done when API tests cover each decision and the "never re-typed" rule.
  Refs doc 22.
  Decisions are stored per reviewer in the reviewed layer (RSET-007).
  Size: M.

- [x] REVIEW-011 · AI wording modes
  Plain words (default), percent, frequency, with the validated phrases "tumor", "probably tumor", "tumor or immune".
  Done when unit tests map calibrated probabilities to phrases with the four band thresholds of [ADR 0194](adr/0194-confidence-display-rules-and-evidence.md) (confidence display rules), read per typer.
  Size: S.

- [x] REVIEW-012 · Outline display modes
  Fade (default, opacity from calibrated probability), mark unsure, bands, with the formulas from the mock. Unsure marks and zone outlines are neutral, white dashes with a dark casing, never a hue, because every hue sits near a class colour for some colour-vision deficiency.
  Done when golden tests cover each mode.
  Refs mock §2.4, doc 33, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] REVIEW-013 · Track record by confidence band
  Per user and typer, the share of calls kept per band, persisted server-side. An overall figure is shown only when every band that matters has enough checks.
  Done when unit tests cover the band split and the threshold for showing an overall figure.
  Refs doc 33.
  Size: M.

- [x] REVIEW-014 · Model warnings
  Typer under 70% on its own test set, uncalibrated, out of distribution (confident share far below the test set's), not validated for this specimen.
  Done when unit tests trigger each warning from model metadata and slide statistics.
  Refs docs 28, 29.
  Size: S.

- [x] REVIEW-015 · Paged results keep confidence
  The cells gallery and fade work on paged whole-slide results because the chunk schema carries probabilities.
  Done when E2E reviews cells on a 1M-nucleus paged result.
  Depends on AINUC-003.
  Size: M.

- [x] REVIEW-016 · Your call on an area
  Tumor, Not tumor or Unsure per area, with Enter for Tumor. The call is the decision on the area's ID (GUIDE-001), ticks the area in the list and moves the progress bar. Unsure keeps the area open and lists it before submit. Marking the lead area Not tumor hands the category to the next largest.
  Done when component tests cover the three calls and toggling off, and API tests persist the call with the reviewer and time and write it to the audit log.
  Refs kit W3, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

- [x] REVIEW-017 · Tumor share result for cellularity cases
  The doc 33 result (tumor share against a cutoff, range, firm, open, settled) for specimen types where the lab asks for tumor cellularity, for example a block chosen for molecular testing. Off for sentinel nodes, set per specimen type in lab settings. Shown as the result chip in the number line (REVIEW-005), worded "Above 20% whatever the unsure cells are" or "Could be either side of 20%, check the unsure cells".
  Done when unit tests reproduce doc 33's examples and a test confirms the result is hidden for a sentinel node case.
  Refs doc 33, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md), [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] REVIEW-018 · Zones where the AI is unsure
  From the whole-slide cells: a grid of 128 px squares at level 0 (about 31 µm), the share of unsure nuclei per square as in POC `uncertaintyField`, squares with at least 3 nuclei and at least 30% unsure joined edge to edge, zones with fewer than 4 unsure cells dropped. Each zone keeps its cells, its unsure cells and a soft outline, and is named by the most common pair of top-two types among its unsure cells, such as "Tumor or immune", or "Models disagree" or "Possibly not cells" when those flags dominate (wording reviewed in [ADR 0194](adr/0194-confidence-display-rules-and-evidence.md)). No other description is generated. Recomputed after corrections and after the learner re-checks the slide. Thresholds are settings until AINUC results on whole slides confirm them.
  Done when unit tests on a seeded grid cover joining, dropping, naming and ranking, and a test on the mock's 929 nuclei gives two zones of 26 and 24 unsure cells and 31 scattered ones.
  Depends on AINUC-003. Refs POC [`src/segment/confidence.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/segment/confidence.ts), mock 6, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] REVIEW-019 · Type bar next to the cell and arrow jumps
  A bar beside the selected cell with Keep, Tumor, Stroma, Immune, Other and Not a cell, each with its key in a keycap (K, 1 to 4, X), placed below or above the cell so it never covers it, and the only place the type buttons appear. Each type names what it covers on hover, with the wording reviewed in [ADR 0194](adr/0194-confidence-display-rules-and-evidence.md): Tumor is neoplastic cells, mitoses included, Stroma is fibroblasts, endothelial and smooth muscle cells, Immune is lymphocytes, plasma cells, histiocytes, neutrophils and eosinophils, Other is benign epithelium, necrotic and apoptotic cells and any other cell, and Not a cell is debris, pigment, red blood cells, folds or blur. Clicking any cell on the slide selects it. While a cell is selected the arrow keys jump to the nearest unsure cell in that direction (within a cone, undecided cells first, across zones), Shift+arrows pan, J and Shift+J step through the zone, Esc goes back to the zone and then to the list.
  Done when E2E answers cells with the mouse only and with the keyboard only, and unit tests cover the direction search and its edge cases (no cell that way, cells already decided).
  Refs mock 6, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: L.

- [x] REVIEW-020 · Firm staging answers on a validation set
  Run the node staging of REVIEW-003 on labelled small clusters and confirm that a firm count (its range cannot cross 200) is never on the wrong side of the pathologist's count, as POC doc 33 found for the tumor share on PanNuke.
  Done when a result file records the clusters, the firm share and every wrong firm answer, and a test replays the fixture.
  Depends on REVIEW-003, AINUC-012. Split from REVIEW-003 by [ADR 0086](adr/0086-node-staging-rules.md).
  Size: M.

- [x] REVIEW-021 · Comment tool pins a thread on click
  REVIEW-001 (review rail) routes the Comment tool (C) to the comments tab, but clicking the slide in comment mode does not pin a new thread there yet.
  Done when a test clicks the slide in comment mode and a new thread opens pinned at that point, and Esc leaves comment mode without a thread.
  Depends on REVIEW-001.
  Size: S.

- [x] REVIEW-022 · AI wording on screen with a frequency option
  REVIEW-011 (AI wording modes) added `confidence-words.ts` with plain, percent and frequency modes, but nothing on screen uses it, and the personal setting `confidence_wording` (words, numbers, colour, hidden) has no frequency option.
  Done when the inspector and the gallery tile read their AI wording through the module, the setting offers frequency, and component tests cover each mode and the percent fallback for an uncalibrated typer.
  Depends on REVIEW-011.
  Size: S.

- [x] REVIEW-023 · Model warnings in the inspector
  REVIEW-014 (model warnings) added `modelWarnings` and `slideStatistics` in packages/ui lib/model-warnings.ts, but nothing shows them. Show them in the inspector's Model warnings block (the mock's `blkWarn` toggle).
  Done when component tests cover no warning, one and several, and the block's toggle.
  Depends on REVIEW-014.
  Size: S.

- [x] REVIEW-024 · Model warnings on the full viewer
  REVIEW-023 (model warnings in the inspector) built `ModelWarningsBlock`, but no screen has the typer metadata (calibration, test set accuracy and shares, validated sites) or the personal `model_warnings` setting to pass in. Add the metadata to the fake result set and the API contract, call `slideStatistics` on the slide's cells, and put the block under AiSays in full-viewer.tsx, gated by `model_warnings`.
  Give the fake typers calibration evidence too, because without it the Word confidence preset (preset 3 on task RT-14) falls back to percent since REVIEW-022.
  Done when a component test shows the block on a slide whose typer trips a rule and hides it when the setting is off.
  Depends on REVIEW-023.
  Size: S.

- [x] REVIEW-025 · Fake keeps posted threads
  REVIEW-021 (comment pin) posts a pinned thread through `useCreateThread`, but the api-client fake has no POST threads override, so a posted thread comes back as random mock data and never appears in the fake list.
  Done when an api-client fake test posts a thread with a point anchor and lists it back, and the comment pin E2E sees the new thread in the Comments tab.
  Depends on REVIEW-021.
  Size: S.

- [x] REVIEW-026 · Confidence wording in Settings and guided review
  REVIEW-022 (AI wording on screen) added frequency to the personal setting `confidence_wording` and the `aiWording` helper, but the Settings screen has no row for the setting, and guided review reads the task's display preset instead of it.
  Done when Settings shows the row with all four values, guided review follows the setting when the task does not lock a preset, and component tests cover both.
  Depends on REVIEW-022.
  Size: S.

- [x] REVIEW-027 · Outline modes in the review viewer
  REVIEW-012 (outline display modes) added fade, mark unsure and bands as overlay data in `packages/viewer-engine/src/overlay/outline-modes.ts` with golden tests, but nothing in the web app calls `outlineModeOverlays`. Connect the Settings and developer confidence mode to it in the review viewer.
  Done when a browser test on a real slide switches each mode and the overlay changes, and the setting is remembered.
  Depends on REVIEW-012.
  Size: S.

- [x] REVIEW-028 · Node staging on for sentinel tasks
  REVIEW-016 built the area calls, but `nodeStaging` is a fixed false in `review-data.ts` because no API signal says a task uses the sentinel node template. Expose the task's analysis template in the review task API, turn the node staging layout on from it, show the lead area in the area list, and list unsure areas before submit with the helpers `leadAreaId` and `unsureAreaIds`.
  Done when an API test returns the template on a sentinel task, and a browser test on a sentinel task makes all three calls, sees the category hand over when the lead area is Not tumor, and sees unsure areas listed before submit.
  Depends on REVIEW-016.
  Size: M.

- [x] REVIEW-029 · Send the shown AI call with cell decisions
  REVIEW-010 stores the AI class and confidence a reviewer saw with each cell decision, reported by the client, and REVIEW-013's track record reads it, but the web client does not send `ai_class_id` and `ai_score` with cell decisions yet, so live track records stay empty. Send the class and score the screen showed with every cell decision and skip.
  Done when a browser test makes a cell decision and an API read shows its AI class and score, and the track record of that reviewer counts it in the right band.
  Depends on REVIEW-010, REVIEW-013.
  Size: S.

- [x] REVIEW-030 · The review screen reads paged results
  REVIEW-015 made every page of a paged result keep its cell probabilities, and the engine's paged cell reader handles one million cells, but the web review screen still reads a flat object list. Read cells through the paged reader in the full viewer, the zone gallery and focus mode, so the fade, unsure zones and decisions work on whole-slide results.
  Done when a browser test reviews cells on a paged result of at least 100,000 synthetic cells in the full viewer, with the fade, a zone and a saved decision.
  Depends on REVIEW-015.
  Size: M.

- [x] REVIEW-031 · Unsure zones follow the camera on paged results
  REVIEW-030 reads paged cells in the review screens, but the zone and jump set is the 1,200 least-sure cells of one field at the slide centre, so zones and arrow jumps miss the rest of a whole slide. Load the unsure working set for the field in view as the camera moves, keep decided cells across fields, and let the zone list cover the whole slide from a server-side or chunked unsure index.
  Done when a browser test on a paged result of at least 250,000 cells pans to a far field, sees its zone and jumps between cells there, and finds a decision made in the first field still shown.
  Depends on REVIEW-030.
  Size: M.

---

## 15 ANN · Annotate workspace

- [x] ANN-000 · Research check
  Compare current tooling conventions (QuPath, CVAT, Figma, the SAM-based QuPath extension) with the kit key map and confirm the geometry library choice for the client (for example earcut, clipper2, turf).
  Done when an ADR exists.
  Size: S.

- [x] ANN-001 · Annotation document model in the client
  Shapes (polygon, freehand, rectangle, ellipse, point marker, ruler, arrow, text, brush region), class, group, provenance (human, model name and version), review state, comments link. Editable shapes separate from columnar model runs.
  Done when unit tests cover create, update, delete and promotion of a run piece to a shape.
  Refs [`poc/src/annotations/document.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/annotations/document.ts), `runs.ts`, doc 11.
  Size: M.

- [x] ANN-002 · Annotate rail with five families
  Navigate (V, H), AI (S, U), draw (P, Shift+P, R, O, M), note (L, Shift+L, T, C), paint (B).
  Holding Space pans in any tool ([ADR 0197](adr/0197-annotate-key-map-check-and-client-geometry-libraries.md), the key map check).
  Done when component tests cover every tool and its key from the registry.
  Refs mock §2.2.
  Size: M.

- [x] ANN-003 · Context bar
  One floating bar with the active tool's options and Discard and Accept, replacing conditional rows.
  Wire the class swatch strip and `useClassKeys` (apps/web/src/annotations/class-keys.ts, ANN-011) into the Annotate workspace.
  Done when component tests render the context bar for every tool per the mock CTX table.
  Refs mock §2.9.
  Size: M.

- [x] ANN-004 · Select tool
  Click selects, Shift+click toggles (only if moved less than 3 px), marquee on empty space, move with axis lock, vertex and edge reshape with 45° snap, double-click edge adds a point, double-click point removes it.
  Done when interaction tests replay each gesture.
  Refs doc 16.
  Size: M.

- [x] ANN-005 · Polygon tool
  Click adds a vertex, Enter, double-click or click on the first vertex closes, Shift snaps 45°, switching tool finishes a polygon of 3 or more vertices.
  Done when interaction tests cover each path.
  Size: S.

- [x] ANN-006 · Freehand tool
  Coalesced pointer events, simplification on release.
  Done when tests confirm the stroke uses coalesced events and simplifies within tolerance.
  Refs doc 24.
  Size: S.

- [x] ANN-007 · Rectangle and ellipse tools
  Shift makes squares and circles.
  Done when interaction tests cover both.
  Size: S.

- [x] ANN-008 · Count marker tool
  Click drops a marker of the active class, counts per class in the context bar and layers.
  Done when tests cover counting and deletion.
  Size: S.

- [x] ANN-009 · Arrow and text tools
  Text commits on Enter, drops on Esc (undo restores it).
  Done when interaction tests cover both.
  Size: S.

- [x] ANN-010 · Brush tool on heatmaps
  Paint and erase (Shift, or Alt as in QuPath) on a heatmap layer, size 4 to 160 px. Boolean and offset work uses Clipper2 ([ADR 0197](adr/0197-annotate-key-map-check-and-client-geometry-libraries.md), the geometry library choice).
  Done when tests cover painting, erasing and undo, and the painted map persists.
  Size: M.

- [x] ANN-011 · Classes and keys 1 to 4
  With nothing selected, sets the class for new shapes. With a selection, re-classes it. In review contexts it also marks reviewed and teaches. The swatch click and the key behave the same (fixes the POC inconsistency).
  Done when tests confirm identical behaviour for key and swatch.
  Refs doc 34 inconsistencies.
  Keys follow the project taxonomy, 1 to 9 (PROJ-004).
  Size: S.

- [x] ANN-012 · Class taxonomy per tenant (moved)
  Moved to PROJ-004, because classes belong to a project ([ADR 0053](adr/0053-ai-results-review-direction.md)).
  Size: S.

- [x] ANN-013 · Undo and redo
  Transactions: draft vertex, then prompt point, then committed edit. A model run accept is one step. Async results arriving after accept fold into the accept entry. Group operations and comments are covered.
  Done when unit tests cover the ordering rules and a property test round-trips random edit sequences.
  Refs [`poc/src/annotations/history.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/annotations/history.ts), docs 10, 16, 17.
  Size: M.

- [x] ANN-014 · Esc ladder
  Close overlays, then comment card, cancel drag, discard draft, stop model run or discard proposals, deselect vertex, clear selection, leave focus review, back to select tool, close panel. Inputs keep their own Esc.
  Done when a table-driven test asserts the layer peeled in every state.
  Refs doc 30, kit Interaction spec.
  Size: S.

- [x] ANN-029 · One Esc owner in the viewer
  ANN-014 (Esc ladder) added the ordered ladder in apps/web/src/keys/esc-ladder.ts but wired only the comment, selection and focus review rungs into the full viewer. The polygon, select, ruler and annotate view layers still handle Esc on the window themselves, so wiring them as well would fire twice. Give the viewer one Esc owner that asks each layer for its rung, and wire the overlay, drag, draft, run, vertex, tool and panel rungs.
  Done when a browser test presses Esc repeatedly while drawing a polygon with a comment open and sees each layer peel in the ladder's order, one per press.
  Depends on ANN-014.
  Size: S.

- [x] ANN-015 · Layers tab
  Groups with counts, visibility (A toggles overlays), lock, colour, nested children, group by class, cluster, region or source, target layer for new shapes, Cmd+G group and Cmd+Shift+G ungroup.
  Done when component and interaction tests cover each control. Hidden and locked groups are excluded from hit testing.
  Refs mock 11, doc 34 §6.
  Result sets and their styles are the top of the Layers tab (VIZ-001).
  Size: M.

- [x] ANN-016 · Grouping rules
  Class, cluster (radius in µm), containment, provenance.
  Done when unit tests cover each rule.
  Refs [`poc/src/annotations/grouping.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/annotations/grouping.ts).
  Size: M.

- [x] ANN-017 · Proposals lifecycle
  Pending proposals are visible in any tool, accept and discard from anywhere, accepted output never becomes the active group.
  Done when tests cover accept and discard from each tool.
  Refs doc 25.
  Size: S.

- [x] ANN-018 · Hit testing at scale
  Spatial index for shapes and runs, ignoring hidden and locked groups.
  Done when a perf test keeps hover hit tests under 1 ms with 1M nuclei.
  Size: M.

- [x] ANN-019 · Overlay drawing performance
  Paths batched per state, `getBoundingClientRect` cached per frame, one overlay paint per frame, no quadratic `closePath` on batched paths.
  Done when the overlay perf test meets the TEST-006 budget during a drag with 100k shapes.
  Refs doc 24.
  Size: M.

- [x] ANN-020 · Annotation persistence API
  CRUD with versioning, append-only history, bulk operations, tenant isolation, PostGIS geometry in level-0 coordinates.
  Done when API tests cover CRUD, history and bulk accept of 10,000 shapes under the latency budget.
  Depends on STACK-021. Tables in [ADR 0076](adr/0076-annotation-and-ai-result-storage.md).

- [x] ANN-021 · Autosave with optimistic updates and retry
  Every edit saves in the background with batching, an offline-tolerant retry queue and a visible save state. A leave-page guard triggers only when unsaved edits exist.
  Done when E2E edits, cuts the network for 30 s, restores it, and no edit is lost.
  Size: M.

- [x] ANN-022 · Concurrent edit protection
  Version checks on save, conflict message when two users edit the same shape. On the shared layer of an annotate task (ANN-030) the conflict shows the colleague's version and lets the expert keep either.
  Done when tests cover the conflict path.
  Size: M.

- [x] ANN-023 · Import GeoJSON and own JSON
  Merge into a new group by default, never replace silently. Undoable. Reads QuPath GeoJSON and the app's own export.
  In an annotate task the import lands on the task's shared layer, where each object gets the origin `human`, the importing expert as author and the file name in its history, so colleagues see where it came from ([ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md)).
  Done when round-trip tests export and re-import with no loss, including groups, comments and review state, and an API test imports a file into an annotate task and finds the objects on the shared layer with their origin and history.
  Depends on ANN-030. Refs doc 25 import defects.
  Importing a file as a result set goes through RSET. This task covers importing a file as editable annotations in Annotate.
  Size: M.

- [x] ANN-024 · Export GeoJSON, FlatGeobuf and own JSON
  Runs are included (the POC once exported "0 shapes"), large results stream from the server.
  Done when tests export a 100k-run result and count every feature.
  Size: M.

- [x] ANN-025 · Review CSV export
  Model type against final class per reviewed shape.
  Done when a unit test checks columns and counts.
  Size: S.

- [x] ANN-026 · Delete and clear with confirmation
  Clear removes everything as one undoable step with confirmation over a threshold. Deleting a shape removes its orphaned comments.
  Done when tests cover undo of clear and comment cleanup.
  Size: S.

- [x] ANN-027 · Run piece promotion and pruning
  Promote run pieces to shapes on edit or in bulk (confirm above 5,000), drop least confident pieces.
  Done when tests cover promotion and pruning with undo.
  Size: S.

- [x] ANN-028 · Annotation audit and provenance display
  Who created, edited and reviewed each shape, with model name and version for AI output. On an annotate task the popover shows the origin (AI, AI edited by a named expert, drawn by a named expert) and the object history from ANN-030.
  Done when component tests show provenance in the shape popover.
  Depends on ANN-030. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: S.

---

- [x] ANN-030 · Shared layer API for annotate tasks
  Every assigned expert reads and edits one layer per task slide. Each object stores who made it and who changed it, with its history. Editing or deleting an AI object copies it into the layer with the origin `ai-edited` or a deletion mark and its source object ID, and new objects have the origin `human`. Saves carry a version, and a stale save answers a conflict with the current object. Changes go out on the realtime channel of the task slide.
  Done when API tests cover two experts editing one layer, an AI object edited and one deleted with the result set unchanged, the history of an object, a stale save refused, a realtime event per change, and the isolation test covers the layer.
  Depends on TASK-013, ANN-020, OBJ-003, COLLAB-001. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md), [ADR 0076](adr/0076-annotation-and-ai-result-storage.md).
  Size: L.

- [x] ANN-031 · Annotate task on screen
  A slide opened from an annotate task shows the Annotate workspace with the task's classes on keys 1 to 9, the shared layer, the AI result set shown by default with a toggle, origin marks on objects, counts per class, progress across the task's slides and the checked card.
  Done when component tests cover the class strip from the snapshot, the AI toggle, the origin marks and a slide with no result set, and E2E draws a polygon and a count marker, fixes an AI object, checks two slides and signs one off through the TASK-014 endpoints.
  Depends on ANN-030, ANN-002, ANN-005, ANN-008, ANN-021, SHELL-004, TASK-014, PROTO-020. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: L.


- [x] ANN-032 · Check state on AI objects
  Each AI object on an annotate slide is unchecked, confirmed, edited or deleted. One key confirms the selected object, which keeps its geometry and gets the origin `ai-confirmed`, and editing or deleting it also counts as checked. The slide shows how many objects in the check scope are checked.
  Done when API tests cover confirm, undo of a confirm and the counts, and component tests cover the key, the mark on a confirmed object and the progress line.
  Depends on ANN-030, TASK-015, PROTO-020. Refs [ADR 0238](adr/0238-check-options-and-presets-on-annotate-tasks.md).
  Size: M.

- [x] ANN-033 · Harden the select, polygon, freehand, rectangle and ellipse tools
  Points jump while drawing and editing. Review each tool against the live slide while panning and zooming, find and fix every jump at its root, including the shared screen to slide conversion and pointer capture.
  Done when each tool has a reproducing test for every jump found plus many new interaction tests for zoom levels, pan during a draft, fast and coalesced pointer moves, pointer leaving the canvas, snap and undo.
  Size: M.

- [x] ANN-034 · Harden the count, arrow, text, ruler and comment pin tools
  Review each tool on the live slide while panning and zooming and fix every jump or misplaced point at its root, leaving the shared screen to slide conversion to ANN-033 (the select and drawing tools hardening).
  Done when each tool has a reproducing test for every defect found plus many new interaction tests for zoom levels, pan, fast pointer moves, snap, deletion and undo.
  Size: M.

- [x] ANN-035 · Figma style point editing and multi-shape moves
  Enter or double-click on a shape starts point editing and Esc leaves it. Hovering an edge shows a ghost midpoint to drag in a new point, vertices select by click, Shift+click or marquee and move or nudge together, and Backspace, Delete or Alt+click remove them but never below 3. Several shapes, markers, arrows, text and pins select together under one box that drags, nudges with the arrow keys (Shift for bigger steps) and deletes. Double-click on text or an arrow edits it, and Space held pans in the middle of any gesture.
  Done when interaction and browser tests cover each gesture and each undo.
  Depends on ANN-033, ANN-034.
  Size: M.

- [x] ANN-036 · Save arrows, text and rulers
  Arrow, text and ruler shapes live only in the browser today, because the save step turns only polygons and markers into saved annotations, and a text edit would not count as a change. Save all three with their text and reload them on the slide, and treat a text edit as a change that syncs.
  Done when API and save queue tests cover create, edit, delete and reload of each kind, and a browser test reloads the page and finds them.
  Depends on ANN-035.
  Size: M.

- [x] ANN-037 · Comment pins in the select tool
  Decision 68b (comment pins in the select tool). The select tool picks comment pins together with shapes, drags and nudges them, and saves the new place through the pin API. Backspace or Delete with pins in the selection opens a confirmation that names how many comment threads it removes, and only a confirmed delete removes the pins and their threads. Undo restores a moved pin, and a deleted thread is not undone silently.
  Done when interaction tests cover picking, moving and the confirmed and cancelled delete, an API test covers the pin move, and a browser test deletes a pin with its thread after confirming.
  Depends on ANN-035.
  Size: M.

- [x] ANN-038 · The Who made it checkbox toggles on click
  On the annotate task screen, clicking the "Who made it" checkbox does not toggle it, probably because the wrapping label toggles it a second time, while Space works. Make one click toggle it once, and check the other checkboxes wrapped in labels on that screen for the same fault.
  Done when a browser test clicks the checkbox and finds it toggled, and the annotate task spec uses a click instead of Space.
  Depends on ANN-032.
  Size: S.

- [x] ANN-039 · Arrows and notes in threads, reports, imports and exports
  ANN-036 saves arrows and text notes under the letters A and N, but comment threads cannot attach to them by code, report blocks accept only the older letters, imported files cannot create notes, and exports leave the note text out. Accept A and N in threads and report blocks, import notes with their words, and export the note text only where the export already carries patient data.
  Done when API tests attach a thread to an arrow and a note, place both in a report block, import a note, and show the note text in an export that allows it and absent from one that does not.
  Depends on ANN-036.
  Size: M.

- [x] ANN-040 · Serve a slide's AI objects for an annotate task
  ANN-031 reads the AI objects of an annotate task slide, with their outlines, origin and check state, through a drafted `listSharedAiObjects` that only the fake API serves. Add the API read under the shared layer routes, paged for large result sets, with tenant and task guards, regenerate the client and delete the draft.
  Done when API tests cover the read, paging, a slide with no result set and the cross-tenant refusal, and the annotate task browser spec runs on the real client with no draft left.
  Depends on ANN-031.
  Size: M.
## 16 MEAS · Measurements

- [x] MEAS-000 · Research check
  Done when the measurement categories per specimen (macro over 2 mm, micro over 0.2 mm or more than 200 cells, ITC up to 0.2 mm and up to 200 cells) and the pN wording with the (sn) suffix are confirmed from current staging guidance and checked against the published AJCC and CAP texts, with no pathologist needed, and recorded in an ADR.
  Size: M.

- [x] MEAS-001 · Ruler tool
  Drag to measure with the value on the line in mono digits, Shift snaps to 45°, double-click snaps to the long axis of the area under the pointer.
  Done when unit tests cover length in µm on slides with different microns per pixel and the long-axis snap.
  Refs mock 8.
  Size: M.

- [x] MEAS-002 · Area and perimeter for closed shapes
  Done when unit tests check areas against analytic shapes.
  Size: S.

- [x] MEAS-003 · Measurement list in the inspector
  Each measurement with area, value, time, category chip.
  Done when component tests cover the list.
  Size: S.

- [ ] MEAS-004 · Idea: Report linkage
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. The clinical report is an idea.
  The largest relevant measurement fills the report's largest deposit and category with its source named.
  Done when E2E measures and the report draft shows the value and source.
  Depends on REPORT-004.
  Size: M.

- [x] MEAS-005 · Units setting
  µm and mm automatically or always µm.
  Done when tests cover both settings.
  Size: S.

- [x] MEAS-007 · Length units everywhere and from the saved setting
  MEAS-005 applies the units setting to the ruler label, the measurement list and the pin thread measurement only. Apply it also to the objects panel, the review panels and the clinical report, and load the store from the user's saved server setting when the app starts.
  Done when unit tests cover each of those places in both settings and a test shows a saved server value applied at start without opening Settings.
  Depends on MEAS-005.
  Size: S.

- [x] MEAS-006 · Measure as a step of the area
  "Measure" in the area panel opens the ruler at a magnification where the whole area fits, already drawn along the area's long axis for the doctor to adjust. The panel compares the value with the AI size (within the evaluated range is normal, outside it asks for a check), the value replaces the AI size in the panel, the area list and the size scale, and the largest measurement feeds MEAS-004.
  Done when E2E measures the lead area, the hero settles, and a unit test computes the pre-drawn line from an area outline.
  Depends on MEAS-001, AITUM-003. Refs mock 8, kit W21, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

---

## 17 COLLAB · Comments, realtime and second opinion

- [x] COLLAB-000 · Research check
  Done when STACK-024 is confirmed and the event model (topics per tenant, case and user) is written as an ADR.
  Size: S.

- [x] COLLAB-001 · Realtime infrastructure
  Authenticated connections to Durable Object rooms per slide, per task and per user, fan-out from API events, refetch on reconnect ([ADR 0003](adr/0003-pilot-platform-architecture.md)). Room tokens expire within minutes, a reconnect rechecks the grant, and removing someone from a project or workspace closes their sockets ([threat model](security/threat-model.md) R2).
  Done when tests confirm a user never receives another tenant's events and a reconnecting client refetches and converges on the current state.

- [x] COLLAB-002 · Threads API
  Threads anchored to an object ID (OBJ-001), an ROI, a point or a shape, with title, messages, resolve and reopen, delete with confirmation when replies exist. Mention and reply notifications resolve to their thread through `GET /api/me/notifications/{id}/target` ([ADR 0091](adr/0091-notification-catalogue-and-targets.md)). `notifications.context_of` gives thread notifications their project, task and case, so a mute catches replies ([ADR 0119](adr/0119-inbox-mutes-for-projects-tasks-and-cases.md), inbox mutes).
  Done when API tests cover anchors, permissions and audit.
  During blind review a reviewer sees only their own threads and the researcher's (TASK-004), through `parfocal_api.blinding.sees_reviewer` ([ADR 0118](adr/0118-blinding-and-a-kept-first-read.md)). Depends on OBJ-001, TASK-004.
  Size: M.

- [x] COLLAB-003 · Comment tool and pins
  C places a pin and opens the composer, Enter posts, Shift+Enter adds a line. Pins show initials, store an offset relative to their target, follow and hide with their shape, and are draggable with undo.
  Done when interaction tests cover placing, dragging and following a moved shape.
  Refs doc 15, mock 12.
  Size: M.

- [x] COLLAB-004 · Thread popover
  Title, resolve, close, messages with relative time, reply field, measurement embed.
  Done when component tests cover the popover.
  Size: S.

- [x] COLLAB-005 · Comments tab
  Open and resolved toggle, thread cards, go to location, new comment.
  Done when component tests cover filtering and navigation.
  Size: S.

- [x] COLLAB-006 · Mentions
  At-mention colleagues in a message, which notifies them.
  Done when tests cover mention parsing and notification.
  Depends on NOTIF-001.
  Size: S.

- [x] COLLAB-007 · Presence
  Who is viewing a slide now, shown on the slide and on the project page.
  Done when E2E with two users shows presence within 2 s and it clears on leave.
  Size: L.

- [ ] COLLAB-008 · Idea: Ask for a second opinion
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Pick a colleague (same organisation or guest from another), send the current view and its threads, create a guest link when external, move the case to waiting on others.
  Done when E2E covers internal and external requests end to end.
  Depends on IAM-010.
  Size: L.

- [ ] COLLAB-009 · Idea: Guest view
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A guest opens the case at the exact view without installing anything, can measure and reply, sees only the shared threads. Initials mode is on while a guest is viewing.
  Done when E2E covers the guest journey and permission tests confirm the limits.
  Size: L.

- [x] COLLAB-010 · Follow my view
  A user can share their live camera and others can follow until they move.
  Done when E2E with two pages shows the follower's camera tracking within 300 ms.
  Size: L.

- [x] COLLAB-011 · Live shared cursor in compare and follow modes
  Done when tests cover cursor broadcast throttling and display.
  Size: L.

- [x] COLLAB-012 · Open threads at submit and sign-off
  Submitting a review and signing off a task warn on open threads but do not block.
  Done when E2E submits with an open thread and sees the warning.
  Size: S.


- [ ] COLLAB-013 · Idea: Consult record and structured opinion
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A consult has a requester, a consultant, a question, the view it is about, a due date and a state (requested, accepted, declined, answered, closed). The opinion is agree, disagree or cannot say, with text and attached measurements or snapshots, so the requester's report can quote it. Declining names another consultant. The consultant's access ends when the consult closes or expires.
  Done when API tests cover every state, the quotable opinion, declining with a suggestion and access ending on close.
  Depends on COLLAB-008, IAM-010. Refs kit W56, kit Flow 15.
  Size: L.

- [ ] COLLAB-014 · Idea: Secure links for signed reports
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A signed report, or a read-only view of it, is shared through a link bound to the recipient's email. Opening it needs a code sent to that address, it expires, and the sender can revoke it. Every opening is logged, and a recipient who says it was not meant for them revokes it.
  Done when API tests cover the code, expiry, revocation, the "not for me" path and the audit entries.
  Depends on IAM-019, REPORT-015. Refs kit W57.
  Size: M.

- [x] COLLAB-015 · Threads on any slide
  A thread can be started on any slide a person can read, with the task optional, as the owner chose on 2026-11-04 ([threads on any slide with an optional task](adr/0230-threads-on-any-slide-with-an-optional-task.md)). A migration makes `threads.task_id` nullable. A thread with a task keeps every rule of [ADR 0152](adr/0152-threads-on-task-slides.md) (threads on task slides), including the sign-off rule. A taskless thread is seen by everyone who can read the slide, except that a reader with an open first read on that slide sees only their own and the researcher's. Its notifications carry the project and the case so mutes catch them, and the target opens the slide with no task. The comment tool works on a slide opened outside a task, and the Comments tab marks each thread "Slide" or with its task.
  Done when API tests cover creating, listing, replying and deleting taskless threads with tenant isolation, audit and the first read rule, a notification test resolves a taskless target and a project mute catches it, and a component test shows a taskless thread in the Comments tab.
  Depends on COLLAB-002, COLLAB-005.
  Size: M.

- [x] COLLAB-018 · Result set on a taskless region anchor
  Review of COLLAB-015 (threads on any slide) found that a taskless thread anchored to an AI object stores only the object number, while a slide may hold several result sets, so the pin, the Comments tab label and the current object cannot tell which set it means. Store the result set on taskless object anchors, or refuse an object anchor without a task.
  Done when API tests create a taskless object anchor on a slide with two result sets and read back the right set, and the Comments tab names it.
  Depends on COLLAB-015.
  Size: S.

- [x] COLLAB-019 · Object threads in guided review post to the threads API
  GUIDE-023 (mentions saved as user tokens) found that the object thread composer in guided review only shows a comment locally and never posts it, so a comment written there is lost on reload and nobody mentioned is told. Post it through the threads API on the object's anchor, the way pin threads do, and show the stored thread in the Comments tab.
  Done when a browser test writes a comment on an object in guided review, reloads and finds it in the thread and the Comments tab, and an API test shows a mention in it notifies the person.
  Depends on COLLAB-015, GUIDE-023.
  Size: S.

- [x] COLLAB-020 · Slide threads stay hidden during a blinded review
  The owner chose 78a on 2026-11-09. A reviewer of a blinded task on a slide does not see other people's slide threads on that slide until they submit, the same way task threads are hidden under ADR 0118 (blinding and a kept first read). Their own slide threads stay visible, and the Comments tab and pins agree with the API.
  Done when API tests hide another person's slide thread from a blinded reviewer before submit and show it after, and a browser test finds no foreign pin on that slide before submit.
  Depends on COLLAB-015.
  Size: S.

- [x] COLLAB-021 · Turn blind first off on a running annotate task
  The owner chose 80a on 2026-11-09, so the owner is blind too, and asked that the switch be easy to reverse and never invasive. The task owner can turn blind first off at any time in the task settings, which shows every expert's objects at once and is written to the audit log. Turning it back on hides again only objects not yet seen by others, and the stepper says plainly what each choice does.
  Done when API tests turn the switch off mid-task and see every object, turn it on again and see only unchecked new objects hidden, and a browser test toggles it from the task settings.
  Depends on COLLAB-017.
  Size: S.

---

- [x] COLLAB-016 · Calm live updates on a shared layer
  Colleagues' changes to an annotate slide arrive in batches when the expert pauses for a few seconds, or at once when they click the "changes by" marker that names who changed what. A change never moves the shape under the pointer or the shape being drawn. Presence shows who is on the slide.
  Done when component tests hold a batch while the pointer moves, apply it after the pause and on the marker click, and never touch the shape being edited, and E2E with two browsers sees a colleague's polygon appear.
  Depends on ANN-030, ANN-031, COLLAB-007. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.

- [x] COLLAB-017 · Blind first switch on annotate tasks
  A task switch, off by default, keeps an expert's new objects from colleagues until that expert marks the slide checked, so first opinions stay independent.
  Done when API tests hide and then show another expert's objects around the check, and component tests cover the switch in the task stepper.
  Depends on ANN-030, TASK-014, PROTO-020. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.

## 18 CMP · Compare slides

- [x] CMP-000 · Research check
  Done when the linking model (pan, zoom, rotation, manual offset) is written as an ADR.
  Size: S.

- [x] CMP-001 · Split viewer layouts
  1, 2 side by side, 2 stacked, 4.
  Done when golden tests cover each layout and the memory test passes with four viewers.
  Size: M.

- [x] CMP-002 · Linked views
  Pan, zoom and rotation move all panes by default, Shift+L unlinks for manual alignment, relink keeps the manual offset.
  Done when unit tests cover linking with an offset.
  Note that Shift+L is also the arrow tool in Annotate, so CMD-004 resolves the conflict.
  Size: S.

- [x] CMP-003 · Shared cursor
  The same point is shown on every pane.
  Done when tests cover cursor mapping with offsets.
  Size: S.

- [x] CMP-004 · Pane slide picker
  Each pane is labelled Left or Right with a chip naming its slide. The chip opens a list of the case's slides. Picking the slide shown on the other side swaps the two. The inspector repeats the two slots with Change buttons and Swap sides.
  Done when E2E puts A2 next to A1 from a pane chip and from the inspector, and a test confirms the swap rule.
  Refs kit W14, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

- [x] CMP-005 · Rotation support
  Rotate a pane for alignment, off by default for input devices.
  Done when tests cover rotation in linked mode.
  Size: S.

- [x] CMP-006 · Semi-automatic alignment
  Optional coarse registration from thumbnails to propose an initial offset.
  Done when a test aligns two serial-section fixtures within a tolerance, or an ADR defers it.
  Size: M.

- [x] CMP-007 · Compare entry points and per-side layers
  "Side by side" on any slide in the slides popover opens it next to the current one. "Compare slides" opens the screen with the right-side picker already open. Layers (tumor map outline, measurements, comments) are chosen per side.
  Done when E2E opens a pair from each entry point and a golden test shows an overlay on one side only.
  Depends on CASE-002. Refs [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

- [x] CMP-008 · Keep an aligned compare offset per slide pair
  The owner chose 77a on 2026-11-09. When a person shifts one pane to line the tissue up, the offset, rotation and scale are saved per slide pair as a private setting of that person, restored the next time the pair opens, and cleared when either slide is replaced. A reset puts the panes back to the automatic alignment.
  Done when an API test saves, reads and clears an offset on a replaced slide, and a browser test aligns a pair, closes compare, reopens it and finds the same offset.
  Depends on CMP-006.
  Size: S.

---

## 20 CASES · Cases and patients

Cases are optional groups of slides inside a project (PROJ-001). Patient fields exist only in clinical projects (PROJ-002). The built case model and case creation are reworked for projects, and accession numbers, folders, routing and the case state machine are reverted, by the ADAPT epic. LIS, FHIR and the hospital case handling are ideas ([ADR 0053](adr/0053-ai-results-review-direction.md)).

- [x] CASES-000 · Research check
  Done when STACK-040 is confirmed and the case data model is written as an ADR.
  The model is [ADR 0036](adr/0036-case-data-model.md).

- [x] CASES-001 · Patient and case model
  Patient (name, sex, birth date or age, MRN, encrypted per SEC-004), case (accession, priority, due, specimen, clinical note, clinical question, assignee, status), specimen, block, slide, as [ADR 0036](adr/0036-case-data-model.md) describes. The case's folder arrives with CASES-003. SEC-004 already created `patients` with the encrypted name, MRN and birth date and their blind indexes ([ADR 0034](adr/0034-blind-indexes-for-encrypted-patient-identifiers.md)), so this task adds the remaining columns and tables.
  Done when migrations, API tests and isolation tests pass.

- [x] CASES-002 · Case creation UI
  Create a case inside a project with its ID and specimen. In a de-identified project a case has an ID only. In a clinical project patient fields are offered and every one is optional.
  Done when E2E creates a case in each privacy mode and uploads a slide into it.
  Depends on CASES-013, PROJ-007. Refs mock: newcase/case, mock: newcase/casec.
  Size: M.

- [x] CASES-003 · Folders and spaces
  Folders by service with colours, membership, counts. Adds the folder to each case, which CASES-001 left out.
  Done when API tests cover folders. The folder screens and their component tests moved to CASES-025.

- [x] CASES-004 · Accession number rules
  Per-tenant format and uniqueness.
  Done when tests cover format validation and collisions.
  Built as [ADR 0037](adr/0037-accession-number-templates.md) says.

- [ ] CASES-005 · Idea: Patient history
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Earlier cases and reports for a patient across years.
  Done when E2E opens a historic report from the patient view.
  Size: M.

- [x] CASES-006 · CSV import
  Patients, cases and slide manifests with a dry run, validation report and idempotent re-run.
  Done when tests import a 500-row file twice without duplicates.

- [ ] CASES-007 · Idea: FHIR import
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Patient, ServiceRequest and Specimen bundles mapped to our model.
  Done when contract tests import sample bundles.
  Size: M.

- [ ] CASES-008 · Idea: LIS adapter interface
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A documented adapter interface for intake (orders) and output (reports), with a no-op adapter and a file-drop adapter for the pilot.
  Done when tests run the file-drop adapter end to end.
  Size: M.

- [x] CASES-009 · Search API
  Projects, cases, slides, object IDs by any part of the full path (OBJ-004) and people, with scopes, and patients only in clinical projects, tenant-scoped, PHI-safe ranking.
  Done when tests meet the STACK-034 latency on seeded data.
  The owner decided on 2026-10-31 that the 100 ms budget is measured on one fixed reference machine, not on hosted CI runners, and that small timing differences on shared machines are not failures.
  Refs [ADR 0094](adr/0094-search-on-postgres.md).
  Size: M.

- [ ] CASES-010 · Idea: Report output through the adapter
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Done when a signed report reaches the file-drop adapter as FHIR and PDF.
  Depends on REPORT-013.
  Size: M.

- [x] CASES-011 · Case assignment and routing rules
  Assign by folder, specimen and load, STAT first.
  Done when unit tests cover routing rules.


- [x] CASES-012 · Case state machine
  One state model behind the worklist, the board, the report and outgoing messages: waiting for slides, waiting for AI, ready to review, in review, waiting on others (with the reason: lab work, second opinion, clinical question, supervision), report drafted, with the supervisor, signed, amending and cancelled. Each transition has the actors who may make it. States that follow from data (slides arrived, AI done, sub-tasks open) are derived, the rest are moved by people. Priority and due time are attributes, not states.
  Done when a table-driven test covers every allowed and refused transition with its actor, and a property test proves every state is reachable and signed is reachable only through sign-out.
  Depends on CASES-001. Refs kit Case lifecycle and data page, [ADR 0023](adr/0023-gap-review-backend-first.md). Built as [ADR 0038](adr/0038-case-state-machine.md) says.

- [x] CASES-013 · Case creation API
  Create a case with an existing or new patient, specimens with blocks and their expected levels and stains, clinical information, requesting clinician and priority. Service, due time, assignee and AI plan are filled from the lab rules (CASES-022, CASES-023, AIP-016) and can be overridden. A case may be saved as a draft, which only its author and the lab see. The accession number is assigned on creation (CASES-004) and creation is idempotent per request key.
  Done when API tests cover creation with each default and override, drafts and their visibility, idempotency and the audit entry.
  Depends on CASES-001, CASES-004. Refs kit Flow 10. The defaults come from `case_creation.RULES`, which returns nothing until CASES-022, CASES-023 and AIP-016 plug in their rules.

- [ ] CASES-014 · Idea: Field ownership between the LIS and the app
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A case from the LIS marks the fields the LIS owns (patient, specimen, requester) as read-only in the app, and an edit is refused with a pointer to the LIS. Fields the app owns stay editable and are audited. After sign-out a change to anything on the report needs an amendment.
  Done when API tests cover a refused LIS-owned edit, an allowed app-owned edit and a post-sign-out edit that is refused without an amendment.
  Depends on CASES-008, CASES-013. Refs kit W43, kit Flow 9.
  Size: M.

- [ ] CASES-015 · Idea: Patient matching and duplicates
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  The same birth number means the same patient. The same name and birth date without a birth number is a possible duplicate, returned as candidates. Creating a new patient against a candidate needs a reason. Merging two patients is a lead's or administrator's action, keeps a record that can be reversed and is never automatic.
  Done when unit tests cover each matching rule, and API tests cover the reason, a merge and its reversal with audit entries.
  Depends on CASES-001. Refs kit W42.
  Size: M.

- [x] CASES-016 · Slides that match no case
  A slide whose file name names no case stays loose in the project, and a result file that matches no slide waits in the upload's Not matched yet list until the user picks one. A loose slide can be filed into a case later.
  Done when API tests cover loose slides, filing one later and an upload whose other files are unaffected.
  Depends on CASES-013, INGEST-021, RSET-004. Refs mock: upload/files.
  Size: M.

- [x] CASES-017 · Moving a slide between cases
  A slide moves with its history to another case in the same project. Its result sets, IDs, decisions and threads move with it, and the researchers of tasks that hold it are notified. A move is refused while a task that holds the slide is signed off, until it is reopened (ADJ-004). A reason is required and both cases log the move.
  Done when API tests cover a move, a refused move on a signed-off task and the moved result sets, with audit entries on both cases.
  Depends on CASES-012, ADJ-004. Refs kit W44, kit Flow 12.
  Size: M.

- [ ] CASES-018 · Idea: Expected slides
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Blocks with their levels and stains create expected slides. Arriving slides fulfil them. A case waits for slides until the first one arrives, and expected slides still missing are reported to the sign-out checks.
  Done when API tests cover fulfilment by barcode, a missing level reported at sign-out, and a case leaving waiting for slides.
  Depends on CASES-013, REPORT-006. Refs kit W43.
  Size: M.

- [ ] CASES-019 · Idea: Cancel, restore and merge cases
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A lead cancels a case with a reason. A cancelled case leaves every list, stays findable by search and can be restored for 30 days. A signed case cannot be cancelled. Two cases created for the same specimen can be merged into one, and the old accession keeps resolving to the merged case for links and notifications.
  Done when API tests cover cancel, restore, the refusal on a signed case, a merge and an old link that resolves after it.
  Depends on CASES-012. Refs kit W43, kit W65.
  Size: M.

- [x] CASES-020 · Next slide in a task
  Given a slide and the task or list it was opened from (a task, the All slides tab or search results), return the next and previous slide, skipping slides already submitted where the task says so. The end of the task is reported as the end.
  Done when API tests cover each list kind, skipping and the end of the list.
  Depends on WL-001, TASK-001. Refs kit Navigation map, kit W61, kit Flow 16.

- [x] CASES-021 · Back targets in deep links
  Every link the app produces (notifications, shared links, emails, search results) carries where it came from, so the client can return there. Links to moved slides and to merged objects resolve to their new place.
  Done when API tests resolve links after a slide move and an object merge (OBJ-003), and every link kind in the notification catalogue (NOTIF-006) carries its origin.
  Depends on CASES-017, OBJ-003, NOTIF-006. Refs kit Navigation map.
  Size: M.

- [ ] CASES-022 · Idea: Assignment rules with a test run
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Rules are ordered and the first match assigns the case. A rule matches on service, specimen, priority, folder or source and assigns to a person, a team by load, a resident together with their supervisor, the consultant named in a consult, or the pool. Nobody away is ever chosen (IAM-015, TEAM-001). Rules are versioned with their author. A test run applies a rule set to past cases and returns each person's count, the pool count and anyone over capacity, without changing anything.
  Done when unit tests cover ordering, each target, absences and the pool fallback, and an API test runs a rule set over a seeded week.
  Depends on CASES-011, TEAM-003. Refs kit W50, kit Flow 24, [ADR 0023](adr/0023-gap-review-backend-first.md).
  Size: M.

- [x] CASES-024 · Sorting dropped files into cases
  Given a set of dropped files (slides and AI result files), decide for each slide its case from the file name or keep it loose, leave out slides the project already has, and hand result files to pairing (RSET-004). Every decision can be changed before anything is applied. Applying is one transaction: cases are created, slides go to their cases, and result sets are created for the paired files.
  Done when API tests cover each decision, an override, a duplicate, a file with no case and a failure that leaves nothing half applied.
  Depends on CASES-013, INGEST-011, PROJ-001. Refs mock: upload/files, doc 37 "AI results and import".

- [ ] CASES-025 · Idea: Folder screens
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Folders by service are an idea. Projects group the work.
  Split from CASES-003. The folder list with colours and open case counts, editing a folder, choosing its people and filing a case into a folder, in the kit's style.
  Done when component tests cover each screen and an E2E test files a case into a folder.
  Depends on CASES-003 and the final UI shell.
  Size: M.

- [x] CASES-026 · Encrypted clinical note per case
  The slide picker's case details (CASE-011) have a clinical note row in clinical projects, but [ADR 0054](adr/0054-hospital-code-inventory-and-revert-order.md) removed `cases.clinical_note`, so it always reads "No clinical note". The owner chose on 2026-11-04 to store it again. A migration adds the note sealed with the tenant key as patient identifiers are (SEC-004), with the column classed phi in the data map. Project owners write it in clinical projects only, de-identified projects refuse it, and it is never written to logs, audit details, notifications or telemetry. A short ADR records why the note comes back, and a security review of the sealing is written into it.
  Done when API tests cover writing, reading, clearing, tenant isolation, the refusal in de-identified projects and an audit entry without the text, a log capture test proves the text never reaches a log, and the case details show the note.
  Depends on SEC-004, CASE-011.
  Size: M.

- [x] CASES-027 · File or move a slide from the project page
  CASES-017 added the move call and CASES-016 showed loose slides need it, but no screen calls it. On the project page, a loose slide gets "File into a case" and a filed slide gets "Move to another case", both asking for a reason and showing the refusal when a signed-off task holds the slide.
  Done when a browser test files a loose slide, moves a filed one with a reason, and sees the refusal on a slide held by a signed-off task.
  Depends on CASES-016, CASES-017.
  Size: S.

- [ ] CASES-023 · Idea: Due time rules
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  Due time comes from the priority and specimen type, counted in the lab's working calendar with its holidays and working hours. Changing the rules affects only new cases.
  Done when unit tests cover each priority, a holiday, a weekend, a daylight saving change and a rule change that leaves existing cases alone.
  Depends on CASES-013. Refs kit W68. Fills `due_at` through `case_creation.RULES`.
  Size: M.

---

## 21 AIP · AI platform: registry, tiers, jobs, GPU pool

Models run on demand as model runs that create result sets (JOBS) and nothing runs on arrival ([ADR 0053](adr/0053-ai-results-review-direction.md)). Tiers stay for the interactive tools in Annotate.

- [x] AIP-000 · Research check
  Re-check doc 20's ranked list against the current literature (nucleus segmentation and typing models, pathology foundation models, promptable segmentation) and confirm STACK-022, STACK-027 and STACK-031.
  Done when an ADR lists the v1 model line-up per tier and its licence status.
  Size: M.

- [x] AIP-001 · Model artifact storage
  Versioned, immutable model artifacts (PyTorch, ONNX, quantised variants, calibration files) with checksums.
  Done when tests reject an artifact whose checksum does not match.
  Size: M.

- [x] AIP-002 · Model registry
  Model family, task (tumor map, detector, typer, interactive encoder, decoder), version, licence of weights and data, allowed tenant types, input microns per pixel, calibration temperature, evaluation report link, status (candidate, validated, retired).
  Done when API tests cover registration and the licence fields are recorded for every model. While STACK-031 (licence policy) is on hold the registry blocks nothing, as the owner chose on 2026-11-04 ([ADR 0202](adr/0202-v1-model-line-up-per-tier.md)), and the block of a non-commercial model in a commercial tenant comes back with STACK-031.
  Each model is either a Parfocal model, always listed unless a researcher with admin rights hides it (JOBS-006), or a lab model behind the lab's own endpoint (JOBS-005), and records what it makes (regions, cells, heatmap).
  Size: M.

- [x] AIP-003 · Tiers Best, Good, Fast
  Tier mapping per task and per site, set by the lab, with the exact model visible on hover.
  Done when API and component tests cover mapping and hover details.
  Refs mock §2.14, kit decision D5.
  Size: M.

- [x] AIP-004 · Model tier picker
  The picker dialog in Annotate and the tier chip in Review.
  Done when component tests cover the choices and behaviour of mock 11 "choosing a model".
  Size: M.

- [ ] AIP-005 · Idea: Validation mapping per site and specimen
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Validation per specimen belongs to the clinical direction.
  Which models are validated for which specimen types at which site. An unvalidated combination drives the "not validated" state.
  Done when API tests cover the mapping and the case shows the right state.
  Depends on MLEVAL-008.
  Size: M.

- [x] AIP-006 · GPU worker pool
  Modal GPU functions per model family with GPU type, memory caps, concurrency and container limits, scaling to zero when idle ([ADR 0003](adr/0003-pilot-platform-architecture.md)).
  Done when tests confirm the limits and that containers scale with queue depth in a drill environment.
  Refs docs 17, 19.
  Size: L.

- [x] AIP-007 · Interactive priority gate
  Interactive requests (embeddings, region passes) run in their own Modal function, pre-warmed when a slow device activates the tool, so they never queue behind job tiles ([ADR 0003](adr/0003-pilot-platform-architecture.md)).
  Done when a load test meets STACK-027's target while a whole-slide job runs.
  Size: L.

- [x] AIP-008 · Job model and API
  Jobs per slide and task with scope (view, selection, slide), parameters (detector, typer, test-time augmentation, ordering), state, progress per stage, cancel, resume, retry.
  Done when API tests cover the lifecycle and permissions.
  Refs [ADR 0123](adr/0123-model-runs-are-engine-jobs-per-slide.md) (model runs as engine jobs per slide).

- [x] AIP-018 · Claim cap for failing jobs
  A job that has been claimed 3 times and is claimed again fails for good instead, with the reason `too-many-claims`, so a job that crashes its worker cannot loop and run up a bill. The person retries it by hand, which starts the count again. The owner chose the cap of 3 on 2026-11-02 for AIP-008 (job model and API), decision 8d.
  Done when engine tests show a job that loses its lease three times fails on the fourth claim, a manual retry claims it again, and a job that succeeds within three claims is unchanged.
  Depends on AIP-008. Refs [ADR 0123](adr/0123-model-runs-are-engine-jobs-per-slide.md) (model runs as engine jobs per slide).

- [x] AIP-009 · Resumable whole-slide jobs
  Tissue-masked core tiles with context halo, centroid ownership, tumour-first ordering, chunk per tile, resume by skipping tiles already written.
  Done when a test kills a job halfway and the resumed run produces the same chunks as an uninterrupted run.
  Refs doc 19, [`poc/server/app/nuclei/wsi.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/app/nuclei/wsi.py).
  Size: L.

- [ ] AIP-010 · Idea: Pre-read on arrival
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Models run when a person starts them (JOBS-001).
  When a slide is published, the pipeline runs tissue, tumor map, then cells, in priority order with STAT first. Pause queue and run STAT first controls. Held jobs await a decision when no validated model applies.
  Done when E2E uploads a slide and the worklist AI cell goes from queued to ready.
  Size: L.

- [x] AIP-011 · Job progress streaming
  Per-stage progress and partial results stream to the slide view, the jobs tray and job window (JOBS-003, JOBS-004) and the upload window (queued, tiles read, tissue found, model running, objects placed, IDs given, result set added), with a pause reason when a stage waits. Each finished stage records its throughput per model, tier and machine, so time estimates (JOBS-002) use measured values.
  Done when tests confirm partial areas arrive before job completion and throughput is recorded per stage.
  Refs [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).

- [x] AIP-012 · Patch service on the server
  Read patches at a requested microns per pixel from any supported format, with LRU caching and sparse-region awareness.
  Done when tests read the same 128 µm patch from SVS, NDPI and OME-Zarr fixtures and compare pixels.
  Refs docs 10, 11, 15.
  Size: M.

- [x] AIP-013 · Result chunk store
  Typed-array chunks per job tile in object storage (offsets, level-0 vertices, class, scores, type probabilities, alternative types, flags), with a summary index.
  Done when unit tests round-trip chunks and the schema is versioned.
  Depends on STACK-021.
  Decided in [ADR 0126](adr/0126-cell-chunks-in-object-storage-with-a-summary-index.md) (cell chunks in object storage with a summary index): `parfocal_common.chunk_store` writes gzip chunks and a summary file whose header indexes every chunk under `t/{tenant}/s/{slide}/results/{set}/`, alternative types are the optional `alt_class` field of version 1, and the API reads chunks from object storage.

- [x] AIP-014 · AI cost and usage metering
  GPU seconds per tenant, job and model.
  Done when tests confirm metering records and a usage report per tenant.
  Size: M.

- [x] AIP-015 · Model serving health in the UI
  Never show an AI provider as active when it is offline. Show a clear state instead.
  Done when tests simulate a worker outage and the UI shows unavailable states.
  Refs doc 25.
  Size: M.


- [ ] AIP-016 · Idea: AI plan per specimen type
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  The lab sets which AI steps (tumor map, tumor areas, cell detection, cell typing) run for each specimen type and at which tier. A step whose model is not validated for that specimen (AIP-005) is off by default, and turning it on marks its cases "not validated". The plan is versioned and is what new cases and uploads start from.
  Done when API tests cover the plan, the validation rule and the plan a new case receives.
  Depends on AIP-003, AIP-005. Refs kit W68.
  Size: M.

- [ ] AIP-017 · Idea: Model approval and monitoring
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned.
  A model version becomes available for a specimen type only when a lead approves it with an electronic signature, after a site validation report (MLEVAL-008) meets the lab's thresholds. In use, the share of its calls that doctors change is tracked per specimen type, and passing the lab's threshold reopens validation and tells the lead.
  Done when API tests cover approval, refusal below a threshold and the signature record, and a test with seeded review decisions raises the alert.
  Depends on AIP-005, MLEVAL-008, SEC-023. Refs kit W69, kit Flow 28.
  Size: L.

- [x] AIP-019 · Model catalogue matches the v1 line-up
  AIP-000 (research check) set the v1 line-up in [ADR 0202](adr/0202-v1-model-line-up-per-tier.md), but `model_catalogue.py` and the tier defaults of ADR 0159 still point the Good tiers at HoVer-Net, which ADR 0202 drops from v1. Bring the catalogue and the tier defaults in line once the owner accepts ADR 0202.
  Done when a test proves every tier default names a model in ADR 0202's line-up, and the catalogue lists each model's licence.
  Depends on AIP-000.
  Size: S.

- [x] AIP-020 · Runtime model registration and model parts in the registry
  AIP-002 (model registry) keeps the registry in code. A migration moves it into a table so an admin can register a model while the app runs, adds licence fields for lab models connected through their own endpoint (JOBS-005), and adds rows with versions for the separate model parts in ADR 0202's line-up, such as the PathoSAM encoder and decoder.
  Done when an API test registers a model at run time and reads it back with its licence fields, a lab model row carries its licence, and every part in ADR 0202's line-up has a registry row with a version.
  Depends on AIP-002.
  Size: M.

- [x] AIP-021 · Pre-warm trigger from a slow device through the API
  AIP-007 (priority gate) built `parfocal_ml.priority_gate`: interactive kinds run only in the `embedder` pool, job kinds never do, and `InteractiveGate.activate` sends at most one throttled `warm` call per 240 s. Nothing calls it yet. The web needs a slow-device check when the segmentation tool opens, the API needs a route that calls the gate under a member's rights, and the API needs a Modal client, which is an ADR choice (Modal SDK in the API image or a call through the ML app). The `embed` runner in the Modal entry also needs the real PathoSAM weights. Also count other tenants' runs on the shared GPU in `queue_minutes` without leaking them, which `jobs.md` left to AIP-007.
  Done when an API test shows a slow device's activation sends one warm call through a fake Modal client and a fast device's sends none, a web test shows the tool open calls the route only on a slow device, and the queue estimate counts other tenants' runs as one number.
  Depends on AIP-007.
  Size: M.

---

## 22 AISEG · Interactive segmentation

- [x] AISEG-000 · Research check
  Compare PathoSAM (and its AIS decoder), newer SAM variants, small SAMs fine-tuned on pathology (EfficientViT-SAM, EdgeSAM, MobileSAM) and exemplar prompting (SAM 3) on the held-out sets.
  Done when an ADR picks encoder and decoder per tier, backed by MLEVAL numbers.
  Size: L.

- [x] AISEG-001 · ONNX export pipeline
  Export encoder, decoder, batch decoder and AIS decoder, with the square `orig_im_size` trace and verification against PyTorch.
  Done when the verification test reports IoU 1.0 for fp32 and at least 0.96 for quantised graphs.
  Refs [`poc/server/tools/export_pathosam_onnx.py`](https://github.com/fedasevich/pathlogy-poc/blob/master/server/tools/export_pathosam_onnx.py), `verify_pathosam.py`, doc 12.
  Size: L.

- [x] AISEG-002 · Quantised variants per execution provider
  4-bit MatMulNBits for WebGPU and uint8 for WASM. No fp16, which doc 14 found refused and larger than 4-bit. Never load the uint8 graph on WebGPU, where it ran 43 times slower. Try a quantised AIS decoder (44 MB in fp32).
  Done when the browser test measures encode and decode times per variant and records them.
  Depends on AISEG-001. Refs doc 14.
  Size: L.

- [x] AISEG-003 · Browser model cache
  Cache Storage, persistent storage request, background revalidation with ETag, protobuf header check before caching, "loaded from cache" or "downloaded N MB" message.
  Done when tests cover first load, cached load and a corrupted cache entry.
  Depends on AISEG-002. Refs docs 14, 15.
  Size: M.

- [x] AISEG-004 · Inference worker
  Sequential session creation, provider choice by adapter request, inputs driven by graph metadata, serialised prompts that drop stale answers.
  Done when tests confirm stale answers are dropped and two sessions never initialise concurrently.
  Depends on AISEG-003. Refs doc 14.
  Size: M.

- [x] AISEG-005 · Smart select tool
  Click is a positive point, Shift+click extends, right-click or Alt+click is a negative point, drag is a box prompt, Backspace removes the last point, Enter accepts, Esc discards. The best of the candidate masks is chosen, never derived boxes. Refinement feeds the previous logits through `mask_input`, and the output stays the best of four.
  Done when interaction tests cover each gesture and an accuracy smoke test on fixtures meets the MLEVAL baseline.
  Depends on AISEG-004, AISEG-011, AISEG-015, ANN-002, ANN-017. Refs docs 13, 14, 20 §2.7.
  Size: M.

- [x] AISEG-006 · Hover preview
  Dashed outline on pointer move with no rest delay, about 60 ms from pointer to outline in the POC, one request in flight, latest position only, cached by prompt, only when the embedding is cached. Can be turned off.
  Done when a manual measurement on the owner's Mac, recorded as a result file, shows pointer-to-outline latency under 100 ms ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Depends on AISEG-005, AISEG-007. Refs doc 15.
  Size: M.

- [x] AISEG-007 · Embedding prewarm
  Encode the view after 350 ms of camera stillness, embedding LRU of 6, pause while moving.
  Done when tests confirm the first click on a prewarmed view is under 150 ms.
  Depends on AISEG-004. Refs doc 14.
  Size: S.

- [x] AISEG-008 · Server embedding service
  The server encodes with the larger encoder and returns a float16 embedding per tile, cached over the tissue mask. The browser runs only the decoder.
  Done when tests confirm the browser uses server embeddings when present and falls back to local encoding.
  Refs doc 20 §2.10.
  Size: M.

- [x] AISEG-009 · Embedding window crop for decoder speed
  Crop the embedding around the prompt before decoding.
  Done when the decoder time drops below the POC's 40 ms floor in the browser test, or an ADR records why not.
  Refs doc 20 §2.10.
  Size: S.

- [x] AISEG-010 · Auto region tool
  Drag a region, the AIS decoder segments every nucleus per tile with watershed and sub-pixel contours. A click does the patch under the cursor. Detect-in-selection runs on one closed shape.
  Done when a test on the TNBC fixture meets the MLEVAL PQ baseline and the region pass finishes under the budget in TEST-006.
  Depends on AISEG-001, AISEG-011, AISEG-015. Refs doc 26.
  Size: M.

- [x] AISEG-011 · Sub-pixel contour tracing
  Done when unit tests show traced outlines cover at least 98% of mask area at 20× (pixel-centre rings covered 80%).
  Refs doc 26.
  Size: S.

- [x] AISEG-012 · Scale presets
  Nuclei 0.25 µm, cells, tissue, region, mapped to model input microns per pixel.
  Done when tests confirm patches are read at the right level for each preset.
  Size: S.

- [x] AISEG-013 · Fast tier in the browser without a GPU
  A small instance model (InstanSeg or StarDist exported to ONNX) as the default auto tool when WebGPU is missing.
  Done when the WASM path segments a 512 px tile in under 1 s on the CI CPU runner, or an ADR defers it.
  Refs doc 20 §2.4.
  Size: L.

- [x] AISEG-014 · Find more like these (exemplar prompting)
  Spike only: select a few cells and find similar objects in the view.
  Done when an ADR records feasibility and quality, with a go or no-go.
  Refs doc 20 §2.9.
  Size: M.

---

- [x] AISEG-015 · Browser patch reader in microns
  Read RGB patches in a worker at the level nearest the preset's microns per pixel, 128 µm wide, with an LRU cache, sparse-region awareness and an edge margin of an eighth of the patch.
  Done when tests read the same 128 µm patch from SVS, NDPI and OME-Zarr fixtures, a repeat read hits the cache, and a click near the edge moves the patch.
  Depends on AISEG-012. Refs docs 10, 11, 14, 15.
  Size: M.

- [x] AISEG-016 · Prompt-pass fallback for the auto region tool
  When the AIS decoder cannot load, seed from the stain, decode in batches strongest first, accept masks with stability 0.8 or more and overlap tiles by 96 px. Best quality adds the residual pass and the five-prompt ensemble.
  Done when a TNBC fixture test is within 0.01 PQ of the POC's stain-seed contour row and the tool falls back when the AIS graph fails.
  Depends on AISEG-010, AISEG-015. Refs docs 15, 26.
  Size: M.

- [x] AISEG-017 · Auto region tool on screen
  AISEG-010 built and measured the AIS region pass, click and detect-in-selection, but nothing in the Annotate workspace starts it. Add the auto rail button with key U, the "N found" context bar with accept and discard, progress per tile, and move the per tile post-processing off the main thread into a worker so the screen does not pause once per tile.
  Done when a browser test drags a region on a fixture, sees the found count, accepts and finds the shapes saved, and a perf test shows no main thread task over 50 ms during a pass.
  Depends on AISEG-010.
  Size: M.

- [x] AISEG-018 · Smart select outlines without the half pixel shift
  `smart-select.ts` adds half a pixel to points that `traceContours` already returns in continuous coordinates, so smart select outlines sit half a fitted pixel off and disagree with the AIS region pass. A 1.5 px test tolerance hides it. Drop the extra offset and tighten the test.
  Done when the smart select test checks outlines within 0.1 px of the expected ring and smart select and the region pass give the same outline for one nucleus.
  Depends on AISEG-010.
  Size: S.

- [x] AISEG-019 · Resample auto region tiles off the main thread
  The auto region pass resamples each tile's pixels with `samPixels` in `packages/viewer-engine/src/sam/smart-prompt.ts` on the main thread, which took 221 ms of main thread time with the CPU slowed four times, so the aiseg.region-main-thread-task-ms budget can still fail on a slow hosted runner. Move the resampling into the segmentation worker and pass the tile as a transferable buffer.
  Done when the browser budget test reads no long task over 50 ms with the CPU slowed four times, and the region pass gives the same outlines as before.
  Depends on AISEG-017.
  Size: S.

- [x] AISEG-020 · The outline worker is replaced after it stops
  `createAisOutliner` in `apps/web/src/aiseg/ais-outliner.ts` rejects the waiting requests when its worker fires `error`, but keeps the dead worker, so every later request is posted to it and never answered. It also has no `messageerror` listener. Found while fixing VIEW-068 (an inference worker that stops).
  Done when a unit test shows a request made after the worker stopped answered by a fresh worker, and a request waiting at a `messageerror` rejected.
  Size: S.

- [x] AISEG-021 · InstanSeg post-processing in the browser
  Port InstanSeg's seed peaks, per-seed pixel classifier and overlap merging to TypeScript or a second small graph, on top of the network graph from `parfocal_ml.instanseg`, and add a CI job that fetches the 15 MB `brightfield_nuclei.zip` by checksum and runs `bench:instanseg`. Wire it as the auto tool without WebGPU only if decision 134 allows. Rules in ADR 0362 (Fast tier auto tool without WebGPU is deferred).
  Done when the exported path scores within 0.01 PQ of the TorchScript 0.712 on the 50 TNBC images, and a CI run shows the whole path segmenting a 512 px tile in under 1 s on WebAssembly at the app's thread count.
  Depends on AISEG-013.
  Size: L.

- [x] AISEG-022 · Best quality for the auto region tool
  Decision 118 (whether the auto region tool can run in best quality) lets the outline tier setting choose best quality for the auto layer too, with the residual pass and the five-prompt ensemble of AISEG-016 (prompt-pass fallback), instead of fixing it to fast.
  Done when a unit test shows the auto layer follows the outline tier setting in both tiers and a browser test runs the auto layer once in best quality on a fixture tile.
  Depends on AISEG-016.
  Size: S.

- [x] AISEG-023 · Find more like these on typed PanNuke nuclei
  Decision 130 (a typed fixture run for "find more like these") asks to measure exemplar ranking where cell types exist. Fetch PanNuke (CC BY-NC-SA 4.0, kept in the dataset cache and never committed), run the auto region tool's nuclei on its tiles, pick a few exemplars of one type and rank the rest by exemplar similarity as AISEG-014 (find more like these) does.
  Done when a result file records precision at 10 and 50 per cell type against PanNuke's labels, compared with a random ranking.
  Depends on AISEG-014, MLEVAL-010.
  Size: M.
- [x] AISEG-024 · Best one-click outlines run PathoSAM ViT-L on the server
  Decision 156 (what the Best model does for one-click outlines) chose option B. Today Best and Good both run PathoSAM ViT-B, so they give the same outline. ADR 0202 (the v1 model line-up per tier) puts the ViT-L embedding on the server for Best, with the decoder in the browser.
  Export the PathoSAM ViT-L encoder for a Modal GPU function in the `eu` region, return the image embedding for the clicked view, and let the browser's existing decoder use it when Best is picked. Check the file size and peak memory first and keep a local run under about 8 GB. Log the cost of the GPU calls.
  Done when a test on the deployed app clicks one nucleus with Best and with Good on a seeded slide, gets a ViT-L outline from the server for Best, and a result file compares both outlines against a labelled nucleus set the repository already scores.
  Depends on PROTO-036.
  Size: M.

## 23 AINUC · Whole-slide nuclei, typing and confidence

- [x] AINUC-000 · Research check
  Pick the detector and typer per tier from current models (PathoSAM AIS, HoVer-NeXt, CellViT++, NuLite, InstanSeg) under the STACK-031 licence policy.
  Done when an ADR names them with MLEVAL numbers and the confidence display table of [ADR 0194](adr/0194-confidence-display-rules-and-evidence.md) is rerun for the chosen typer.
  Size: M.

- [x] AINUC-001 · Detector runner
  Tile, infer at the model's microns per pixel, trace instances, write chunks. Must not recreate the POC's quadratic post-processing. PathoSAM AIS as [ADR 0202](adr/0202-v1-model-line-up-per-tier.md) sets, 512 px windows with a 64 px halo, best 0.25 and fast 0.33 µm/px, smoothed outlines, never HoVer-Net.
  Done when a test on a fixed region matches the reference output and a throughput test records seconds per mm².
  Depends on AIP-006, AIP-009. Refs docs 17, 19, 26.
  Size: M.

- [x] AINUC-002 · Typer runner
  Per-nucleus class probabilities and alternative types, with a per-slide tissue default for ambiguous mappings (epithelial is not always tumour). HoVer-NeXt at 0.25 µm/px, probabilities averaged inside each outline, neoplastic to tumor, connective to stroma, inflammatory to immune, dead and epithelial to other unless the tissue default applies.
  Done when tests confirm probabilities sum to 1 and the tissue default applies.
  Refs docs 21, 29.
  Size: M.

- [x] AINUC-003 · Chunk schema with probabilities
  Every chunk carries type probabilities and flags so confidence features work on paged results.
  Done when a schema test fails if probabilities are missing.
  Refs docs 31, 33, [ADR 0076](adr/0076-annotation-and-ai-result-storage.md).

- [x] AINUC-004 · Summary points API
  Per nucleus centroid, size, class, score, type probabilities and flags, without outlines.
  Done when a test fetches the summary for 1.6M nuclei under 25 MB.
  Refs doc 31, [ADR 0126](adr/0126-cell-chunks-in-object-storage-with-a-summary-index.md) (cell chunks in object storage with a summary index), whose summary file already holds these fields, with the bounding-box `diagonal` as the size.

- [x] AINUC-005 · Chunk paging in the client
  Keep the summary, LRU of full chunks under a vertex budget, fetch the view plus margin nearest first, page automatically above 200k nuclei, keep deletions and promotions stable across eviction.
  Done when the doc 31 scenario (1.6M nuclei) is usable in under 4 s at under 100 MB heap in the perf suite.
  Refs [`poc/src/segment/paged-result.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/segment/paged-result.ts), [`poc/src/app/paged-loader.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/app/paged-loader.ts).
  Size: L.

- [x] AINUC-006 · Calibration
  Temperature scaling per typer and test-time augmentation setting, fitted on a separate split, stored in the registry, never vector scaling.
  Store `testSetAccuracy`, `testSetConfidentShare`, `testSetUnsureShare` and `validatedSites` for each typer, which REVIEW-014 (model warnings) reads.
  Done when MLEVAL reports ECE under 0.05 for the active typer.
  Refs docs 28, 29.
  The least sure first order applies the temperature before it rates objects, when a task is made ([ADR 0117](adr/0117-review-order-is-stored-per-task-slide.md), review order stored per task slide).
  Size: M.

- [x] AINUC-007 · Confidence bands
  Confident, likely, unsure, doubtful thresholds per typer from calibration data.
  Done when unit tests reproduce the band accuracies reported by MLEVAL.
  Size: S.

- [x] AINUC-008 · "May not be a nucleus" flag
  From the detector's score and the typer's foreground probability. It fires when the detector score is under 0.8 or the HoVer-NeXt foreground probability is under 0.5.
  Done when unit tests cover the rule and the review gallery shows the X action on flagged tiles.
  Refs doc 29.
  Size: S.

- [x] AINUC-009 · Area extraction from cells
  Group typed cells into areas for decisions where no tumor map exists.
  Done when tests produce stable areas on a fixture.
  Size: M.

- [x] AINUC-010 · Whole-slide nuclei job UI
  Scope view, selection or slide. Defaults fixed for doctors, options for annotators. Find nuclei, cancel, load last run. The minimap shades finished tiles. Cancel stops within one window and keeps finished tiles.
  Done when E2E starts, cancels and reloads a job.
  Depends on AINUC-001, AINUC-002, AINUC-013, JOBS-004.
  Size: M.

- [x] AINUC-011 · Throughput target
  Done when the job processes a CAMELYON16 slide on one L4 and the time is recorded in a result file from an on-demand run ([ADR 0011](adr/0011-hosted-ci-only.md)). Decision 135 (how the nucleus job gets under one hour) dropped the one-hour target on 2026-11-16, because quality and use of the Modal GPUs come before time, so the job keeps its full tile core and reference.
  Refs doc 20 §2.5.
  Size: L.

- [x] AINUC-012 · Tumor cell count per area
  Count tumor-typed nuclei inside an area outline, with the expected-mistakes range from calibrated probabilities, for clusters at or under 0.2 mm where 200 cells decide between isolated tumor cells and a micrometastasis. Uses the 64 px tumor map cells or nuclei, never the coarse 256 px map, for clusters this small.
  Done when unit tests count seeded nuclei inside outlines with the range, and an evaluation against a pathologist's counts on small clusters is recorded as a result file or the gap is filed as a TODO.
  Depends on AINUC-006, AITUM-003. Refs doc 36, [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: M.

---

- [x] AINUC-013 · Stream a whole-slide run onto the open slide
  While a run on the open slide is going, each new chunk is appended to the result layer without rebuilding earlier ones, keyed by run lineage, with a full rebuild at most every 3 s. Finished tiles are marked on the slide, with progress and an estimate, and cancel keeps what is finished. This follows the POC's streamed whole-slide job.
  Done when a test proves a streamed scene equals one built from scratch, a perf test streams 250,000 nuclei with no frame over 33 ms, and E2E starts a run, sees objects appear before it ends, cancels it and keeps them.
  Depends on AIP-011, AINUC-005, PROTO-020. Refs docs 19, 31, [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.

- [x] AINUC-014 · Type one-click accepts with the server typer
  Accepted outlines from smart select and the auto region tool get calibrated types and the doubt flag.
  Done when a test stores HoVer-NeXt types for seeded accepts, and accepting still works untyped when the typer is offline.
  Depends on AINUC-002, AINUC-008, AISEG-005. Refs doc 29.
  Size: S.

- [x] AINUC-015 · Score newer nucleus models on the Mac
  Decision 123 (newer nucleus models) allows downloading InstanSeg and the PathoSAM ViT-L decoder to score them against the kept PathoSAM AIS and HoVer-Net line-up. Check each file size and the peak memory of one inference before any full run, and keep a run under about 8 GB of RAM on the 24 GB Mac, one ML run at a time. The aim is the best model the thesis can run, not the fastest.
  Done when a result file scores both candidates and the kept line-up on TNBC and NuInsSeg with the same metrics as AINUC-000 (nuclei detector and typer research check), with CryoNuSeg added once MLEVAL-010 (loaders for datasets behind a sign-in) has its archive, and records each model's file size and peak RAM.
  Depends on AINUC-000.
  Size: M.

- [x] AINUC-016 · A whole-slide nucleus run types every cell
  Found while reviewing thesis section 3.2 (annotation workflows). The catalogue model `pathosam-hovernext` v1.2 is named "PathoSAM + HoVer-NeXt" and described as every cell with a type, but `parfocal_ml.nuclei_run_worker` runs only the PathoSAM detector, so the cells of a whole-slide or area run carry no type. The HoVer-NeXt typer runs today only on accepted outlines in the viewer (AINUC-014, typing one-click accepts with the server typer). The run job types every cell after detection with the same ONNX typer, calibration and class map, stores the class probabilities in the result set as an import does, and counts the step in its progress. Until it is built, the catalogue description must not promise types.
  Done when a worker test runs the job on a fixture slide with a stand-in detector and the real typer graph on the processor and every stored cell has a type and probabilities, the run panel shows the typing step, and the cost of one slide on an L4 is estimated from the measured typer speed in a result file. No GPU run in the cloud until the owner has budget again.
  Depends on AINUC-014.
  Size: M.

- [x] AINUC-017 · A nucleus run's cells become its result set
  Found by the lead on 2026-11-25 while merging AINUC-016 (a whole-slide nucleus run types every cell). In `parfocal_ml.nuclei_run_worker` only `model-running` does work, and `objects-placed`, `ids-given` and `result-set-added` are the no-op `passed`, so the cells of a run stay in per-tile working chunks and the run's result set never gets cells or finishes. ADR 0240 (one working chunk per tile) says these stages read every tile chunk back and build the result set with `build_cells`. Wire them: place the cells of all tile chunks into the result set's cell files with their types and probabilities, give identifiers that keep the numbers of cells found again in earlier result sets of the slide as an import does, and finish the result set, or fail it with a reason. Check the tumour map and lab model workers for the same gap.
  Done when a worker test runs a whole job with a stand-in detector on a fixture slide and the result set is finished with every cell, its type and a stable identifier, a rerun keeps the identifiers, and a database or real-stack test creates a review task on that result set and lists its objects.
  Depends on AINUC-016.
  Size: L.

- [x] AINUC-018 · Every ended run closes its result set
  Found by AINUC-017 (a nucleus run's cells become its result set) on 2026-11-25: a run that the engine fails after too many claims keeps an open result set, and a failed tumour map run leaves its set open too, so the result set list shows a set that never finishes. Every way a model run can end (done, failed in a stage, failed after too many claims, cancelled) leaves its result set finished, failed with the job's reason, or kept open on purpose with a recorded reason for a cancel.
  Done when database tests end a nucleus run and a tumour map run in each of these ways and the result set ends in the stated state, and no other open result set is left behind.
  Depends on AINUC-017.
  Size: S.

## 24 AITUM · Tumor and region maps

- [x] AITUM-000 · Research check
  Compare the MONAI CAMELYON ResNet18 bundle with foundation-model linear probes (UNI2, Virchow2, H-optimus, Prov-GigaPath) on CAMELYON16 test slides, under the licence policy.
  Done when an ADR picks the v1 tumor model and lists the evaluation.
  Refs doc 20 §2.6.
  Size: L.

- [x] AITUM-001 · Tumor map job
  Fully convolutional inference over the tissue mask, probability grid stored as a raster pyramid.
  Done when a CAMELYON16 test slide scores within the expected FROC range in MLEVAL.
  Size: L.

- [x] AITUM-002 · Heatmap layer
  Colormaps (viridis, inferno, turbo), opacity, threshold, source chip naming the model.
  Done when golden tests cover colormaps and threshold.
  Size: S.

- [x] AITUM-008 · The tumor map runs as a job and the API serves it
  AITUM-001 (tumor map job) built `parfocal_ml.tumor_map`, which maps a slide over the tissue mask and writes the heatmap format the API already serves plus three pyramid levels, but nothing starts it. Add it as a job kind in the job system with its GPU pool and cost cap, start it from the API under a member's rights, store the map with the slide, and give the "Map this view" panel of AITUM-004 (view-scoped map on demand) the server scorer it waits for.
  Done when an API test starts a tumor map job and reads the stored map back through the heatmap route, a worker test runs the job end to end with a stand-in model on a small fixture, and the routes are in the permission and tenant isolation tables.
  Depends on AITUM-001.
  Size: M.

- [x] AITUM-009 · Map this view asks the server for its tiles
  The "Map this view" panel of AITUM-004 (view-scoped map on demand) still has only the fake scorer. One view tile (256 px cells, 16 by 16) is 2 by 2 job tiles of AITUM-008 (tumor map job and route), both anchored at the slide origin, so a view tile is an aligned box of the job's grid halved twice. The API has no synchronous path to a GPU pool yet, so choose between a box job the panel polls and a call on the interactive lane, and record it as an ADR. A box map must not be stored as a ready heatmap result set, because that hides the panel.
  Done when an API test asks for one view tile with a stand-in scorer and gets the 256 cell bytes, and a web test shows the panel using the server scorer outside the fake API.
  Depends on AITUM-008.
  Size: M.

- [x] AITUM-010 · The tumor map job reads stored slides and runs the tumor model in its pool
  AITUM-008 (tumor map job and route) takes a slide opener and a scorer as seams, and the GPU pool entry has no runner for the `tumor-map` kind yet. Open a stored slide's level 0 regions and thumbnail from the object store, run the MONAI ResNet18 of ADR 0351 (the v1 tumor model) in the detector-good T4 pool, and start the claim loop for the kind.
  Done when a worker test runs the job on a stored small fixture slide through the real opener, and a Modal stand-in test on CPU runs one tumor map call in the pool.
  Depends on AITUM-008.
  Size: M.

- [x] AITUM-011 · The tumor map pool is ready to deploy
  AITUM-010 (stored slides and the tumor model in the pool) runs the tumor map locally, but the pool image lacks `onnxruntime-gpu`, OpenSlide and a cuDNN base, the `camelyon-tumor` ONNX artifact is only in a local cache, the pool has no secrets for the object store, and nothing spawns the pool call when a map is queued. Lock the pool image, publish the artifact with its SHA-256 where the other model artifacts live, wire the secrets, and spawn the call on enqueue. ADR 0356 (the tumor map worker runs the ResNet18 as ONNX) records the runtime.
  Done when the image lock and a spawn-on-enqueue test pass, the published artifact's SHA-256 matches the local export, and the runbook says what the first deploy after the train merges will start. Publishing the artifact is an additive production write under ADR 0151 (standing approval within $30 a month), and the deploy itself waits for the merge.
  Depends on AITUM-010.
  Size: M.
- [x] AITUM-012 · The interactive pool answers view map calls
  AITUM-009 (Map this view asks the server for its tiles) sends a `view-map` call to the embedder pool, which accepts the kind but has no runner, so on the real API every "Map this view" click ends in "This view could not be mapped". Give the embedder pool entry a `view-map` runner that calls `parfocal_ml.view_map.answer_view_tile` with the stored slide opener and the ResNet18 of AITUM-010 (the tumor map job reads stored slides and runs the tumor model in its pool), and measure one view tile's time on the T4.
  Done when a Modal stand-in test on CPU answers one view tile through the pool entry with 256 cell bytes, and a result file holds the T4 time of one view tile.
  Depends on AITUM-009, AITUM-010.
  Size: S.

- [x] AITUM-003 · Areas from the tumor map
  Cells at or above 0.5 form areas by 8-connectivity, an area is listed only if its peak reaches 0.97, its size is the widest distance across the convex hull of its cells in mm, and it carries a category, a likely size range and flags for "near a line" and "too small for the map". Areas are ordered largest first. The range comes from the MLEVAL evaluation, not a constant.
  Done when unit tests cover connectivity, the peak filter, the hull diameter and the category lines, and an evaluation on CAMELYON16 test slides records per-deposit size error and stray areas as a result file. The POC reached 7 areas for 6 deposits and 8.1 mm against 8.1 mm on tumor_009, a training slide.
  Refs doc 36, [`poc/src/segment/tumor-areas.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/segment/tumor-areas.ts), [`poc/scripts/tumor-areas.mjs`](https://github.com/fedasevich/pathlogy-poc/blob/master/scripts/tumor-areas.mjs), [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: L.

- [x] AITUM-004 · View-scoped map on demand
  Compute the map for the current view when no whole-slide map exists.
  Done when tests confirm the map extends as the user pans and asks again.
  Size: M.

- [x] AITUM-005 · Painted maps
  User-painted maps from the brush are stored, versioned and exportable.
  Done when tests round-trip a painted map.
  Size: M.

- [x] AITUM-006 · Heatmap persistence and export
  Done when tests export a heatmap as an image pyramid and re-import it.
  Refs doc 25.
  Size: M.

- [x] AITUM-007 · Paint a map with the brush
  AITUM-005 stores painted maps as versioned `.pfmap` tile files ([ADR 0332](adr/0332-painted-maps-as-whole-versions-of-one-tile-file.md), painted maps as whole versions of one tile file), but nothing in the viewer paints one yet. Let the brush paint into and erase from a painted map on the view map tile grid, save it with the version check, list and open versions, and export it. Add fake API handlers for the painted map routes, and cover `painted_maps` and `painted_map_versions` in the retention purge.
  Done when component tests paint, save, reopen and export a map, an E2E spec paints and reloads, and a retention test purges both tables.
  Depends on AITUM-005.
  Size: M.

- [x] AITUM-013 · Anyone who can read a slide maps a view
  Decision 129 (who may map a view of a slide on the server) chose that everyone who can read the slide gets every AI tool. Open the view map route of AITUM-009 (Map this view asks the server for its tiles) to anyone with read access and count the GPU seconds per person, as the run limits of the other AI routes do. Amend ADR 0357 with a new ADR.
  Done when API tests show a reviewer who can read the slide maps a view, a person without read access gets a 403, and the GPU seconds land on the person who asked.
  Depends on AITUM-009.
  Size: S.

- [x] AITUM-014 · A foundation model probe for the tumor map
  Dropped by the owner on 2026-11-18. Nothing is trained in this project, and a probe on frozen features is still a trained head, so the tumor map stays on the MONAI ResNet18. The Midnight embedder and its weights measurement stay as they are, unused.
  Decision 151 (the foundation model for the tumor probe) replaced H-optimus-0 of decision 125 with Midnight from kaiko.ai (MIT, about 1.1B parameters, no Hugging Face form or token). Download the weights, check their size and peak RAM first, and compare a tumor probe on its features with the MONAI ResNet18 on CAMELYON16 test slides. The probe needs training, which decision 136 (training a probe) asks about first.
  Done when a result file compares FROC and per-slide numbers of both on the same test slides.
  Depends on AITUM-000.
  Size: M.

---

## 25 AILEARN · Learning from corrections

- [ ] AILEARN-000 · Research check and data-use policy (on hold)
  Decide whether one tenant's corrections may improve shared models (default: no, per-tenant only, unless a tenant opts in by contract). Re-check the CellViT++ frozen-backbone recipe.
  Done when an ADR records the policy and the method.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: M.

- [x] AILEARN-001 · Correction capture
  Only reviewed decisions with reviewer identity are training data. Plain recolours outside review do not teach.
  Done when tests confirm which events become training examples.
  Refs doc 25.
  Size: S.

- [x] AILEARN-002 · Browser per-slide learner
  Softmax regression on pooled embedding features plus the typer's log-probabilities, retrained in a worker in milliseconds per correction, saved with the slide's annotation document.
  Done when a test on the doc 22 protocol improves same-image typing accuracy by at least 10 points after 200 corrections.
  Refs doc 22, [`poc/src/segment/type-learner.ts`](https://github.com/fedasevich/pathlogy-poc/blob/master/src/segment/type-learner.ts).
  Size: M.

- [x] AILEARN-003 · Learner UI
  After a few corrections on a slide (10 by default) the learner re-checks the slide. The cells it changed form a zone in findings, "Changed after your corrections", reviewed with the same type bar and keys, with Undo all that restores the typer's first calls and keeps the doctor's own corrections. Learning applies to that slide only. A collapsed row shows how many examples the learner has, with forget.
  Done when component tests cover the zone, undo and forget, and an E2E sees the zone appear after the set number of corrections.
  Refs mock 6 "After learning", [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] AILEARN-004 · Server training rounds per tenant
  Fine-tune the typer head from pretrained weights on the tenant's reviewed examples, versioned rounds with a latest pointer, rollback by pointer.
  Done when tests run a round on seeded data, promote it through MLEVAL and roll back.
  Size: L.

- [x] AILEARN-005 · Recalibration after each round
  Done when each promoted round has a fitted temperature and bands.
  Size: M.

- [x] AILEARN-006 · Held-out validation split from recent labels
  Done when tests confirm the split excludes training examples and is stable across rounds.
  Size: S.

- [x] AILEARN-007 · Measure corrections per hundred nuclei
  The product metric for the loop, reported per tenant over time.
  Done when the metric appears on the lab dashboard with seeded data.
  Size: M.

- [x] AILEARN-008 · The review viewer gives the learner real embeddings
  AILEARN-003 (learner UI) feeds the learner pooled SAM embeddings through `LearnerEmbeddingsContext`, but only the annotate screens hold SAM services, a patch reader and cell outlines, so on a real slide in the review viewer the learner stays off. The review viewer provides that context from the same SAM services and the slide's cell outlines, lazily and only once the reviewer starts correcting types.
  Done when an E2E on a paged slide with stubbed SAM sees the learner zone appear after 10 retypes, and a test proves no SAM work starts before the first correction.
  Depends on AILEARN-003.
  Size: M.

- [x] AILEARN-009 · One SAM worker per page for the learner and smart select
  AILEARN-008 gives the review viewer its own SAM services beside the slide stage's, so a page that also uses smart select runs two SAM workers and holds the model twice. Lift the stage's shared SAM services one level up so the learner and smart select use one worker.
  Done when a test opens the review viewer, uses smart select and corrects a type, and counts one SAM worker and one model load.
  Depends on AILEARN-008.
  Size: S.

- [x] AILEARN-010 · Collect pooled features of reviewed nuclei for training rounds
  AILEARN-004's training rounds take pooled features and typer outputs from the caller, because nothing on the server stores them for reviewed nuclei yet. Add a job that gathers them per tenant from the reviewed examples and feeds `run_round`.
  Done when a test seeds reviewed nuclei, runs the job and a round trains from what it stored, with no PHI in the stored files.
  Depends on AILEARN-004.
  Size: M.

- [x] AILEARN-011 · Pool reviewed nuclei on the server from review decisions
  AILEARN-010 collects pooled features through a pooler the caller passes in, and only the browser pools SAM features today. Add a server pooler in the ML worker and API wiring that turns a tenant's review decisions into the nuclei `collect` takes, and re-pool a nucleus whose outline was reshaped.
  Done when a local test turns seeded review decisions into stored features through the server pooler with fake weights, a reshaped outline is pooled again, and no cloud job runs in tests.
  Depends on AILEARN-010.
  Size: M.

---

## 26 MLEVAL · Evaluation harness and promotion gate

- [x] MLEVAL-000 · Research check
  Confirm metrics and datasets (PQ, AJI, mIoU, NoC@85 and @90, ECE, FROC) and dataset licences.
  Done when an ADR lists the datasets and their allowed use.
  Refs [ADR 0093](adr/0093-evaluation-metrics-and-datasets.md).

- [x] MLEVAL-001 · Dataset registry and loaders
  MoNuSeg and PanNuke as reference only (in PathoSAM's training set), TNBC, CryoNuSeg, NuInsSeg as held-out, Lizard as native 20×, CAMELYON16 test slides for tumor maps.
  Done when loaders pass checksum and sample tests.
  Refs docs 20, 26, [ADR 0093](adr/0093-evaluation-metrics-and-datasets.md), [result](results/2026-10-18-dataset-loaders.md). Loaders exist for TNBC and NuInsSeg, and CAMELYON16 comes through `packages/test-fixtures`. The datasets behind a sign-in or without a published checksum moved to MLEVAL-010.

- [x] MLEVAL-002 · Geometric scorer
  4× supersampled centre sampling, PQ, AJI, F1, per-organ and per-tissue breakdowns.
  Done when the scorer reproduces POC numbers on the same inputs.
  Refs [`poc/server/tools/score_*`](https://github.com/fedasevich/pathlogy-poc/tree/master/server/tools), doc 26. Result: [geometric scorer reproduction](results/2026-10-18-geometric-scorer-reproduction.md).

- [x] MLEVAL-003 · Interactive protocol
  Realistic clicks (centroid with jitter), loose boxes, refinement clicks, NoC@85 and NoC@90.
  Done when the harness reproduces doc 26's held-out click and box numbers within tolerance.
  Size: L.

- [x] MLEVAL-004 · Typing and calibration evaluation
  Accuracy, balanced accuracy, confusion matrix with viewer-class mapping, ECE and band accuracy.
  Done when the harness reproduces doc 29's HoVer-NeXt numbers on the same fold.
  Result: [typing and calibration reproduction](results/2026-10-18-typing-calibration-reproduction.md).

- [x] MLEVAL-005 · Tumor map evaluation
  FROC and Dice on CAMELYON16 test slides.
  Done when the harness runs on at least three test slides on demand, before a tumor-map model is promoted ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Size: L.

- [x] MLEVAL-006 · Promotion gate
  A model version is promoted to a tier only when it meets thresholds per task, with the evaluation report stored in the registry.
  Done when a test promotion fails on a degraded model and passes on the reference one.
  Size: M.

- [x] MLEVAL-007 · Browser parity tests
  Quantised browser graphs must match server outputs within tolerance.
  Done when CI compares ONNX outputs to PyTorch on a fixed patch set.
  Size: M.

- [x] MLEVAL-008 · Site validation reports
  Run a model on a site's local validation set and produce a report with sensitivity and specificity, which feeds AIP-005.
  Done when a test produces the report for seeded data and the announcement of a validation reaches the home feed.

- [x] MLEVAL-009 · Evaluation dashboard
  Done when results from on-demand evaluation runs are published as a static report with trends ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Size: M.

- [x] MLEVAL-010 · Loaders for datasets behind a sign-in
  Loaders for PanNuke (Warwick publishes no checksum, so the first verified download becomes the reference), MoNuSeg (Google Drive), CryoNuSeg (Kaggle sign-in, licence still unknown) and Lizard (CoNIC registration), registered as in MLEVAL-001.
  Done when each loader passes checksum and sample tests against an archive in the dataset cache.
  Depends on MLEVAL-001. Split from MLEVAL-001, see [ADR 0093](adr/0093-evaluation-metrics-and-datasets.md).
  Size: L.

---

## 27 SET · Settings

Scopes: personal (follows the user), this device (stays with the computer), set by the lab (shown, locked). The full list is in mock §2.15 and the kit settings table.

- [x] SET-000 · Research check
  Done when the settings schema with scopes and defaults is written as an ADR from mock §2.15.
  Size: S.

- [x] SET-001 · Settings storage and resolution
  Server storage for personal and lab settings, device storage for device settings, resolution order lab locked, then personal, then device, then default. Typed schema shared by client and server.
  Done when unit tests cover resolution for every scope combination.

- [x] SET-002 · Settings modal shell
  Left navigation, scope badges legend, live application behind the dimmed backdrop, closes with Esc, the close button or a backdrop click. Opens with Cmd+comma and from the account menu (SHELL-012). The window keeps one stable size across sections and long sections scroll inside it, so moving between sections never resizes or moves it. The settings prototype reads the draft `getMySettings`. This task moves it onto `getMySettingLayers`, `setMySettingLayers` and `resolveSettings` of SET-001 (settings storage and resolution), adds the prototype's shortcuts and presets to the catalogue or to their own task, and deletes the draft and its handler.
  Done when component tests cover navigation and closing, and a test confirms the window's size is the same on every section.
  Refs [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

- [x] SET-013 · Settings screen on the layered settings
  SET-002 built the modal shell but left the screen on the draft `getMySettings`. Add the missing rows to the settings catalogue and the generated TypeScript (language, presets, signature, panel width, double-click, model warnings, hide panel, notice channel, shortcuts), move the screen onto `getMySettingLayers`, `setMySettingLayers` and `resolveSettings` of SET-001 (settings storage and resolution), and delete the draft and its handler.
  Done when API tests cover the new catalogue rows, a browser test changes a setting and reloads to find it, and no code calls `getMySettings`.
  Depends on SET-002.
  Size: M.

- [x] SET-014 · Save the display name
  SET-010 lets the user edit their name in Settings, Account, but no endpoint stores it, so the edit is lost when Settings reopens. Add a profile update endpoint for the display name with an audit event, call it from the Account section, and show the new name in the account menu and on report signatures.
  Done when API tests cover the update, its audit event and a refused empty name, and a browser test edits the name and finds it after a reload.
  Depends on SET-010.
  Size: S.
- [x] SET-015 · Settings show previews for layout choices and one scope legend instead of a label per row
  The owner's review of app.parfocal.eu on 2026-11-17 found choices such as Tools (left rail or bottom dock) offered as two words with a long sentence under them, where the mock showed small preview pictures of each layout, and every row repeating its scope (Personal, This computer) under it although the page has a legend on the left.
  Give every layout and appearance choice a small SVG preview of what it looks like, as the frozen mock does, show each row's scope as one icon that the legend explains, and make each row's explanatory sentence show once as SHELL-023 (notes show once and stay findable) and Fable's recommendation in the log describe.
  Done when every layout choice in Settings has a preview, no row prints its scope as text, and a browser test checks both on the Settings page.
  Size: M.

- [x] SET-003 · Display section
  Theme, slide brightness, density, patient names, lengths, magnification label, language (English only, shown disabled). Theme and initials only can also be changed from the account menu (SHELL-012).
  Done when tests confirm each setting changes the UI live.
  Size: M.

- [x] SET-004 · Layout section
  Tools rail or dock with previews, side panel width and hide, panel while moving, minimap mode, pinned slide strip (off by default, CASE-002).
  Done when tests cover each setting.
  Size: M.

- [x] SET-005 · AI and confidence section
  Wording with a live example, outline mode, model tiers per task, cutoff (lab, locked), inspector blocks (warnings, track record, calibration details).
  Done when tests cover each setting and the locked cutoff cannot be edited by a pathologist.
  Size: M.

- [x] SET-006 · Navigation and devices section
  Main device, wheel mode, double-click behaviour, speed per device, invert zoom, calibrate device. Camera feel picks a VIEW-045 (camera feel profiles) preset, Smooth, Precise or Instant, with overrides for coasting, animated jumps, zoom anchor at the cursor or the view centre, and objective detents (VIEW-046). A small live preview shows the chosen feel.
  Done when tests cover each setting and per-device speed persistence.
  Size: M.

- [x] SET-007 · Shortcuts section
  The rebinding editor from CMD-006, with the preset (viewer default, QuPath-like, Figma-like), filters for all, your changes and conflicts, and reset all. `?` opens Settings at this section. Its issue states sit in the row being edited: a key that already does something else offers to swap or take it, a key the browser keeps is refused with a request to pick another, and a key that changes a report needs ⌘ or ⌃. The Deciding group lists the keys of each decision style (GUIDE-015).
  Done when tests rebind a key and the keycaps update everywhere, and component tests cover the conflict, the reserved key and the safety rule.
  Depends on CMD-001, CMD-006. Refs mock 19, mock 21, mock: settings/conflict, mock: settings/reserved, mock: settings/safety, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: M.

- [x] SET-008 · Notifications section
  AI finished, replies, STAT assigned, STAT sound.
  Done when tests confirm the preferences gate notifications.
  Size: S.

- [x] SET-009 · Privacy and session section
  Initials while sharing, lock after (lab), patient banner (lab), sign out other devices.
  Done when tests cover each setting.
  Size: S.

- [x] SET-010 · Account section
  Name, role (lab), workspace (lab), signature block for reports.
  Done when tests cover editing and locked fields.
  Size: S.

- [x] SET-011 · Workspace settings console
  Workspace values for lock times, tiers, the default privacy mode, default classes, the default study template, and announcements, in the admin page (ADMIN-001).
  Done when permission tests restrict it to researchers with admin rights and changes are audited.
  Size: M.

- [ ] SET-012 · Idea: Home and worklist choice
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. There is one home and no worklist views.
  Users pick their home (launchpad or department dashboard, the dashboard is the default for lab leads), their worklist view (list, day or grid) and whether the case preview opens on select, unless an experiment pins them.
  Done when tests cover each choice and the experiment pin.
  Refs [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

---

## 28 CMD · Command palette and shortcuts

- [x] CMD-000 · Research check
  Done when STACK-014 is confirmed.
  Size: S.

- [x] CMD-001 · Key registry
  Every action registered once with id, default keys per preset, scope (global, viewer, review, annotate, worklist), chords (G then n), hold versus tap (Z, 180 ms), and input-focus awareness.
  Done when unit tests cover chords, hold and tap, scope precedence and typing in inputs.
  Size: M.

- [x] CMD-002 · Command palette
  Cmd+K from everywhere, fuzzy search over actions, places (projects, slides, areas, object IDs by any part of the full path) and settings, grouped results with keys shown, Enter runs the first, lab actions only in developer mode.
  Done when E2E finds and runs an action, a place and a setting.
  Refs mock 18.
  Size: M.

- [x] CMD-003 · `?` opens Shortcuts in Settings
  `?` and "Keyboard shortcuts" in the more menu open Settings at the Shortcuts section (SET-007). There is no separate read-only sheet, so reference and editing never disagree. The source badge per key (clinical, Figma, QuPath, ours) and every registered action appear there.
  Done when a test confirms `?` opens the section and every registered action appears in it.
  Refs mock 21, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: S.

- [x] CMD-004 · Key conflict check
  CI fails when two actions in overlapping scopes share a key. Resolves the Shift+L conflict between arrow and compare unlink, and P between polygon and worklist preview by scope.
  Done when the check runs in CI and the known conflicts are resolved.
  Size: S.

- [x] CMD-005 · Presets
  Viewer default, QuPath-like, Figma-like. Presets change tool keys only, and review keys stay.
  Done when tests switch presets and assert bindings.
  Size: S.

- [x] CMD-006 · Rebinding UI
  Click a key next to an action and press the new one. Defaults are marked, changed keys show the default and a reset. A key already used in the same scope offers to swap the two or to leave the other action without a key. Keys the browser keeps (⌘W, ⌘T, ⌘R, ⌘L and others) are refused with the reason. Actions that change the report (sign out) need ⌘ or Ctrl. Undo and Esc stay fixed. Sets are edited as sets: the modifier for the magnification keys, the first key of a chord such as G then a number, and arrows, WASD or IJKL for directions with a clash check. Any action can have a second key. Search by name, or press a key to find what it does. Every action in the key registry can be rebound, including the Annotate keys, Add a note (⇧N), zoom to selection (⇧F) and view history back and forward (Alt+Left and Alt+Right). Single-letter shortcuts can be switched off (WCAG 2.1.4), keys match by physical position so non-US layouts keep the map, Z can be tap, hold or both, and the map exports and imports as a file.
  Done when E2E rebinds J and the review HUD shows the new key, and tests cover a conflict swap, a reserved key, the modifier rule, a set, the single-letter switch and position matching on a Czech layout.
  Depends on CMD-001. Refs mock 19 and 21, [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: L.

- [x] CMD-007 · Every shortcut fires on the person's own keys
  DS-030 (every key hint from the key registry) made every hint follow the person's keys, but the decision answer keys (K, X, Y, N and the digits) and the note key still fire on the defaults, and the rail's Annotate (P), AI tools (A, the same key as overlays) and hide panel (]) buttons are not registry actions. Route them all through the registry and settle the A clash.
  Done when a test rebinds an answer key, the note key and Annotate, and each fires on the new key and not the old one, and a test proves no two actions in one scope share a default key.
  Depends on DS-030.
  Size: S.

---

## 29 DEV · Input devices and tablet layout

- [x] DEV-000 · Research check
  Check Gamepad API and WebHID support across target browsers and the SpaceMouse HID report format.
  Done when an ADR lists support and fallbacks.
  Size: S.

- [x] DEV-001 · Input abstraction
  Devices produce semantic intents (pan vector, zoom delta, next cell, keep, set type, not a cell, next area, peek, preset step) consumed by the viewer and review loop.
  Done when unit tests cover the intent mapping for every device in the kit device matrix.
  Size: M.

- [x] DEV-002 · Trackpad detection and gestures
  Two-finger pan, pinch zoom, two-finger click for negative point, no drag-to-pan requirement.
  Done when replayed traces from macOS and Windows trackpads produce the right intents.
  Size: M.

- [ ] DEV-013 · Wire two-finger click and Safari pinch to the viewer
  DEV-002 (trackpad detection and gestures) added the negativePoint and Safari pinch intents but no DOM listener produces them. Hook `pointerdown` and `contextmenu` for the two-finger click and `gesturestart`, `gesturechange` and `gestureend` for Safari, and record real Mac and Windows trackpad traces to replace the synthetic ones.
  Done when a browser test drives the listeners into each intent, and the trace fixtures are recorded on real hardware with a result file.
  Depends on DEV-002.
  Size: S.

- [x] DEV-003 · Gamepad support
  Left stick pans with speed by deflection, triggers zoom, shoulder buttons step presets, A keep, B next, X not a cell, D-pad set type, Start next area, hold Select for peek. Dead zones and per-device speed.
  Done when unit tests with a simulated gamepad cover each mapping.
  Size: M.

- [x] DEV-004 · SpaceMouse over WebHID
  Tilt pans, push and pull zoom, side buttons step presets or next cell and keep, full pull for peek, rotation off by default, permission prompt flow.
  Done when tests with recorded HID reports cover each mapping.
  Size: M.

- [x] DEV-005 · Device calibration
  Calibrate dead zones and speed.
  Done when tests confirm calibration values are stored per device.
  Size: S.

- [x] DEV-006 · Device legend on the canvas
  A card showing the current device's controls in the current context (read, review, annotate).
  Done when component tests render the legend for every device.
  Refs mock §2.13.
  Size: S.

- [x] DEV-007 · Footswitch mapping
  A footswitch sending a key maps to next cell.
  Done when a test confirms the default mapping.
  Size: S.

- [x] DEV-008 · Tablet layout
  Top bar with larger targets, floating dock with 56 px targets, inspector as a bottom sheet with peek, half and full heights, review buttons of 52 to 60 px.
  Done when visual tests at 1024×1366 match kit W8 and the mock tablet tab.
  Size: M.

- [x] DEV-009 · Pen and touch separation
  The pen draws with the active tool, the finger pans, palm rejection by pointer type, double tap on the pen switches to the last tool, side button erases.
  Done when Playwright pointer-type tests confirm a finger never draws in Annotate.
  Size: M.

- [x] DEV-010 · Bottom sheet interactions
  Drag between heights, swipe left for the next cell.
  Done when touch tests cover each gesture.
  Size: S.

- [x] DEV-011 · Touch targets audit
  Done when an automated check confirms targets of at least 24 px on desktop and 44 px on tablet layouts.
  Size: S.

- [x] DEV-012 · Devices drive the viewer through intents
  DEV-001 maps every device's input to intents in `apps/web/src/devices/intents.ts` with the DEV-005 calibration, but the viewer still reads wheel and keys directly. Route the slide stage and review loop through the intents, so a saved speed or dead zone changes the viewer, without changing today's feel at default calibration.
  Done when a browser test changes the wheel speed in Settings and sees a smaller zoom step, and the wheel, pinch and review key specs pass unchanged.
  Depends on DEV-001, DEV-005.
  Size: M.

---

## 30 NOTIF · Notifications

- [x] NOTIF-000 · Research check
  Done when STACK-036 is confirmed.
  Confirmed in [ADR 0074](adr/0074-notifications-as-rows-with-an-email-outbox.md) on 2026-10-18.

- [x] NOTIF-001 · Notification service
  Events (mention, reply, review task assigned, model run finished or paused, upload done, disagreements ready, task signed off, emergency access to a clinical project for its owners) to in-app, email and realtime channels by preference.
  Done when tests cover routing by preference and tenant isolation.
  Built as [ADR 0074](adr/0074-notifications-as-rows-with-an-email-outbox.md) says. Realtime delivery waits for STACK-024.

- [x] NOTIF-002 · The bell
  The bell in the top bar opens a panel over the current page with For me, Mentions and Jobs, each with its unread count, Unread only, Mark all read and See all. Opening an item marks it read and goes to the exact place. The bell is the only place for mentions, and the sidebar has no Mentions entry.
  Done when component tests cover the filters, the counts, marking one read and marking all read, and E2E opens a mention from the bell on Home and lands on the thread.
  Depends on NOTIF-006. Refs mock: notifs/panel, doc 41, [ADR 0053](adr/0053-ai-results-review-direction.md).
  Size: M.

- [ ] NOTIF-003 · Idea: STAT banner
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. There are no STAT cases in review tasks.
  A banner on any screen outside an open case when a STAT case is assigned, with an optional sound. While a slide is open nothing is shown (NOTIF-008).
  Done when E2E assigns a STAT case and the banner appears in another session, and does not appear in a session that has a case open until it leaves the case.
  Size: M.

- [x] NOTIF-004 · Email templates without PHI
  Done when tests confirm subjects and bodies contain no patient identifiers and link to the app.
  Refs [ADR 0039](adr/0039-email-through-resend-with-phi-rules.md), [ADR 0091](adr/0091-notification-catalogue-and-targets.md).

- [x] NOTIF-005 · Digest and quiet hours
  Done when tests cover batching and quiet hours.
  Refs [ADR 0092](adr/0092-email-digest-and-quiet-hours.md).


- [x] NOTIF-006 · Event catalogue with deep links
  Every notification has a kind from a documented catalogue and a target link to the exact place: a slide at an object, a thread, a task, a job, an evaluation or a failed delivery. Kinds include mention, reply, task assigned, task due soon, model run finished, run paused, upload done, disagreements ready, task signed off, result set added by a webhook and integration down.
  Done when a test checks every catalogue kind has a target and a template, and API tests resolve each target for its recipient.
  Depends on NOTIF-001. Refs kit W52, kit Flow 18, [ADR 0091](adr/0091-notification-catalogue-and-targets.md). Thread and delivery targets resolve in COLLAB-002 and REMOTE-003, which do not exist yet.

- [x] NOTIF-007 · Inbox API
  List notifications by kind and read state, mark one or many as read, and mute a project, a review task or a case so its events stop pushing and emailing that person. Muted events stay in the inbox under a filter and out of the bell's count. Mentions, emergency access and kinds that hand the person work (task assigned, task due soon) still get through as normal notifications.
  Done when API tests cover filters, bulk read, muting and tenant isolation.
  Depends on NOTIF-006. Refs kit W53, [ADR 0119](adr/0119-inbox-mutes-for-projects-tasks-and-cases.md) (inbox mutes), which widened the case mute to projects and tasks since [ADR 0053](adr/0053-ai-results-review-direction.md) made cases optional.

- [x] NOTIF-008 · Hold notifications while reading
  While a person has a slide open, notifications are stored but nothing interrupts them: no toast, banner or sound, mentions included. When they leave the slide, what arrived is released in order. The client reports when a slide is opened and closed, and a stale report expires after the lab idle time.
  Done when tests deliver events while a slide is open and prove nothing is pushed until the slide closes, then everything arrives in order, and an expired open state releases them.
  Depends on NOTIF-001, COLLAB-007. Refs ADR 0023.
  Size: M.

---

## 32 EXP · Experiments, analytics and surveys

- [x] EXP-000 · Research check
  Done when STACK-033 is confirmed and the event taxonomy is written as an ADR.
  Size: S.

- [x] EXP-001 · Feature flag service integration
  Flags evaluated server and client side, per tenant, role and user, with a kill switch.
  Done when tests cover targeting rules.
  Size: M.

- [x] EXP-002 · PHI-free event taxonomy
  Events for navigation, review decisions, tool use and task boundaries, with ids only.
  Done when a schema test rejects events with free text fields.
  Size: S.

- [ ] EXP-003 · Idea: Home and worklist experiments
  Idea since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. The home and worklist variants it tested are ideas.
  Assignment, exposure events and metrics (time to open the first case, cases per hour, preference) for the lab leads' default home and for whether the case preview opens on select.
  Done when tests confirm stable assignment and correct exposure logging.
  Refs [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.

- [x] EXP-004 · Layout experiments
  Left rail against bottom dock, moving minimap against pinned (kit decisions D6 and D8).
  Done when the experiments are configured and the analysis query exists.
  Size: M.

- [x] EXP-005 · In-app SUS and SEQ surveys
  SEQ after defined tasks, SUS after a number of sessions, rate-limited and dismissible.
  Done when tests cover triggering and storage without PHI.
  Size: M.

- [x] EXP-006 · Task timing for KPIs
  Measure time per sign-out, per area and per cell reviewed, chrome coverage at runtime, and reading-time estimate accuracy.
  Done when a KPI dashboard shows seeded data against the kit targets.
  Size: M.

- [x] EXP-007 · Consent and opt-out
  Analytics opt-in or opt-out per tenant policy and per user.
  Done when tests confirm no events are sent after opt-out.
  Size: S.

- [x] EXP-008 · Moderated test support
  A study mode that loads public slides (CAMELYON16) with scripted tasks and records timing, for the usability plan in the kit. Round 4 tests the cell findings: open the zone where the AI is least sure, answer 4 unsure cells (round 1 wording, so the rounds compare) and change a cell you can see is a lymphocyte.
  A running round keeps its screens and tasks frozen so its sessions compare, and prototype changes start the next round.
  Done when the ten pilot tasks in the kit test plan can run end to end in study mode, with the task set editable without a deploy.
  Refs kit Usability test plan, [`poc/study/`](https://github.com/fedasevich/pathlogy-poc/tree/master/study), [ADR 0013](adr/0013-cell-findings-shortcuts-and-ai-on-upload.md).
  Size: L.

- [x] EXP-009 · Study session replay
  In study mode only, record the screen as a DOM recording plus a pointer and key log, with every text field masked. Serve the recorder from our own origin under a neutral name and warn on the start screen when it did not load, because ad blockers block session-recording scripts by URL. Upload in batches at task boundaries and every minute, not every few seconds, because each upload is a storage write. Results show a replay with task chips, a strip of task spans, dead clicks and reloads, and a pointer-only fallback that rebuilds screens from the logged state when the DOM recording is missing.
  Done when E2E records a scripted session and replays it with task jumps, a blocked recorder produces the start-screen warning and a working pointer-only replay, and a test confirms no unmasked text reaches the recording.
  Depends on EXP-008. Refs [`poc/study/`](https://github.com/fedasevich/pathlogy-poc/tree/master/study), [ADR 0012](adr/0012-ux-round-2-prototype-revisions.md).
  Size: L.

- [x] EXP-010 · Study task guard
  A study task can name destinations that are clearly wrong for it, for example leaving the case once a task has started there, or leaving the upload window in an upload task. Going there is blocked with a visible message that says where the task happens. A navigation that completes the task is never blocked, and every blocked attempt is logged and counted per task.
  Done when E2E covers a blocked attempt with its message and log entry, a completing navigation that passes, and a task with no guard.
  Depends on EXP-008. Refs [`poc/study/public/study.js`](https://github.com/fedasevich/pathlogy-poc/blob/master/study/public/study.js), [ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md).
  Size: M.
- [x] EXP-013 · The usability survey appears only when it makes sense
  EXP-005 (in-app SUS and SEQ surveys) showed the ten-question SUS card over the project slide list in production while the owner was exploring, which reads as an interruption. Show SUS only at a natural pause, such as right after a review task is submitted or a session ends, never on top of a list or the viewer while the person works, never in the first sessions, at most once per person per study period, and only when the workspace or a study turned surveys on. SEQ stays right after the defined task it asks about.
  Done when unit tests cover each trigger and suppression rule, and a browser test finds no survey on the slide list or the viewer during work and finds it after submitting a review task when surveys are on.
  Size: S.

- [x] EXP-011 · Analytics policy per workspace and per person
  EXP-007 lets each device opt out of usage analytics. Add a workspace policy in Admin (on, off, or each person chooses) in the lab settings layer, keep the person's choice in their own layer so it follows them across devices, and let the workspace policy win over the person.
  Done when tests show no events are sent when the workspace turns analytics off whatever the person chose, and a person's opt-out holds on a second device.
  Depends on EXP-007.
  Size: S.

- [x] EXP-012 · Task timer in the review flows
  EXP-006 added a task timer and four ids-only timing events behind the analytics opt-out, and a KPI dashboard on seeded data, but nothing starts or stops the timer. Start and stop it in the guided review, the full viewer, the zone gallery, focus mode and sign-out, sample chrome coverage in the viewer, and feed the dashboard from the real events.
  Done when a browser test reviews a slide and signs it out and the timer's events carry the slide, area and cell times, and no event is sent after opt-out.
  Depends on EXP-006.
  Size: S.

---

## 34 OPS · Infrastructure and operations

- [x] OPS-000 · Research check
  Done when STACK-029, STACK-030 and STACK-032 are confirmed.
  Size: S.

- [x] OPS-001 · Base infrastructure as code
  OpenTofu for the zone settings, the R2 buckets and the Zitadel project and login apps, one root per environment ([ADR 0287](adr/0287-one-opentofu-root-per-environment-over-a-shared-module.md), one OpenTofu root per environment). Workers, Durable Objects, the app hostnames with their certificates, Neon and Modal resources are defined in their own config ([ADR 0289](adr/0289-opentofu-owns-buckets-zone-settings-and-zitadel-only.md), what OpenTofu owns).
  Done when `tofu plan` is clean for production and a policy check passes ([ADR 0288](adr/0288-conftest-checks-the-opentofu-code-and-every-plan.md), conftest checks the code and every plan).
  Refs [ADR 0050](adr/0050-deploy-pipeline-and-previews.md) for how this task is shaped.
  Size: L.

- [x] OPS-002 · Deploy definitions
  Wrangler config for the edge Worker and Pages, Modal app definitions for the API, ingest and ML functions, and the deploy scripts CI runs ([ADR 0003](adr/0003-pilot-platform-architecture.md)).
  It also owns the app hostnames as Workers Custom Domains and an idempotent script that makes sure the Neon branches exist in the projects the owner made in the Vercel dashboard, and it reads the bucket, origin and login app of an environment from `infra/tofu/tofu.sh <root> output -json` ([ADR 0289](adr/0289-opentofu-owns-buckets-zone-settings-and-zitadel-only.md), what OpenTofu owns).
  The ingest function takes its memory from `INGEST_MEMORY_MIB` in `parfocal_ingest.settings`, 2 GiB since RSET-012 (large result files in bounded memory) and [ADR 0128](adr/0128-result-files-stream-through-a-byte-scanner-into-cell-columns.md) (result files stream through a byte scanner into cell columns), and the bounded cell import benchmark is repeated on Modal once it runs there.
  Done when CI recreates a drill environment from git alone.
  Refs [ADR 0050](adr/0050-deploy-pipeline-and-previews.md) for how this task is shaped.
  Size: L.

- [x] OPS-003 · Environments
  Local, a preview per pull request (Workers preview version, Modal environment, Neon branch, bucket prefix) with seeded data, and production from `main`, scaling to zero wherever the platform allows ([ADR 0003](adr/0003-pilot-platform-architecture.md)).
  There is no staging environment ([ADR 0331](adr/0331-no-staging-environment.md), no staging environment).
  Done when a pull request gets a working preview URL and closing it deletes its branch, environment and prefix.
  Refs [ADR 0050](adr/0050-deploy-pipeline-and-previews.md) for how this task is shaped.
  Size: L.

- [x] OPS-004 · Database operations
  Migrations in deploy, Neon's pooler, autovacuum tuning for annotation tables, a Neon read replica for reporting.
  Done when a load test with bulk annotation inserts keeps p95 API latency under budget.
  Size: L.

- [ ] OPS-005 · Continuous deployment
  Main to production automatically, database migration safety checks, rollback. Tagged releases with approval come back with OPS-014 (prepare production for the first real user) ([ADR 0331](adr/0331-no-staging-environment.md), no staging environment).
  Done when a rollback drill on production succeeds.
  Refs [ADR 0050](adr/0050-deploy-pipeline-and-previews.md) for how this task is shaped.
  Size: L.

- [ ] OPS-006 · Observability stack
  Traces, metrics, logs, dashboards for API, workers, GPU, ingest, tiles, realtime, plus frontend real-user monitoring of viewer frame times. Export is on only in production, where these tests run ([ADR 0005](adr/0005-external-sends-only-in-production.md)).
  Done when dashboards exist and a synthetic error appears in alerting.
  Size: L.

- [x] OPS-018 · SLI events from the workers, a realtime SLI and traces
  OPS-006 (observability stack) counts API requests and edge tile fetches in the slide bucket and reads ingest and pre-read times from job rows, but the ingest and GPU workers send no SLI events of their own, realtime has no SLI, requests go out as log records rather than spans and metrics, and hand-started model runs count as pre-reads.
  Done when the ingest and GPU workers and realtime write SLI counts the alert cycle reads, only pre-reads count toward the pre-read SLO, and a test on fakes covers each.
  Depends on OPS-006.
  Size: M.

- [ ] OPS-007 · Alerting and on-call
  SLOs for availability, tile latency, ingest time, pre-read time. Alerts routed to on-call. A security alert fires on any audit event whose actor and target workspaces differ, as the first tabletop exercise asked ([tabletop-exercise.md](compliance/tabletop-exercise.md)). Fault-injection tests in a drill environment switch export on through the override ([ADR 0005](adr/0005-external-sends-only-in-production.md)).
  Done when each SLO has an alert tested by fault injection.
  Size: M.

- [ ] OPS-008 · Backups and disaster recovery
  Recovery point and time objectives, cross-region backup copies within the residency rules, a documented and rehearsed restore.
  Done when a DR drill restores a drill environment from production's backups within the objective.
  Depends on SEC-014.
  Size: L.

- [x] OPS-009 · Storage lifecycle and cost controls
  Tiering for old slides, GPU scale to zero, budgets and alerts per environment.
  Done when cost dashboards exist and lifecycle rules are tested in a drill environment.
  Account-level caps and alerts were set on 2026-10-31 under [ADR 0115](adr/0115-production-access-and-spend-caps.md), with the table in [knowledge/platform.md](knowledge/platform.md). Budgets per environment, cost dashboards and lifecycle rules are still open.
  Size: M.

- [x] OPS-019 · A Zitadel adapter and a command for tenant provisioning
  OPS-010 provisions and deprovisions a tenant against local Postgres, MinIO and a fake identity provider in `apps/api/src/parfocal_api/tenant_provisioning.py`. A real Zitadel adapter and a command-line entry point are still missing.
  Done when the command provisions and deprovisions a tenant against the local Zitadel from FOUND-009 (make dev) in a test, and its runbook names the drill environment run.
  Depends on OPS-010.
  Size: S.

- [x] OPS-010 · Tenant provisioning automation
  Create a tenant with region, IdP organisation, buckets, keys and defaults in one command.
  Done when a test provisions and deprovisions a tenant in a drill environment.
  Size: L.

- [x] OPS-011 · Status page and maintenance mode
  Done when maintenance mode shows a banner and blocks writes, tested in local dev.
  Size: M.

- [ ] OPS-012 · Load and soak testing
  Concurrent viewers, uploads and jobs at pilot scale times three.
  Done when a load test report meets the SLOs.
  Depends on TEST-010.
  Size: L.

- [ ] OPS-013 · Email routing for support and security (on hold)
  Turn on Cloudflare Email Routing for the `parfocal.eu` zone and forward `support@parfocal.eu` (the Contact support link of INGEST-018, ingest failure UX) and `security@parfocal.eu` (the security contact of the [incident response runbook](compliance/incident-response.md)) to the owner's inbox. Email Routing is free. Adding its MX and SPF records and the two rules is an additive production write under [ADR 0151](adr/0151-standing-approval-for-production-within-30-dollars.md) (standing approval within $30 a month). Check first that the zone has no MX record of its own, and stop and ask if it does, because replacing one is not additive. The owner verifies the destination address once by opening Cloudflare's verification email, and that step alone needs the owner. Add a `SECURITY.md` that names `security@parfocal.eu`, a row in `knowledge/platform.md`, and log the production change.
  Done when a test email to each address reaches the owner's inbox and the log records the records and rules added.
  Needs: owner.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: S.

- [ ] OPS-014 · Prepare production for the first real user
  There is no staging environment, now or later ([ADR 0331](adr/0331-no-staging-environment.md), no staging environment). The environments are local development and production. What staging was to guard is done in production itself before the first real user's data enters it, where the first real user is the first pilot user other than the owner. No account is made for such a user until this is ticked.
  Set `PARFOCAL_GPU_REGION=eu` in the deploy environment so GPU pools are pinned to the EU again before any real patient slide is uploaded ([ADR 0407](adr/0407-gpu-pools-run-in-any-region-until-real-data-arrives.md), GPU pools run in any region until real data arrives).
  Delete the six role test accounts of [ADR 0434](adr/0434-role-test-accounts-are-created-by-script.md) (role test accounts are created by script) from Zitadel and remove the `SEED_ROLE_EMAILS` variable, with the owner's yes for each delete.
  Set `lock_tenant_objects = true` in the OpenTofu environment module so the seven day lock on `t/` is back before real data arrives ([ADR 0429](adr/0429-the-tenant-object-lock-is-off-until-a-real-user.md), the tenant object lock is off until a real user).
  Move production's slides from the shared bucket `parfocal-dev` to `parfocal-prod`. Take the E2E account with its shared password out of production's user directory. Empty production of fixture and test data. Deploy production only from a tag with approval ([ADR 0050](adr/0050-deploy-pipeline-and-previews.md), deploy pipeline and previews). End the standing yes to reset production in `AGENTS.md`. Remove the unused `staging` OpenTofu root, asking the owner before anything in the cloud is deleted. Set `app.parfocal.eu` to `production` in `infra/app-environments.json`, drop `SEED_AGENT_EMAILS` and delete the agent test account `agent-walk@parfocal.eu` ([ADR 0397](adr/0397-agents-sign-in-to-the-dev-app-as-a-seeded-test-account-by-script.md), agents sign in to the dev app as a seeded test account by script).
  Done when production deploys only from a tag with approval, production holds no test account and no fixture or test data, its slides live in `parfocal-prod`, the `staging` root is gone and `AGENTS.md` no longer carries the reseed yes.
  Size: L.

- [x] OPS-015 · Make draft calls safe in production
  Production went live with v0.1.5, and the web app still calls draft operations from `packages/api-client/src/draft` that only the fake backend answers, so screens 404, toast or hang on Loading. Write an inventory in `knowledge/` of every draft operation, the screen that calls it, whether the real API has an equivalent and a priority. When the fake API is off, a draft call answering 404 or 405 becomes one recognisable "not available yet" error: queries give the screen an empty or notice state without a retry or toast, a mutation shows one "Not available yet" toast, and a shared notice covers screens that are draft only. Build the real `GET /api/me/jobs` and `GET /api/me/checklist` from stored data and move them from draft to the generated client. The other drafts stay listed in the inventory.
  Done when unit tests cover the 404 path, API tests cover both new routes, and the home page in production no longer calls a missing route.
  Size: M.
- [x] OPS-016 · A real browser checks the deployed app after every deploy
  v0.1.4 shipped a home page that showed a broken screen to a signed-out visitor instead of the sign-in, because every check ran on the fake backend and the deploy smoke only fetches URLs. After each production deploy, a headless browser opens app.parfocal.eu signed out and expects the Zitadel sign-in, then signs in as a dedicated smoke account whose password is a GitHub environment secret, opens home, a workspace, a case and the viewer, and fails the run on a console error, a failed `/api` call or a visible error screen. The smoke account and its secret are created only after the owner's yes.
  Done when the deploy workflow runs it, a deliberately broken build fails it in a test run, and its screenshots are kept as run artifacts.
  Depends on OPS-002. Size: M.
- [x] OPS-017 · Switch each area from the fake to the real API
  OPS-015 (make draft calls safe in production) lists every draft operation with a priority. Once the UI of an area is finished on the fake, switch that area in one change: build its routes so they return what each draft's Zod schema says, regenerate the client, delete its drafts and fake branches, and run its `@real` specs on the local stack ([ADR 0295](adr/0295-ui-first-on-fakes-then-switch-each-area-to-the-real-api.md), UI first on fakes, then each area switches). Start with review, then annotate, then projects and upload, until no screen the showcase seed shows calls a draft. Split one task per area when the first one starts.
  Done when, for each area, API tests cover each new route, its `@real` specs pass on the real API, its count in TEST-038 (draft call ratchet) is zero, and the seeded production app shows no "not available yet" on its screens.
  Depends on OPS-015, TEST-026, TEST-040. Size: L.
- [x] OPS-021 · Review area on the real API
  Switch the review area: `listReviewObjects`, `getSlideAgreement`, `getTaskDisplay`, `getDisagreementQueue`, `getMyAdjudication`, `decideAdjudication`, `updateQueuedObject` and whatever else `node scripts/draft-calls.ts` counts under review. Build each route from stored data so it returns what the draft's Zod schema says, add API tests for every route, regenerate `openapi.json` and the client, move the operations out of `packages/api-client/src/draft`, keep the fake answering the now-real operations, and update the area map in `scripts/draft-calls.ts` and the table in `knowledge/draft-calls.md`. Part of OPS-017 (switch each area from the fake to the real API).
  Done when the review count is zero, API tests cover each new route, and guided review with a decision works on `pnpm dev` with the fake off against the seeded local API.
  Depends on OPS-015. Size: L.
- [x] OPS-022 · Viewer area on the real API
  Switch the viewer area: `getSlideAiProgress`, `getSlideResultStats`, `getResultSetTyper`, `listSlideThreads`, `listThreadComments`, `typeOutlines`, `listAnnotationLayers` and the rest counted under viewer. Build each route from stored data so it returns what the draft's Zod schema says, add API tests for every route, regenerate `openapi.json` and the client, move the operations out of `packages/api-client/src/draft`, keep the fake answering the now-real operations, and update the area map in `scripts/draft-calls.ts` and the table in `knowledge/draft-calls.md`. Part of OPS-017 (switch each area from the fake to the real API).
  Done when the viewer count is zero, API tests cover each new route, and the full viewer and the annotate view open a seeded slide with the fake off and show no "not available yet".
  Depends on OPS-021 (review area on the real API). Size: L.
- [x] OPS-023 · Project and upload area on the real API
  Switch the project area: `getProjectOverview`, `listProjectSlides`, `getProjectImports`, `getUploadBatch`, `getProjectScopeOptions`, `getReviewTaskDefaults`, `requestProjectAccess` and the rest counted under project. Build each route from stored data so it returns what the draft's Zod schema says, add API tests for every route, regenerate `openapi.json` and the client, move the operations out of `packages/api-client/src/draft`, keep the fake answering the now-real operations, and update the area map in `scripts/draft-calls.ts` and the table in `knowledge/draft-calls.md`. Part of OPS-017 (switch each area from the fake to the real API).
  Done when the project count is zero, API tests cover each new route, and the project page, upload and new task work with the fake off against the seeded local API.
  Depends on OPS-022 (viewer area on the real API). Size: L.
- [x] OPS-024 · Models, reports, team and admin areas on the real API
  Switch the remaining areas: the model run defaults and moves, the lab model connection, the evaluation and clinical reports with co-sign, the team workload, the admin console reads and the invite preview. The sign-in drafts that Zitadel replaced are deleted with their screens' dead branches instead of built. Build each route from stored data so it returns what the draft's Zod schema says, add API tests for every route, regenerate `openapi.json` and the client, move the operations out of `packages/api-client/src/draft`, keep the fake answering the now-real operations, and update the area map in `scripts/draft-calls.ts` and the table in `knowledge/draft-calls.md`. Part of OPS-017 (switch each area from the fake to the real API).
  Done when `node scripts/draft-calls.ts` prints a total of zero, API tests cover each new route, and no screen the showcase seed shows calls a draft.
  Depends on OPS-023 (project and upload area on the real API). Size: L.
- [x] OPS-025 · The viewer typing tool on a GPU typer runner
  OPS-022 (viewer area on the real API) left `typeOutlines` as the one viewer draft, because no GPU runner types outlines. Add a typer runner to the GPU pool in `workers/ml/src/parfocal_ml/modal_pool.py` that types the outlines it is sent with `parfocal_ml/typer.py`. Add `POST /api/slides/{slide_id}/outline-types`, which reaches the runner through the warm gate the way `view_maps.py` does. It needs slide reading, refuses while the AI is hidden, answers 503 when no worker answers, and is audited. Then delete the draft. Part of OPS-017 (switch each area from the fake to the real API).
  Done when the viewer draft count is 0, API tests cover the route with a fake runner, and an ML test covers the runner.
  Depends on OPS-022. Size: M.
- [x] OPS-026 · Export and publish the HoVer-NeXt typer for the viewer
  OPS-025 (the viewer typing tool on a GPU typer runner) built the `outline-types` runner, but no HoVer-NeXt `typer.onnx` export exists in model storage, so the route answers 503 `typer-offline` in production. Export the typer head to ONNX on the Mac, check it against the PyTorch output on a small fixture, and publish it with its checksum where the embedder pool loads models, through the same path as the other published artifacts.
  Done when a parity test passes within the tolerance the other exports use, the artifact and checksum are published, and the deployed route types one outline on a seeded slide.
  Depends on OPS-025. Size: M.
- [ ] OPS-036 · View maps and tumor maps open a seeded slide from the folder beside its original
  Seeded showcase slides keep their original and `levels.json` in a shared sample folder (`samples/camelyon16/<label>/`), but the view map runner and the tumor map job open slides only from `t/{tenant}/s/{slide}/`, so both fail on them with `tumor-map-slide-missing`. Carry the folder beside the slide's `original_key` in the view map call and in the tumor map job input, the way OPS-026 (export and publish the HoVer-NeXt typer) did for the typer, and open the slide from it.
  Done when ML tests map a view tile and run a tumor map on a slide stored in a sample folder, API tests show the folder sent in the view map call and the tumor map job input, and a view map and a tumor map run on a seeded slide on app.parfocal.eu after a deploy.
  Depends on OPS-026. Size: S.
- [x] OPS-035 · Agents get a signed-in session on the dev app
  The owner asked on 2026-11-18, answering decision 147 (how an agent checks the viewer typing tool), for a way for local agents to use a seeded account on `app.parfocal.eu` without typing a password into a browser ([ADR 0397](adr/0397-agents-sign-in-to-the-dev-app-as-a-seeded-test-account-by-script.md), agents sign in to the dev app as a seeded test account by script). `scripts/agent_session.py` posts a test account's password from `~/.config/parfocal/agent-account.env` (mode 600) to `/api/auth/sign-in`, refuses hosts not declared development in `infra/app-environments.json`, accounts not listed there and accounts holding any workspace outside the seeded ČVUT ones, and saves a Playwright storage state. The seed seats `SEED_AGENT_EMAILS` as admin researchers and project owners in the seeded workspaces.
  Done when script tests cover each refusal against a local HTTP server, a seed test covers the agent seat, and after the owner's step in decision 153 (the one-time owner step for the agent test account) one run against `app.parfocal.eu` saves a session that opens a seeded slide in Playwright.
  Depends on OPS-016. Size: S.
- [x] OPS-027 · A project access request notifies the owner
  OPS-023 (project and upload area on the real API) stores a request for project access as a `project.access-asked` audit event, but nobody is told. Add a `project-access-asked` notification kind, send it to the project owner, and let the owner add the person from it with one action.
  Done when the owner gets an inbox entry for a request, an API test covers sending and adding, and asking twice still makes one request.
  Depends on OPS-023. Size: S.
- [ ] OPS-020 · Pin storage, database and Modal functions per region
  SEC-005 (data residency enforcement) makes every job claim respect the tenant region once `PARFOCAL_RESIDENCY=enforced` is set ([ADR 0345](adr/0345-job-claims-respect-the-tenant-region.md), job claims respect the tenant region behind one switch). Before the switch goes on, deploy the ingest function and the GPU pools with a Modal `region` per tenant region, give EU tenants an R2 bucket in the EU jurisdiction with their objects copied, move or add a Neon project in an EU region, and pin Durable Objects to the EU jurisdiction. Each step raises spend or replaces production resources, so each is asked of the owner. This is the PHI trigger of [ADR 0003](adr/0003-pilot-platform-architecture.md) (pilot platform architecture).
  Done when production runs with the switch on, a worker in each region logs its `MODAL_REGION`, and an EU tenant's slide, rows and GPU work stay in the EU as checked from each provider's console.
  Depends on SEC-005. Size: L.
- [x] OPS-028 · The API answers its first call after idle in under 3 s
  Closed on 2026-11-18 under decision 145 (no warm API container), where the owner accepted 2 to 6 s on the first call after idle. The cut cold start measured 2.18, 6.39 and 3.99 s after idle, and further cuts are optional.
  The production click-through on 2026-11-17 waited about 10 s for every call after the API had been idle for more than its 300 s scale-down window, because Modal starts a new container and the app imports everything before it answers. Warm calls to `/api/status` took 0.8 to 1.6 s from Europe.
  Measure where the cold start goes (container start, imports, database pool, first query), then cut it at no monthly cost, for example with Modal memory snapshots, lazy imports of heavy modules such as image and ML libraries in the web function, and a lighter web image. Keep min_containers at 0 and record the measured cost of any longer scale-down window before changing it.
  Done when a result file reports the cold start before and after, measured from outside against the deployed app at least three times each, and the first call after idle answers in under 3 s.
  Size: M.
- [x] OPS-029 · A queued job starts a worker in the deployed app
  The click-through of app.parfocal.eu on 2026-11-17 created a review task and its guided review stayed on "Loading the review", because `/objects` answered 409 review-order-not-ready for ever. The Modal `ingest` function runs every queued job kind (ingest, result import, link fetch, remote inspect and copy, review order, patch export), but nothing in the deployment spawns it and it has no schedule, so queued jobs wait until someone runs it by hand.
  After the API enqueues a job, spawn the `ingest` function, at most once per few seconds per container like the events spawner, and add a schedule as a backstop that drains anything left. Keep min_containers at 0. The guided review shows "Preparing this slide" with progress while the order is not ready, and an error with a retry when it failed, instead of an endless loader.
  Done when a unit test proves enqueueing spawns the function once within the gap, a deploy test lists the schedule, and on the deployed app a new review task opens its first slide's objects within a minute of being sent, recorded in the log.
  Size: M.
- [x] OPS-030 · A warm API call answers in under 300 ms
  After v0.5.0 was deployed on 2026-11-17, warm calls to app.parfocal.eu measured from Europe took 0.95 s for `/api/status`, 2.4 s for `/api/me`, 3.8 s for `/api/projects` and 7.5 s for `/api/me/home`, one at a time, so neither the cold start (OPS-028) nor the session lock (IAM-031) explains them. Likely causes are many database round trips per request between Modal and Neon in different regions, IAM-031's extra short transactions, and N+1 queries in the home and project lists. Decision 140 (region) is still open.
  Add a Server-Timing header with database time, query count and handler time to every API answer, measure the slow routes on the deployed app, find where Modal runs and where Neon runs, and cut the time at no added monthly cost: fewer round trips per request (one transaction for the session check where safe, batched or joined queries, no N+1), pool settings, and moving Modal next to Neon if region selection costs nothing extra on the current plan. Record the before and after numbers in a result file.
  Done when a result file reports Server-Timing for the ten slowest routes before and after, measured on the deployed app, and warm `/api/me`, `/api/projects` and `/api/me/home` each answer in under 300 ms at the median of ten calls.
  Size: M.
- [x] OPS-031 · Move the API and database to the EU
  Decision 140 (moving production's API and database to Europe) chose option A without the warm container. Create a Neon project in Frankfurt (`aws-eu-central-1`) on the Free plan with the same roles and pooler setup, run the migrations and reseed it under [ADR 0390](adr/0390-app-parfocal-eu-is-a-development-environment.md) (the deployed app is dev). Deploy the Modal web function under a new name with `region="eu"` and `routing_region="eu-west"`, point the edge `API_ORIGIN`, the Modal secrets and the GitHub production environment at the new function and database, and leave ingest, events and GPU functions unpinned. A slice of OPS-020 (pin storage, database and Modal functions per region) without the R2 EU jurisdiction or GPU parts. The old US Neon project is deleted only after the owner's separate yes.
  Done when a warm signed-in call measured from Europe is in the result file, the web function logs an EU `MODAL_REGION`, and the app reads and writes a Neon database in Frankfurt.
  Size: M.
- [x] OPS-032 · Slides in an EU jurisdiction bucket
  The bucket `parfocal-dev` holds the deployed app's slides with only the best-effort `eeur` hint, and a jurisdiction cannot be added to an existing bucket ([server region options](results/2026-11-17-server-region-options.md)). Create a bucket in the `eu` jurisdiction through OpenTofu, copy the objects, point the Worker binding (`jurisdiction: "eu"`), the S3 endpoint `<account>.eu.r2.cloudflarestorage.com` and bootstrap's config at it, and keep the old bucket until the owner's separate yes. While both exist storage costs about $0.43 a month more, so ask the owner before the copy.
  Done when the deployed app reads and writes slides in the EU bucket, `wrangler r2 bucket info` shows the `eu` jurisdiction, and a deploy test covers the binding and the endpoint.
  Size: M.
- [x] OPS-033 · Home under 500 ms and a slide opens in under 3 s on the deployed app
  After OPS-031 (the API and database moved to the EU), a walk of app.parfocal.eu on 2026-11-17 measured `/api/me/home` at 2.4 s with 59 queries, `/api/me/notification-preferences` at 29 queries and `/api/me/review-tasks` at 32, most calls at 9 to 12 queries in 2 transactions, one web container about 7 times slower than the other on `/api/status`, and a slide that showed "Loading the slide" for more than 10 s. Batch the N+1 reads in those three routes, drop the pool pre-ping round trips if safe with Neon's suspend, log the container's region and cloud in the request log line to explain the slow container, and profile the slide open path from tile access to `levels.json` to the first tiles and fix its biggest wait.
  Done when db tests pin the query counts of the three routes to a handful each, the request log line carries the region, and a result file has before and after numbers from curl and Server-Timing.
  Depends on: OPS-031.
  Size: M.
- [x] OPS-034 · My slides page reads its review states in batches
  `/api/me/slides` measured about 70 queries for one page on app.parfocal.eu because the page loaded the full review state of every task one task at a time (the task row, its slides, its disagreement queue and its assignments). The page now loads the states of all the tasks it touches together, so the count no longer grows with the number of tasks.
  Done when a db test pins `/api/me/slides` for 50 slides under 12 queries however many tasks the page touches, and the slides, sessions and review state tests still pass.
  Depends on: OPS-033.
  Size: S.
- [x] OPS-037 · Nothing reads the US bucket parfocal-dev, so the owner can delete it
  The owner asked on 2026-11-19 to stop paying for the US copy. `parfocal-dev` holds 38.1 GB (28.7 GB of `fixtures/`, 8.7 GB of `fixture-slides/`, 0.45 GB of `samples/`, 0.17 GB of `models/`), most of it also in `parfocal-dev-eu`, about $0.57 a month. CI and `pnpm fixtures` read `fixtures/` from it with the read-only key `parfocal-fixtures-read`, `apps/edge/wrangler.jsonc` binds it for local dev, and `packages/upload-spike` names it.
  Copy what only `parfocal-dev` holds into `parfocal-dev-eu` (`fixtures/` has 2,203 objects there and 33 in the EU bucket, among them `fixtures/ui-visual/` and `fixtures/sam-parity/`), point every reader at the EU endpoint with a read-only key scoped to `parfocal-dev-eu`, and remove the bucket from OpenTofu with a plan that destroys only it. Write the owner's delete command, its cost and what it frees in `docs/decisions.md`.
  Done when a full CI run and `pnpm fixtures` pass with no key that can reach `parfocal-dev`, `git grep` finds no reader of it, and the owner's delete step is in `docs/decisions.md`.
  Size: S.
- [x] OPS-038 · A GPU call waiting for an EU GPU shows the wait, not an error
  Decision 159 (what a GPU job does when Modal has no GPU free in the EU) keeps all six GPU pools pinned to Modal's `eu` region. On 2026-11-19 a view map call waited 244 s for a T4 and the typer and view map answered Cloudflare's 524, which the viewer shows as a failure.
  Let the API answer a GPU call that is still waiting for a container with a waiting state the viewer can poll instead of holding the request past Cloudflare's 100 s, show "Waiting for a GPU" with Cancel in the typer and view map, make the deployed smoke retry once after three minutes before it fails, and log each wait. After a week, write a result file with how often the EU wait passed 60 s.
  Done when an API test holds a fake GPU pool for 150 s and the call ends in a result without a 524, a browser test sees "Waiting for a GPU" and Cancel stops the call, the smoke passes on a cold EU pool, and the result file exists.
  Size: M.
- [x] OPS-039 · The reseed runs next to the database in Modal's EU region
  On 2026-11-23 TEST-057 (the seed shows every review outcome) found that the seed time follows the GitHub runner's region, not the code: 468 s from us-east-1 on v0.39.0, then 1314 s and 980 s from us-west-2 on v0.40.0 and v0.40.1, against Neon in Frankfurt (docs/results/2026-11-23-outcome-seed-time.md). Each workspace runs about 5000 statements in order, so every round trip counts. Run the seed as a CPU function in the Modal app's `eu` region, called by `parfocal_deploy.reset` in place of seeding from the runner. Ship packages/test-fixtures in the image, fix `repository_root` for the container, stream the seed's per-phase `took N s` lines back into the reset log, and keep the reset's refusals (release tags only, the confirm word). It runs only on demand and scales to zero.
  Done when a unit test covers the reset calling the remote seed, a deployed reset from a release tag logs the seed's phases from the EU function with the whole reset under 15 minutes, the cost of one reseed is logged, and PROTO-139 (the production reseed finishes in under 15 minutes) and TEST-057 hold on that run.
  Depends on TEST-057. Size: M.

- [x] OPS-041 · Merged agent worktrees are pruned after every lead push
  On 2026-11-24 107 agent worktrees under .claude/worktrees held 224 GB and the disk reached 97%. scripts/lead/prune-worktrees.sh removes every clean worktree whose HEAD is on origin/main and that has not changed for an hour, and push.sh runs it in the background after each push. AGENTS.md and agent-workflow.md state the rule.
  Done when the script runs after a push and the worktree count stays near the number of live agents.
  Depends on nothing. Size: S.
- [x] OPS-042 · GPU pools take any GPU big enough in any region
  Decision 181 (whether whole slide runs fall back to a bigger GPU when no L4 is free), answered on 2026-11-25 as "let's pick any region any available big enough gpu so it is just fast". On 2026-11-23 a 2 tile run waited 18 minutes for a free L4 in Modal's `eu` region, and PROTO-168 (a queued whole slide run starts within its promised time) queued 29.6 minutes against a 19 minute promise. Decision 159 and ADR 0404 (a GPU call answers waiting and is polled) pinned every pool to `eu`, while ADR 0003 (pilot platform architecture) and ADR 0147 (cloud provider regions and pilot cost) allow no region pin while the app holds only public slides and fake patients. Drop the `eu` pin from every pool in workers/ml/src/parfocal_ml/modal_pool.py and give each pool an ordered list of every Modal GPU with enough memory for its model (for example L4, A10G, L40S, A100), cheapest first, so a run takes the first free card anywhere. Keep each pool's worst case under MAX_HOURLY_SPEND_USD of $5 in gpu_pool.py by its container cap, and keep the $30 a month Modal limit. Write an ADR that amends ADR 0404, names the PHI trigger of ADR 0003 as the day the pools go back to an EU region, and add that step to the PHI trigger list.
  The pools also stop paying Modal's 1.15 times `eu` multiplier. The owner confirmed on 2026-11-25 that GPU work may leave the EU for now, since there is no real patient data, and that the $18.99 of November credit left can pay for the deployed check.
  Done when unit tests show every pool's GPU list, no region pin and its worst case under $5 an hour, the deployed PROTO-168 check starts a 2 tile run within its promised time on whatever card is free, recorded with the card, region, wait and cost, and the ADR is indexed.
  Depends on nothing. Size: S.

- [x] OPS-043 · The live cost report matches Modal's billing page
  The live cost report of 2026-11-24 (docs/results/2026-11-24-lifecycle-drill-and-cost-report.md, from `parfocal_deploy.costs`) said Modal had spent $29.22 of the $30 November credit, $28.39 of it in production against a $23.50 budget. Modal's own billing page on 2026-11-25 showed $11.01 used and $18.99 left for the whole workspace. The report reads Modal's usage some other way, perhaps over a rolling window instead of the billing month, before credits, or counting a line twice. Find the cause in workers/deploy/src/parfocal_deploy/costs.py, make the report read the billing month the way Modal's billing page does, and correct the 2026-11-24 result with a note, since agents and the owner acted on it.
  Done when a unit test feeds a recorded Modal usage answer and gets the billing page's figure, and a live run of the report on the day it is fixed matches Modal's billing page within a dollar, recorded in a result file.
  Depends on nothing. Size: S.

---

## 35 TEST · Test infrastructure

- [x] TEST-000 · Research check
  Done when STACK-012 is confirmed and the test pyramid with ownership per level is written as an ADR.
  Size: S.

- [x] TEST-001 · Unit test setup for TS and Python
  Done when both run in CI with coverage reports and a minimum coverage gate per package.
  Size: M.

- [x] TEST-002 · API test harness
  Ephemeral database per test run, factories for tenants, users, cases and slides, authenticated clients per role.
  Done when a sample test uses every factory.

- [x] TEST-003 · Tenant isolation test generator
  Automatically runs cross-tenant access against every endpoint and table.
  Done when adding an endpoint without tenant scoping fails CI.
  Depends on IAM-004.

- [x] TEST-004 · E2E harness
  Playwright against a seeded stack, with auth helpers, the debug handle, and traces and video on failure. Each run removes the workspace and project it created, since the SKEL-008 test leaves one of each behind per run ([ADR 0169](adr/0169-walking-skeleton-retrospective.md)). The harness targets the TEST-040 (API container under the end-to-end suite) stack.
  Done when the skeleton suite runs locally and in CI on the stack, traces and video are saved on failure from the stack job, and the local database holds no more workspaces after a run than before it.
  Depends on TEST-040.
  Size: M.

- [x] TEST-005 · Golden-image rendering tests
  Rendered slide views compared against stored images with per-format tolerances, in headless Chromium with SwiftShader on hosted runners ([ADR 0011](adr/0011-hosted-ci-only.md)). Includes assertions that frames are not empty.
  Done when a golden test catches a deliberately swapped colour channel.
  Refs doc 23 (empty frames looked fast).
  Size: M.

- [x] TEST-006 · Performance budget suite
  Time to fitted image, time to sharp after a jump, frame p95 while panning, overlay GPU time at 81k and 1.6M nuclei, hover preview latency, bundle sizes. Budgets stored in a file with ADR links, runs at several RTTs through the latency proxy.
  Done when a regression of 20% on any CPU-side budget fails CI. Frame-rate and overlay GPU-time budgets are checked by manual runs recorded as result files ([ADR 0011](adr/0011-hosted-ci-only.md)).
  Depends on TILES-006.
  Size: M.

- [x] TEST-007 · Memory and leak suite
  Slide switches, renderer switches, workspace switches and long review sessions with heap snapshots. Includes `CMU-1.svs` from the `formats` fixture group, which VIEW-030 left untested ([ADR 0169](adr/0169-walking-skeleton-retrospective.md)).
  Done when the 20-slide test runs nightly on hosted runners with software rendering and a pass threshold.
  Size: M.

- [x] TEST-008 · Visual regression for UI
  Component stories in both themes and densities.
  Done when a visual diff blocks a pull request until approved.
  Size: M.

- [x] TEST-009 · Accessibility testing
  axe on every story and E2E page, keyboard-only E2E flows for review and sign-out.
  Done when an a11y violation fails CI.
  Size: M.

- [ ] TEST-010 · Load test tooling
  k6 or Locust scenarios for API, tiles and realtime.
  Done when scenarios run against production on demand.
  Size: M.

- [x] TEST-011 · Contract tests for the API client
  Done when the generated client is tested against recorded API responses and schema drift fails CI.
  Size: M.

- [x] TEST-012 · Fixture slide library in CI
  The OpenSlide corpus subset, CAMELYON16 tumor_009 and test slides, synthetic tiny slides, cached on runners.
  Done when every format reader test uses a cached fixture.
  Depends on FOUND-016.
  Size: M.

- [x] TEST-013 · Workflow and job tests
  The Postgres job runner tested with a fake clock and forced worker kills ([ADR 0003](adr/0003-pilot-platform-architecture.md)).
  Done when ingest and pre-read workflows have restart tests.
  Size: M.

- [x] TEST-014 · Security tests in CI
  DAST baseline scan on preview environments, dependency and container scans.
  Done when a known vulnerable dependency fails CI.
  Size: M.

- [x] TEST-015 · Cross-browser matrix
  Chromium, Firefox and Safari (WebKit) for the viewer on WebGL2, with WebGPU routes on Chromium and wherever supported.
  Done when the nightly matrix runs and results are published.
  Refs doc 20 (Safari and Firefox WebGPU parity untested).
  Size: M.

- [x] TEST-016 · Test data hygiene
  No real PHI in any fixture, generated patient names marked as synthetic.
  Done when a scanner flags non-synthetic names in fixtures.

- [x] TEST-017 · Flaky test management
  Quarantine with an issue link and an expiry date.
  Done when quarantined tests are reported weekly.
  Size: S.

- [ ] TEST-018 · Self-hosted Mac GPU runner (dropped)
  Dropped by [ADR 0011](adr/0011-hosted-ci-only.md). No self-hosted runners are used.
  Size: S.

- [x] TEST-020 · Showcase seed over every feature and the real fixture slides
  One command that fills a workspace with everything there is to try, so the owner and agents can check the whole app on real slides. Its slide rows point at the 28 public fixture slides already in R2 under `parfocal-dev/fixtures/` (small, formats, viewer, big, huge and CAMELYON16), the way ONB-007 (sample slide files) points at shared originals, so nothing is uploaded or copied twice. The deployed app reads them in place, because it keeps its slides in `parfocal-dev` until staging returns ([ADR 0293](adr/0293-production-only-until-the-first-real-user.md), production only until the first real user). The seed holds every role with a fake person, projects in each privacy mode with their class lists and templates, every slide format, result sets in each import format, review tasks in every style and state, decisions of each kind with reasons, annotate tasks with each origin mark and checked slides, disagreements, adjudication and sign-off, threads, notifications, model runs and jobs in each state, compare pairs, evaluation reports and exports, settings and shortcut presets, and the empty and error states a user can reach. It uses only fake identities, never PHI. It runs locally and on production, is safe to run twice, and never touches `fixtures/`. A manual GitHub workflow `Reset production`, gated by the `production` environment's approval, brings production back to this checkpoint in one click: it empties the application database and the tenant prefix `t/` in the slide bucket, runs the migrations and the seed, and logs the reset, as ADR 0293 allows while production holds only the owner's test data. The seed makes the owner's own login, read from the secret `SEED_OWNER_EMAIL` and never committed, an admin of the seeded workspace with every role it can try, so the owner signs in and finds everything set up. Every later feature task adds its own variants to the seed, which the coverage test enforces.
  Done when an API test seeds a fresh database twice with the same counts, a coverage test fails when any task state, decision kind, role, privacy mode, slide format, result format or job state has no seeded row, an E2E test on production opens one seeded slide of each format, a test proves the reset leaves `fixtures/` untouched, and one run of `Reset production` ends with the owner signed in to the seeded workspace.
  Depends on ONB-007, TEST-012.
  Size: L.

- [x] TEST-019 · Application performance on main paths
  The thesis assignment asks for the performance of the application as a whole, not only the renderer ([ADR 0114](adr/0114-thesis-assignment-tasks.md), tasks the thesis assignment adds). Scripts measure opening a slide to the first fitted image, a jump to a sharp viewport, importing result sets of 10,000 and 1,000,000 cells, a model run on a whole slide with its throughput, and the time from a decision to the next object on screen. Each path has a budget fixed before measuring, and runs repeat after a warm-up with the median and p95 reported.
  Done when the scripts run locally against the full stack, a result file records the numbers with the machine, browser, data and method, and CI runs the CPU-side paths against their budgets.
  Depends on TEST-006, RSET-005, JOBS-001, GUIDE-002.
  Size: L.

- [x] TEST-021 · Find why the web browser suite slowed on CI
  Across four ci runs on 2026-11-09 the web browser job grew from 38 to 66 minutes, issue-states parts from about 32 to 56 seconds and freehand drawing from 8.8 to 15.6 seconds, while the same specs run in about 22 seconds on the Mac. Longer test limits now absorb it. Compare per-spec times from the runs' reports against the last fast run, find whether the runner, a shared fixture, the fake API store, a dev server rebuild or a few new heavy specs cause it, and fix the cause or shard the job.
  Done when a result file records the per-spec times before and after, and the web browser job runs under 45 minutes on three runs in a row.
  Size: M.

- [x] TEST-022 · Text contrast and links in sentences pass axe
  TEST-009 (accessibility testing) allowlisted every axe finding instead of fixing it, so a green run only means nothing got worse. This task fixes the `color-contrast` and `link-in-text-block` findings. Muted table text, the red tag at a 16 percent mix and other tags get colours at 4.5:1 or better in both themes, changed in the design tokens rather than per screen, and a link inside a sentence gets an underline. Each fixed rule leaves `apps/web/e2e/a11y-allowlist.ts`.
  Done when both rules are gone from the allowlist, the browser suite passes with enforcement on, and the golden images that change are re-recorded with a note on what moved.
  Depends on TEST-009.
  Size: M.

- [x] TEST-023 · Names, roles and nested controls pass axe
  Fixes the allowlisted `nested-interactive`, `label-content-name-mismatch`, `aria-required-children` and progress bar name findings from TEST-009 (accessibility testing). A row or card that holds a button stops being a button itself, every accessible name contains the visible text, a closed or empty listbox or combobox popup has the children its role needs or is not rendered, and the upload progress bar gets a name. Each fixed rule leaves `apps/web/e2e/a11y-allowlist.ts`.
  Done when those four rules are gone from the allowlist and the browser suite passes with enforcement on.
  Depends on TEST-009.
  Size: M.

- [x] TEST-024 · Keyboard reachable scroll regions and 24 pixel targets pass axe
  Fixes the allowlisted `scrollable-region-focusable` and `target-size` findings from TEST-009 (accessibility testing). Scrolling regions in Developer, upload and the worklist spike can be reached with the keyboard, and every control is at least 24 by 24 pixels or has the spacing WCAG 2.2 allows. Each fixed rule leaves `apps/web/e2e/a11y-allowlist.ts`.
  Done when both rules are gone from the allowlist, the browser suite passes with enforcement on, and the allowlist is empty or every rule left names why it stays.
  Depends on TEST-009.
  Size: M.

- [x] TEST-025 · Four specs that fail before their axe step
  The full local run for TEST-009 (accessibility testing) failed four specs before axe ran: the guided-check row click that keeps the guided object, two guided-review scene tests and the command palette's Measure only on a slide. Nobody looked at why. Find whether each is a stale spec or a real bug, fix it, and check that the routes they reach are scanned.
  Done when the four specs pass locally three times in a row and in one CI run.
  Size: S.

- [x] TEST-026 · Core browser specs against the real API
  165 browser specs in `apps/web/e2e` run on the fake API, whose hand-written handlers hold about 13,700 lines of behaviour and about 50 files of draft hooks for operations with no backend, while 6 specs in `apps/e2e` reach the real API ([project review](results/2026-11-09-project-review.md)). The generated client ties the fake's types to `openapi.json`, but nothing ties its behaviour to the backend's. Tag the core flows of each area `@real` now, starting with the review loop and the annotation path, so they run on the fake in the web browser job and assert only what the real API will do. Add a Playwright project that runs the `@real` specs of switched areas with `PARFOCAL_PUBLIC_FAKE_API=off` against the TEST-040 (API container under the end-to-end suite) stack and a seeded database ([ADR 0295](adr/0295-ui-first-on-fakes-then-switch-each-area-to-the-real-api.md), UI first on fakes, then each area switches). The draft count moved to TEST-038 (draft call ratchet).
  Done when `@real` specs cover login, upload, guided review with a decision, an annotate task and sign-off and pass on the fake, the real-API project runs in CI for the areas already switched (login and upload today), every spec that passes on the fake and fails on the real API is logged as a bug in one of the two, and `knowledge/agent-workflow.md` states the one `@real` spec per new screen rule.
  Depends on TEST-004.
  Size: L.

- [x] TEST-027 · Database tests in parallel
  The `db` job runs 2,680 tests one after another in 21 minutes (ci run 42666737479), the longest job in ci ([project review](results/2026-11-09-project-review.md)). Each test already makes its own workspace, so run them with pytest-xdist and one migrated database per worker cloned from a template.
  Done when the db job finishes in under 10 minutes on three ci runs in a row with the same number of tests passing, and a result file records the times before and after.
  Size: M.

- [x] TEST-028 · Model accuracy tests that cannot be skipped unseen
  The tests in `workers/ml/tests` that need model weights, exported ONNX graphs or cached datasets are deselected by the `weights` marker or skip when the files are missing, and CI has none of the files, so the accuracy numbers are checked only on the owner's Mac when someone remembers ([project review](results/2026-11-09-project-review.md)). Add one command that runs them all with the files required, as `PARFOCAL_REQUIRE_FIXTURES` does for slides, and make the lead run it before ticking a task that changes `workers/ml` or a model graph, one such run at a time because of the Mac's memory.
  Done when the command fails on a missing weight or dataset instead of skipping, a result file records one full run with its numbers, and `knowledge/agent-workflow.md` names when the lead runs it.
  Size: S.

- [x] TEST-029 · Display panel specs click the Undo of the toast they caused
  Two tests in `apps/web/e2e/display-panel.spec.ts` flaked in three ci runs on 2026-11-09: the Shift+3 preset switch and the preset switch in the full viewer. Each waited for the "Display: ..." toast and then clicked a bare Undo button. The toast lives 4 seconds, so on a slow runner the button was detached between the wait and the click and the click waited out the 90 second test limit. Click the Undo inside the toast that names the preset, in one step, so Playwright retries the whole lookup.
  Done when both tests pass locally with no retries and neither appears in a `flaky-*` artifact of the next three ci runs on main.
  Size: S.

- [x] TEST-030 · Find why the table Tab order test fails on its first ci attempt
  "Tab reaches every row's checkbox and action, and Space picks a row" in `packages/ui/e2e/table.spec.ts` failed its first attempt and passed its retry in three ci runs on 2026-11-09. It did not fail on the Mac in 10 plain runs, with the CPU slowed 6 and 20 times, or with the story script delayed 400 ms, so the cause is unknown. The test now reports every Tab stop it reached instead of one `false`, so the next failure names the element that took focus.
  Done when a ci failure has shown which stop was wrong, the cause is fixed in the table or the spec, and the test stays out of the `flaky-*` artifacts for a week of main.
  Size: S.

- [x] TEST-031 · Web specs at their time limit get room for a slow runner
  The ci run on commit 71294ded failed on three web tests that sat at their time limit while every other job passed: the redo test in `apps/web/e2e/undo.spec.ts` (a reload, then the slide not ready inside 30 seconds), the review task test in `apps/web/e2e/workspaces.spec.ts` (15 seconds for the slide to be ready) and the fake data test in `apps/web/e2e/guided-review.spec.ts` that made six page loads in one 30 second test. The web jobs of that run took 33 and 34 minutes against 23 and 25. Give the slide 25 seconds to be ready, give the two slide specs a 60 and 90 second test limit, wait for the slide after each reload, and split the six page loads into three tests. Three more tests failed once and passed their retry in the same run. `polygon.spec.ts` and `saved-marks.spec.ts` open the slide the same way and get the same room. The pinned strip test in `layout-settings.spec.ts` reloaded right after its click, before the switch showed the change, so each click in that spec now waits for its control to be checked before the reload.
  Done when the six specs pass locally with no retries and none of their tests fails or sits in a `flaky-*` artifact of the next three ci runs on main.
  Size: S.

- [x] TEST-032 · The floating side panel tab is named by what it shows
  The tab that brings back a hidden side panel had the `aria-label` "Show the side panel, Objects, 312" over the visible text "Objects" and "312", which fails the axe rule `label-content-name-mismatch` that TEST-023 (names, roles and nested controls pass axe) took off the allowlist. The hidden panel test in `apps/web/e2e/layout-settings.spec.ts` failed on it in the ci run on commit 8010c90a and fails every time it runs alone. Name the button from its own content with a visually hidden "Show the side panel, " in front.
  Done when the hidden panel test passes when run alone and asserts the accessible name of the tab.
  Size: S.

- [x] TEST-033 · The axe scan of a route does not depend on test order
  `apps/web/e2e/a11y.ts` scans each route once per worker, in the state the first test to finish there left it, and the web specs run fully parallel. A violation that shows only in another state of the route, such as the hidden side panel of TEST-032 (the floating side panel tab is named by what it shows), stays unseen until the order changes and then turns an unrelated run red.
  Done when the scan key holds enough of the page state that the hidden panel is scanned in a full run, or a spec scans the known states on purpose, and a full local run reports the same violations as each spec run alone.
  Size: M.

- [x] TEST-034 · The flow page Enter test presses until the page listens
  "Enter runs the primary action and a blocked one stays put" in `packages/ui/e2e/flow-page.spec.ts` failed its first attempt in the ci run on commit fc1723ce: the step stayed on Slides after one Enter. The primary button adds its `keydown` listener in an effect, after the step text is on screen, so a key sent in between is lost and nothing retries it. Press Enter again while the step still says Slides.
  Done when the spec passes locally with no retries and the test stays out of the `flaky-*` artifacts of the next three ci runs on main.
  Size: S.

- [x] TEST-035 · Find why two axe scans fail on a first attempt
  Two tests failed once and passed their retry on 2026-11-10. "the open modal passes axe in light" in `packages/ui/e2e/small-modal.spec.ts` threw "Axe is already running" (ci run on commit 1f61523d), so something else on the story page runs axe while the spec does. "an email that already has an account says so" in `apps/web/e2e/sign-up.spec.ts` got a `color-contrast` violation on the primary button of `/sign-up` (ci run on commit fc1723ce), right after the click that submits the form.
  Done when each has a named cause, a fix in the spec, the fixture or the component, and neither test sits in a `flaky-*` artifact for a week of main.
  Size: S.

- [x] TEST-036 · Display panel Undo tests repeat the key gesture when the Undo window is missed
  "in the full viewer a preset switches with the keys and is recorded with the next decision" in `apps/web/e2e/display-panel.spec.ts` failed both attempts in the ci run on commit c82a417e: the Undo of the "Display: Tumor first" toast was detached before the click landed. The toast lives 4 seconds from the key press and the page is busy right after a preset switch, so a starved runner uses the window up. The same click sits in "Shift+3 switches to the second preset with an Undo and Shift+1 goes back". Both tests press the keys again and click again when the Undo is gone.
  Done when both tests pass locally with no retries, pass with the first Undo window forced to lapse, and stay out of the failed and retried tests of the next three ci runs on main.
  Depends on TEST-029.
  Size: S.

- [x] TEST-037 · Seeded fixture slides open in the deployed viewer
  TEST-020 (showcase seed and the Reset production workflow) seeds 12 slides that point at the public fixtures in `parfocal-dev/fixtures/`, but the deployed viewer cannot open them. The edge accepts a shared folder only under `samples/camelyon16/` (`apps/edge/src/capability.ts`), and the fixtures have no derived files beside them. Let the edge sign a read of the fixture folders the seed uses, add their derived files next to `fixtures/` once, and add ome-tiff to the seeded formats.
  Done when an E2E test on production opens one seeded slide of each format, and the reset test still proves `fixtures/` is untouched.
  Depends on TEST-020.
  Size: M.

- [x] TEST-038 · Draft call ratchet
  Screens built on draft calls work in every test and are empty in production, because only the fake API answers them (`docs/knowledge/draft-calls.md`). While the UI is built on fakes the count may grow ([ADR 0295](adr/0295-ui-first-on-fakes-then-switch-each-area-to-the-real-api.md), UI first on fakes, then each area switches), so add a script that counts the operations in `packages/api-client/src/draft` per area and prints the count in `pnpm verify` without failing it. OPS-017 (switch each area to the real API) uses the count of an area to show it is fully switched.
  Done when `pnpm verify` prints the draft count per area and the total, a test checks the count against a fixture folder, and `knowledge/draft-calls.md` points to the script.
  Size: S.

- [x] TEST-039 · Local Zitadel for the end-to-end suite
  The CI `e2e` job signs in at the production Zitadel instance with a test user, which touches production on every run and gets worse once sign-up specs create users. `infra/tofu/idp-scratch` already boots Zitadel in Docker and applies the production `zitadel-identity` module with no credential. Turn it into a compose profile that stays up, point `apps/e2e` and the CI job at it, and seed the test user there. Start with a short spike, because sign-in through the app's own screens on the Zitadel session API ([ADR 0294](adr/0294-native-sign-up-and-sign-in-through-zitadel-session-api.md), native sign-up and sign-in) is untried on the container.
  Done when the `e2e` job passes with no `ZITADEL_*` secret and no request to `zitadel.cloud`, and a sign-up spec creates and removes a user on the local instance.
  Size: M.

- [x] TEST-042 · Real-slide tests survive a dropped download
  `packages/viewer-engine/test/pixel-source/ndpi-real.test.ts` and `reader-check.test.ts` fetch public test slides over HTTP, and on the night of 2026-11-14 three merge checks failed on `read ECONNRESET` for Hamamatsu-1.ndpi and CMU-1.ndpi, each passing on rerun. The shared fetch helper retries a reset or a dropped range read a few times with a short backoff and names the slide and range when it finally gives up.
  Done when a unit test makes the helper's first two reads reset and the third succeed, and the real-slide tests pass with that helper.
  Size: S.

- [x] TEST-043 · The sidecar open check does not depend on machine load
  `packages/viewer-engine/test/pixel-source/tile-index.test.ts` asserts that opening with the sidecar takes under 1,000 ms, and on 2026-11-15 it failed on almost every merge check while several agents shared the Mac (1,035 to 11,615 ms), each time passing alone. Compare the sidecar open with the walk it replaces in the same run, or count the reads it saves, instead of a fixed wall time.
  Done when the check asserts a ratio or a read count, passes ten runs in a row under a parallel verify, and still fails when the sidecar is ignored.
  Size: S.

- [x] TEST-044 · Web specs green on the built app
  FOUND-026 moved the apps/web suite to a built app, and the first CI run on it (8c148200) failed in all three web shards: measure.spec.ts:49 (Measure shows only on a slide), the Guided and Full viewer switch at :213, the follow-view camera within 300 ms at :93, an accessibility check on the slide page, and a sign-out timing spec that sends slide, area and cell times. Session-lock, smart-hover, autosave and run-stream also failed after a reload on the dev server, where a viewer open takes 5 to 6 s on software graphics.
  Done when two CI runs in a row are green in every web shard with no retry needed, and each fix names its cause in the log.
  Depends on FOUND-026.
  Size: M.

- [x] TEST-045 · The full viewer passes its accessibility check while visiting areas
  The full viewer spec where G then n visits each area fails axe's target-size rule on the "Hide while panning" checkbox. It fails on the train branch with and without load, so it is a real defect and not a flake. Give the checkbox a hit area of at least 24 by 24 CSS pixels, or the spacing the rule accepts, without changing the panel's layout in Storybook.
  Done when `apps/web/e2e/full-viewer.spec.ts` passes three times in a row and a component test or story checks the checkbox's hit area.
  Size: S.
- [x] TEST-046 · The dev app holds a ready demo workflow the owner can click through
  The click-through of app.parfocal.eu on 2026-11-17 found the owner's workspace with one project whose AI result covers 1 of 13 slides, so a new review task had one slide, and the default cells template on that regions result gave the guided review nothing to decide. The owner wants to click the whole workflow later without setting anything up.
  Extend the showcase seed so the owner's workspace holds a demo project where every fixture slide that opens has a regions result and a cells result, one review task assigned to the owner ready in guided review with objects to decide, one annotate task, one task half done and one submitted with a report, and the hint bubbles match what is on screen. Run the Reset production workflow against the dev app (ADR 0390, the deployed app is dev), then walk the whole flow in the deployed app: open My work, decide objects, submit, see the report, and log the walk.
  Done when the seed tests cover the new states, and the log records a walk on app.parfocal.eu from My work through a submitted review to its report with no error screen and no endless loader.
  Depends on OPS-029, TEST-020. Size: M.
- [x] TEST-047 · The demo seed carries real model results made on the owner's Mac
  On 2026-11-17 the owner asked that the seeded demo hold real AI results instead of drawn shapes, made by running the project's models locally on small crops of the fixture slides, so the deployed app looks the way it will with real data.
  Run the cell and region models the ML worker already wraps (for example the InstanSeg cells model and the tumour region model) on CPU or the Mac's GPU over small crops of a few fixture slides that open in the deployed viewer, store the outputs as result files in the project's import formats, and make the showcase seed import them instead of `showcase_shapes.py` where real results exist. Keep the run small enough for a 24 GB Mac and record the timings.
  Done when a result file reports which models ran on which crops with the times, the seed tests pass with the real result files, and after the next reset the demo project shows the real cells and regions in the deployed viewer.
  Depends on TEST-046. Size: M.

- [x] TEST-048 · Format gallery slides open on the deployed app
  On 2026-11-17 the 39 Format gallery slides on app.parfocal.eu, such as Argos-1.avs in "Scanner format comparison", showed "You cannot open this slide". No deploy or reset step ever ran the TEST-037 publisher (seeded fixture slides get their own folders), so the seed fell back to `fixtures/<file>`, the API signed the folder `fixtures/` and the edge refused it as malformed. Make Reset production publish the `fixture-slides/` folders before it empties anything, make a deployed seed fail loudly instead of falling back, publish the folders once and point the existing rows at them.
  Done when a test proves every seeded `original_key` yields a folder the edge's shared-folder rule accepts, the reset test proves the publish runs before the truncate, and the tile of a gallery slide on app.parfocal.eu answers 206.
  Depends on TEST-037. Size: S.

- [x] TEST-049 · The browser smoke passes on every production deploy
  The browser-smoke job of the deploy workflow failed on every production deploy with 403 on GET /api/projects, because the smoke account smoke-walk@parfocal.eu had no workspace membership and every reset wipes the app tables. Make the showcase seed give each address in the repository variable SEED_VIEWER_EMAILS a reviewer seat with a viewer seat on the first gallery project of the first workspace, additively and on every reset, pass the variable through the Reset production workflow, add the same rows to the current Frankfurt database with an additive insert, and keep the smoke walk to reads.
  Done when a seed test shows the viewer seat is created once and read-only on repeated seeds, and the next production deploy's browser-smoke job passes without a reset.
  Depends on TEST-020. Size: S.

- [x] TEST-050 · Three web tests left failing after the viewer moved to the engine
  After VIEW-075 (the rest of the viewer runs on the engine stage) three web tests failed: the four-pane compare accessibility spec on the rotation reset buttons (axe target size under 24 pixels), the viewer tools spec that expects the Focus mode link to show the prototype card text, and `onboarding-scenes.test.ts`, whose inventory check still dropped the forgot and reset sign-in scenes that IAM-033 (reset a forgotten password) brought back and listed them in a different order than the inventory.
  Done when `compare-layouts.spec.ts`, `viewer-tools.spec.ts` part 1 and `onboarding-scenes.test.ts` pass.
  Size: S.
- [x] TEST-051 · Every seeded AI result comes from real inference
  On 2026-11-18 the owner asked that the seeded data look real, with seeded cells and all results made by real models on the Mac or on Modal within the $30 a month budget. TEST-047 (the demo seed carries real model results made on the owner's Mac) made real cells and regions for test_065, CMU-1-Small-Region and Philips-4 only, and every other seeded result still comes from the drawn shapes in `apps/api/src/parfocal_api/showcase_shapes.py`.
  Run the cell, typer and region models the ML worker wraps over crops of every other seeded slide, on the Mac within the RAM limit or on Modal on demand, store the outputs in `packages/test-fixtures/model-results/` and make `showcase_results.py` import them, so that `showcase_shapes.py` draws nothing that claims to be an AI result. Record each run's time and cost.
  Done when a result file lists every seeded slide with the model, crop, time and cost, a seed test fails if any seeded AI result comes from drawn shapes, and after the next reset the deployed demo shows only real results.
  Depends on TEST-047. Size: M.
- [x] TEST-052 · Timing budgets run on a runner of their own
  The browser timing budgets from ADR 0353 (main path budgets are a p95 after a warm up) ran inside the sharded web browser job beside a second Playwright worker, so on 2026-11-19 decision-next-object measured 130 and 163 ms against its 126 ms limit on a shard that ran 32% slower, while local and container benches showed no regression (42 to 48 ms). Tag the budget tests `@budget`, leave them out of the sharded run in CI, and run them alone with one worker after shard 1 of the web job.
  Done when the decision-next-object and auto-region budget tests carry the `@budget` tag, the sharded CI run skips them, a single worker step runs only them in CI, and `playwright test --grep @budget --workers=1` passes locally.
  Depends on TEST-050. Size: S.
- [x] TEST-053 · The seed gives audits a task, a case, a finished job and a broken slide
  Row 37 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): the seed gives the agent account no task, has no case so the case page, clinical report and co-sign cannot be reached, no finished job so Jobs is empty, and no broken slide to raise the open failure alert.
  Done when a seed test finds for the agent account one review task, one annotate task, one case with a report, one finished job and one slide that fails to open, and the next reset shows them.
  Depends on TEST-051. Size: S.
- [x] TEST-054 · Philips-3.tiff carries a worked annotation example
  On 2026-11-19 the owner asked to see a seeded example of annotation creation, editing and export on the biggest seeded slide, Philips-3.tiff. Seed an annotate task on it with shapes drawn in each class, two named groups, AI objects confirmed, edited and deleted with their history, typed cells picked and re-typed inside the annotate task (PROTO-069 left AI cells as dots inside tasks), groups saved inside the shared annotate task (PROTO-066 saves groups only on the personal layer), and one finished export in each documented format, all made through the app's own API calls so the example proves the flow.
  Done when a seed test finds the task, the shapes in classes and groups, the history, the typed cells and the exports on Philips-3.tiff, the export files download and re-import cleanly, and after the next reset the owner and agent accounts can open it from My work.
  Depends on TEST-051, PROTO-066, PROTO-069. Size: M.
- [x] TEST-055 · A seeded case shows every case feature
  On 2026-11-19 the owner asked for a seeded showcase of all case features. Seed a case in a clinical style project with slides from the gallery, AI results, a drafted and a signed clinical report, a co-sign request, a case comment thread, an upload into the case and a shared report link, made through the app's own route functions, and reachable by the owner and agent accounts.
  Done when a seed test finds each part, the case page, report, co-sign and shared report open on the fake API and after the next reset on the deployed app, and TEST-053 (the seed gives audits a task, a case, a finished job and a broken slide) takes its case from this one.
  Depends on PROTO-089, TEST-054. Size: M.
- [ ] TEST-056 · A walkthrough artifact of the whole deployed app
  On 2026-11-20 the owner asked for a full walkthrough of everything as an artifact, to see whether the app works as expected. Agents walk app.parfocal.eu after a release and reseed, signed in as each seeded role (researcher, reviewer, adjudicator, viewer, admin), through every route and flow: sign in and home, upload and import of external results, a model run, the viewer with each tab and tool, drawing, grouping, typing and cells, review, disagreements and adjudication, export, cases and reports, jobs, notifications, settings, and each thesis assignment case. Each step records the URL, the account, what should happen, what did happen, a screenshot and works or broken. The result is published as one private artifact page for the owner, with a summary of broken steps at the top, and every broken step becomes a backlog task. It feeds PILOT-008 (owner walkthrough of the whole app).
  Done when the artifact covers every route in the web router and every thesis case with a screenshot and a works or broken mark, the walkthrough script is kept in the repo so it can run again after each release, and the broken steps are backlog tasks.
  Depends on TEST-053, TEST-054, PROTO-079. Size: M.
- [x] TEST-057 · The seed shows every review outcome from queue to frozen dataset
  On 2026-11-23 the owner asked that the seeded app cover every combination the "How review works" explainer describes. The seed has each stage once in its simplest form, but never settles a queue, never signs off an annotate slide and stops at sign off. Add, through the app's own route functions, a signed-off review task whose queue holds all four reasons (reviewers differ, both against the AI, a submitted second look, outlines differ) and every queue answer (agree, disagree, disagree with a class, keep with the reviewer's type, use this outline, left open on purpose, ask both to look again, and an adjudicator who answers), with reviewer fixes that retype and add a missed object. Sign off the "Annotation example" slide after a second expert checks it, with blind first, guided check, the every AI object checked rule and one "nothing to mark" slide. After sign off, freeze a dataset version, run one patches export with COCO, make one owner change with a reason and rebuild the final layer, so the report lists the change. Use the cells below a score, inside drawn areas, unsure zones and whole slide scopes once each, and put a comment thread with a mention on a research review object.
  Done when a seed test finds each queue reason and answer, the signed annotate slide, the frozen version, the finished patches and COCO export, the post sign off change in the report and each scope, the existing seed tests and the reseed time limit from PROTO-139 (the production reseed finishes in under 15 minutes) still pass, and after the next reset the owner and agent accounts can open each one.
  Depends on TEST-055, PROTO-147, PROTO-161, PROTO-163. Size: M.
- [x] TEST-059 · Every role has a seeded sign-in test account on open work
  On 2026-11-23 the owner asked for a walkthrough where they can switch roles and accounts and try the whole app. Only the owner, agent-walk and smoke-walk can sign in today, and Rhea, Remy, Ada and Rui are placeholders, so the reviewer, adjudicator, viewer and annotate expert paths cannot be tried. Seed real sign-in test accounts the way agent-walk is seeded (ADR 0397, agents sign in to the dev app as a seeded test account by script): a researcher, two reviewers, an adjudicator, a viewer and an annotate expert, with addresses under parfocal.eu, each seated in all three ČVUT workspaces on open work of its role (an unsubmitted review slide, an object sent to it for adjudication, an unchecked annotate slide, a read-only project). Create the identity provider users additively, keep the passwords in `~/.config/parfocal/role-accounts.env` and never in the repo, an artifact or a log, and let `scripts/agent_session.py` sign in as any of them with a `--role` flag.
  Done when a seed test finds each role's open work, a unit test covers `--role`, and after the next reset each role account signs in on app.parfocal.eu and sees its open work in My work.
  Depends on TEST-057. Size: M.
- [x] TEST-058 · The seeded COCO patch export downloads a real zip
  TEST-057 (the seed shows every review outcome) starts one COCO patch export of the frozen "Every outcome review" version through the app's route and marks the job done in the same transaction, so no worker cuts tiles during a reseed. No zip is stored, so the export shows as finished but its download fails. Cut the zip once with the ingest worker's patch writer from the small fixture slides, outside the reseed (for example as a published fixture copied into the tenant's export key by the seed), so the download is real and no Modal or GPU work runs on reseed.
  Done when a seed test downloads the seeded export and finds a COCO file with at least one annotation, and the reseed time from PROTO-139 (the production reseed finishes in under 15 minutes) still holds.
  Depends on TEST-057. Size: S.
- [x] TEST-060 · The main paths the performance measurement still lacks
  TEST-019 (application performance on main paths) measured opening, a jump, imports, a model run and a decision, but not the export of a reviewed slide, and it timed the decision with the API imitated in the browser and opening from a plain file server. Measure locally, with no cloud spend: the time from asking for the export of a signed-off slide with a stated number of annotations, in GeoJSON and as COCO patches, until the file is ready and downloaded, and the decision and the slide opening on a production build through the real API and the application's own slide delivery. Fix each budget in the result file before the first measured run, warm up once, and report the median and p95 with the machine, browser, data and method, as TEST-019 did.
  Done when a result file records the export, decision and opening numbers against budgets fixed before measuring, and the scripts run again with one command.
  Depends on TEST-019. Size: M.
- [x] TEST-061 · The browser shards of main CI pass twice in a row
  Main CI has been red on its browser shards since 2026-11-25, each run on different specs. Run 45834068153 failed the decision-next-object budget at 128 and 130 ms against a 126 ms limit with a 42 ms baseline, and chapter 7 of app-tour.spec.ts could not find an element. Earlier runs failed cell-decision-ai-call, comment-mention-reach, issue-pages, stage-parts-overlap, inspector-panel, stage-top-stack and pen-touch-separation. Find for each whether the app regressed, the spec is stale or the spec is timing dependent, and fix the cause rather than raising a limit or adding retries, unless a measurement on the CI runner shows that the budget itself is wrong.
  Done when two ci runs on main in a row pass all three browser shards, and every spec changed names its cause in the log.
  Depends on nothing. Size: M.

- [x] TEST-062 · Main CI passes again after the 2026-11-29 walkthrough fixes
  The last finished ci run on main, 46325248164 at f4692773, failed the db, e2e and browser (ui) jobs after the parallel run of PROTO-226 to PROTO-240 (the 2026-11-29 look at the app). Local e2e runs also found review-shape-edit.spec.ts, result-object-comments.spec.ts, worklist-live.spec.ts and comments-notes-opinion.spec.ts failing on main, the last three on a pin comment composer step. Find for each failure whether the app regressed, the spec is stale or it is timing dependent, and fix the cause rather than raising a limit or adding retries.
  Done when two ci runs on main in a row pass every job, and every spec changed names its cause in the log.
  Depends on nothing. Size: M.

- [x] TEST-040 · API container under the end-to-end suite
  The 6 real-API specs in `apps/e2e` run the API with `uv run uvicorn`, so the deploy image, migrations on start and production-like settings never run under a browser before a deploy. Run `apps/e2e` against the API container from FOUND-015 (container images) and the local Zitadel from TEST-039 (local Zitadel for the end-to-end suite), behind one `pnpm stack:up`, with the web app still on vite dev. Seed with the showcase seed and the small fixtures copied into MinIO. Confirm how an upload starts ingest, since `upload-into-project.spec.ts` now starts it by hand. Nothing in the stack reaches a cloud service. The edge Worker stays out until a tile, realtime or header bug escapes to production because it was missing, and then a new task adds it with a local S3 adapter for its `SLIDES` binding.
  Done when the 6 specs in `apps/e2e` pass against the API container locally and in one CI job with no secrets, and an upload is ingested with no manual ingest call.
  Depends on FOUND-015, TEST-039.
  Size: M.

- [x] TEST-041 · Settings parity check
  CI writes its `.env` by hand and production reads three Modal secrets, and nothing checks they carry the same keys, so a setting added in code can be missing in one place until a deploy fails.
  Done when a test fails if an `ApiSettings` field that has no default is missing from the stack env or from the secret key list in `workers/deploy/src/parfocal_deploy/bootstrap.py`.
  Depends on TEST-040.
  Size: S.

---

## 36 PILOT · Documentation and pilot readiness

- [ ] PILOT-000 · Research check (on hold)
  Done when the pilot scope (sites, users, slide volume, specimens) is written down with the lab.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: S.

- [x] PILOT-001 · User help and onboarding
  In-app help, a guided first-run walkthrough based on the mock's ten-step tour, the shortcut sheet.
  Done when E2E completes the walkthrough.
  Refs mock guided walkthrough.
  Size: M.

- [ ] PILOT-002 · Admin documentation (on hold)
  Tenant setup, users, roles, templates, tiers, validation, retention.
  Done when the docs exist and a new admin sets up a test tenant from them alone.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: M.

- [ ] PILOT-003 · Operations runbooks (on hold)
  Deploy, rollback, restore, incident, GPU capacity, stuck jobs, ingest failures.
  Done when each runbook is exercised once in local dev or a drill environment.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: L.

- [ ] PILOT-004 · Pilot data onboarding
  Import the pilot's slides and their AI results into projects with the bulk import tool, with cases from file names.
  Done when a dry run in a drill environment imports the pilot sample.
  Size: M.

- [ ] PILOT-005 · Moderated usability study, second round
  The second round of usability testing, on the annotation path, with 3 to 5 participants who are not pathologists. The first round ran on the POC ([poc/study](https://github.com/fedasevich/pathlogy-poc/tree/master/study)). Participants annotate a public slide with a non-medical class list from scratch and by fixing AI output, and the round measures task completion, time per slide and the single ease question, never annotation quality ([ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md)).
  Done when the results are written up as a result file and follow-up tasks are added to this backlog.
  Depends on ANN-031, AISEG-005.
  Size: L.
- [ ] PILOT-006 · Release checklist (on hold)
  Security sign-off, pen test closed, backups verified, SLOs green for two weeks, compliance packs complete.
  Done when every item is ticked for the pilot release.
  On hold since 2026-11-04. The owner parked compliance, legal, email and pilot paperwork as not worth the time yet. Resume when the owner asks or before the first tenant with real patient data.
  Size: L.

- [x] PILOT-007 · Feedback channel
  In-app feedback with screenshot (PHI-blurred) routed to the team.
  Done when tests confirm screenshots are blurred over slide and patient areas.
  Size: M.

- [x] PILOT-009 · A bulk import rerun never sends a slide twice
  PILOT-004's `--cases-from-names` rerun skips slides already in their case, but a rerun while files are still processing would send them again. The run now fails and warns, and the runbook says to wait.
  Done when a test reruns the import while slides are still processing and no slide or result is sent twice.
  Depends on PILOT-004.
  Size: S.

- [ ] PILOT-008 · Owner walkthrough of the whole app
  A guided walkthrough for the owner on production that visits every screen and flow built so far, so the owner can try each one and list fixes and dislikes. The point is to see the UX of everything possible, not only the main paths, so the script covers every variant a user can meet: each role, state, option and setting, the loading, empty and error states, long and short data, keyboard paths, and the edge cases such as a huge slide, a failed job or a refused action. It is a written script in `docs/knowledge/` with one step per screen or flow, in the order a user meets them: sign up and setup, the sample project, Home and My work, upload with AI results, the slide view with decisions and the opinion form, guided review, navigation aids and measurement, Annotate with its tools, model runs on a selection and the whole slide, threads and live updates, compare, notifications, the disagreement queue and sign-off, the evaluation report and exports, settings, the palette and the admin page. Each step names the URL, the seeded account and data to use, what to do and what should happen, and leaves room for the owner's notes. It runs over the TEST-020 showcase seed (every feature over the real fixture slides), which resets staging between runs. Agents run the script first and fix what is plainly broken before handing it over. The owner's notes become backlog tasks, one per fix, grouped by screen.
  Done when an E2E test walks every step of the script on production, the showcase seed resets production to the script's start under the reseed yes of [ADR 0293](adr/0293-production-only-until-the-first-real-user.md) (production only until the first real user), and the owner has done one pass whose notes are logged and turned into tasks.
  Depends on TEST-020, ANN-031, TASK-014, AINUC-013, COLLAB-016, JOBS-007, EVAL-014, CMP-007, ONB-006, ADMIN-007, PROTO-010.
  Size: L.
- [x] PILOT-011 · A numbered walkthrough page of the whole deployed app, per role
  On 2026-11-23 the owner asked for the whole walkthrough with every single thing outlined and explained, with numbers and where to click, in the manner of the clickable mock, with switching between roles and accounts, so they can try the whole app and understand what goes on. Keep a script in the repo that signs in as each role account from TEST-059 (every role has a seeded sign-in test account on open work), resolves seeded names to IDs after each reseed, checks that each step's page answers, and writes a steps file. Publish from it one private artifact page in the look and chapter order of the clickable mock and `apps/web/src/flow-map/walkthrough.ts`: numbered chapters (core flow, viewer, setup and admin, research outputs), a role filter, and for each step the account to sign in as, a link, where to click, what should happen, why it matters and whether the last run found it working. Cover every screen, state and option a user can meet, including empty, error and refused states. Name the credentials file, never a password. It is the generated part of PILOT-008 (owner walkthrough of the whole app) and replaces the walk script TEST-056 (a walkthrough artifact of the whole deployed app) never kept.
  Done when the script runs after a reseed with every step checked, the artifact is published with a step for every route in the web router and every role, and the script is in the repo with a unit test for its name resolution.
  Depends on TEST-059. Size: L.
- [x] EXP-014 · The study runs for the participant in one tab, with the round 4 and nur questions
  On 2026-11-23 the owner asked for a normal study page over the real app that shows tasks, records the movements, lets people write comments, asks after each task in the nur format and asks for everything at the end with a way back on the final questions, matched to the earlier rounds for the thesis. Make `/study` participant-facing in the same tab, as the POC and nur studies were: consent (we test the app, not you, think aloud, what is recorded), an anonymous code, a task card whose goal stays pinned while the person works, and a give-up after 20 s. After each task ask the round 4 SEQ verbatim ("Overall, how difficult or easy was this task to complete?", 1 Very difficult to 7 Very easy, required), then nur's optional "What did you like in this task?", "What did you dislike?" and "What would you recommend?". At the end ask the ten SUS items with round 4's wording and scoring, then like, dislike, "Was there anything you expected to find but could not?" and recommend, with Back and Next inside this final block only, never back into tasks, logging each changed answer. Keep round 4's per-task metric names (durationMs, clicks, deadClicks, blocked, keys, wheels, seq) and the current moderator console as the results side. Use the wording in the POC `study/public/study.js` and nur `prototype/public/study/study.js`, not `telemetry/survey-text.ts`.
  Done when an E2E runs a participant through consent, two tasks with SEQ and notes, a give-up, and the final block with a Back that changes a SUS answer, and the stored session holds every answer with round 4's names.
  Depends on EXP-010. Size: L.
- [x] EXP-015 · Study sessions and traces reach the server and the results page reads them
  Study traces live only in the moderator's IndexedDB (ADR 0376, study replay is a first-party recorder) and answers only in localStorage, so a cleared browser loses a session. Upload each session's answers and trace batches to the API at task edges and every minute, as the POC and nur did, into a study table per workspace with no PHI, and record the viewer camera (centre, zoom, slide) in the trace, because DOM frames do not hold the WebGL canvas. The results page gets per-task and per-participant tables (success, time, clicks, dead clicks, SEQ, first click, time to first action, path straightness), SUS per participant and mean, the notes grouped by task, replay that moves the camera, JSON and CSV export, a mark that keeps dry runs out of results, and a round 4 against this round view that uses only the numbers quoted in the round 4 deck.
  Done when an API test stores and reads a session, an E2E records a session in one browser and replays it with camera moves in another, the CSV holds one row per task attempt, and dry runs are excluded.
  Depends on EXP-014. Size: L.
- [x] EXP-016 · Each study participant starts from the same fresh seeded project
  Study tasks submit, sign off and change data, so every participant must start from the same state. Seed, per participant code, a small project in a dedicated study workspace on the dev app from the showcase seed's parts (slides, AI results, a review task, a queue, an annotate slide), CPU only and in seconds on the Modal seed function, and remove it after the session's data is exported. Keep GPU steps out of timed tasks. Write an ADR on per-participant seeding against a shared reset.
  Done when a seed test makes two participant projects with the same start state, a study task's start path resolves inside the participant's project, and a deployed run seeds one participant project in under 30 seconds.
  Depends on TEST-057. Size: M.
- [ ] PILOT-010 · The owner's changes to the study after going over it
  On 2026-11-19 the owner asked for a task to go over the study mode at `/study` on app.parfocal.eu (study templates, the pilot tasks, the task guard and session replay) and said there will be changes. Before building anything, the agent who picks this up asks the owner in chat, or through `docs/decisions.md`, to walk the study with them and list the changes, then turns each change into a step of this task or a task of its own.
  Done when the owner's list of changes is written in this task's log, each change is built with a spec or moved to its own task, and the owner has gone over the study again on the deployed app.
  Depends on EXP-010. Size: M.

- [x] PILOT-012 · The round 5 study protocol and thesis tables against round 4
  On 2026-11-23 the owner asked for the study to be organised so it matches the earlier rounds and can all go into the thesis. Write `docs/project/study-round-5.md`, the protocol: the research questions, the participants (3 to 8 non-specialists, moderated by default), the consent and the anonymous codes, the setup per participant (a fresh project from EXP-016), the 11 round 5 tasks, each mapped to its round 4 task or marked new with its success rule, the metrics with round 4's names, the questionnaires word for word, the moderator script and the timed log, as in nur's `docs/testing/sessions/_template.md`, and the pilot run. Keep an analysis script in the repo that reads the console's JSON or CSV export and writes the thesis tables and figures as files: per-task success, time, clicks, dead clicks and SEQ, SUS per participant and mean, notes grouped by task, and a table of round 4's reported figures beside round 5's, using only the numbers quoted in the round 4 deck. Describe results descriptively for a small sample, with no significance tests. Note where each output goes in the thesis: section 3.3, chapter 4 as the usability test of the application, and the appendix of usability test materials and results.
  Done when the protocol is written, the script turns a sample export into the tables and figures with a unit test on a fixed fixture, and the protocol names every place a number comes from.
  Depends on EXP-014. Size: M.
- [x] PILOT-013 · A guided tour runs over the real app, ringing each control, and switches between the role accounts
  On 2026-11-23 the owner asked for the clickable walkthrough of the mock's Play all (the frozen mock in docs/design and its DEMO list): a ring around the real control, a bubble with the chapter, step N of M and a chip You are NAME, role, a click on the ringed control advances, and the tour covers every function of the app, as each role. The static walkthrough page of PILOT-011 is not that. Build the tour engine in apps/web over the real app and the seeded data: steps in a typed file with chapter, role account, route by seeded name, an anchor (a data-tour attribute added to the real control), the bubble text and how it advances (click the anchor, reach a route, or Next). Seeded names resolve to IDs at run time, because a reseed changes them. A tour menu lists the chapters, Play all, Back, Skip and Stop, and keeps the place across reloads and sign-ins. When a step needs another role, the tour switches account in one click through a dev-only server switch limited to the six seeded role accounts and back to the account that started the tour, on only when a server flag is set for the dev environment, started only by a member with admin rights, audited, and with no password reaching the client, recorded in an ADR, with OPS-014 removing it with the role accounts. Write chapter 1, upload and import, and chapter 2, review as reviewer A, from scripts/walkthrough/chapters as the content source.
  Done when a Playwright spec on the fake API plays chapters 1 and 2 and checks that every anchor exists with a non-zero box and the ring lands on it, an API test covers the switch's refusals (flag off, not admin, not a role account, production), and one deployed run on app.parfocal.eu plays both chapters across the role switch.
  Depends on PILOT-011. Size: L.
- [x] PILOT-014 · The guided tour covers every function of the app, per role
  Write the remaining tour chapters on PILOT-013's engine so the tour matches every chapter of scripts/walkthrough/chapters: projects, the viewer and its tabs, annotate, the task wizard, review as each reviewer, the queue and adjudication, sign off and dataset, cases and reports, jobs and model runs, search, notifications, team and settings, admin, and the participant study, with the refused and empty states shown by the role that sees them. GPU steps say so and are skippable.
  Done when the Playwright spec plays every chapter on the fake API with every anchor present and ringed, and a deployed run as each role reaches the end of every chapter, recorded in a result file.
  Depends on PILOT-013. Size: L.
- [x] EXP-017 · Every round 5 study task can be done in a fresh participant project
  The PILOT-012 protocol found that the patient-details task asks for the doctor who sent the case in, but the participant seed of EXP-016 (each participant starts from the same fresh seeded project) names no sending doctor. Check each of the 11 round 5 tasks in apps/web/src/study/study-model.ts against what python -m parfocal_deploy.study seed puts in the project: its start page opens, the thing it asks for exists, and its success check can fire. Add what is missing to the participant seed with fictional names only, such as a sending doctor on the case information.
  Done when a test seeds a participant project and asserts each task's precondition, a Playwright spec on the fake API reaches each task's success, and a deployed dry run of all 11 tasks as one participant code is recorded in a result file.
  Depends on EXP-016. Size: M.
---

## 40 PROJ · Projects, privacy modes, class taxonomy and templates

A project holds slides, AI results and review tasks. Cases inside it are optional ([ADR 0053](adr/0053-ai-results-review-direction.md), doc 37 "Data model").

- [x] PROJ-000 · Research check
  Done when an ADR records the project model (project, optional case, slide, result sets), the privacy modes and the project roles, and what each existing table (cases, patients, slides) becomes.
  Depends on ADAPT-000. Decided in [ADR 0062](adr/0062-project-model.md).

- [x] PROJ-001 · Project model and API
  A project has a short ID (P07), a name, a colour, a privacy mode, an analysis template, a class taxonomy, members with project roles and a status. Cases are optional, and loose slides belong to the project directly.
  Done when migrations, API tests for create, list, update and archive, and isolation tests pass, and every change is audited.
  Builds on the minimal `projects` table from ADAPT-004 and adds the API and the remaining fields ([ADR 0054](adr/0054-hospital-code-inventory-and-revert-order.md)). The contract is in [ADR 0064](adr/0064-project-api.md), and the taxonomy table comes with PROJ-004.
  Depends on IAM-004, ADAPT-004. Refs mock: project, kit: Information architecture.

- [x] PROJ-002 · Privacy modes
  De-identified, the default, has no patient fields in any response or screen, strips names from file metadata on upload and hides label and macro images. Clinical allows patient fields, every one optional, with hidden names and logged access. Changing a project from de-identified to clinical needs a researcher with admin rights and a reason.
  Done when API tests prove no patient field leaves a de-identified project, clinical reads are audited, and the mode change needs a researcher with admin rights and a reason. Names in the original file's own metadata moved to SEC-028 (identifying text in de-identified originals), because stripping them changes the stored bytes that decision 10e keeps.
  Depends on PROJ-001, SEC-004, SEC-009. Refs doc 37 "Data model", mock: newcase.

- [x] PROJ-003 · Project roles
  Owner, reviewer and viewer per project, on top of the workspace roles (IAM-022). Opening a project needs a project role, researchers included, and the creator becomes owner. A reviewer sees only the slides of their tasks, a viewer reads, and an owner manages the project. One API helper turns the workspace grant and the project role into the effective grant, and row-level security stays per workspace ([ADR 0062](adr/0062-project-model.md)). The project routes of PROJ-001 already need a role to read and the owner role to change ([ADR 0064](adr/0064-project-api.md)). This task applies the role to the case and slide routes and decides what happens to a project owner whose workspace role becomes reviewer.
  Done when the permission test runs every project endpoint for every project role, and an isolation test hides another project's slides from a reviewer.
  Depends on IAM-022, PROJ-001.

- [x] PROJ-004 · Class taxonomy per project
  Class names, colours and keys 1 to 9, started from a template (PanNuke, sentinel node) and checked for colour distance (DS-002). Mappings from imported class names (Neoplastic, tumour_cell) are stored per project and reused (RSET-005).
  Done when API tests cover templates, custom classes, the colour check rejecting a colour too close to another, and a stored mapping applied to a second import.
  Depends on PROJ-001. Refs doc 37, mock: upload/check. The API carries its own port of the colour check, so this no longer waits for DS-002 ([ADR 0067](adr/0067-class-taxonomy-and-colour-check.md)).

- [x] PROJ-005 · Analysis templates
  A project turns on an analysis template. Sentinel node staging adds the staging hero, the area list and the measure step (REVIEW-003, REVIEW-004, CASE-004, MEAS-006). Cell review adds unsure zones and cell typing. None shows objects, layers, decisions and the opinion form only.
  Done when API tests cover each template and component tests show the staging cards only with the staging template.
  Depends on PROJ-001. Refs doc 37 "Viewer", mock: case.
  Size: M.

- [x] PROJ-006 · Project page
  A header with the name, privacy tag, members and Upload and New review task, then tabs. Slides lists the slides grouped by case with result sets and reviewers, filters (result set, needs review, no results) and a search, and a row opens the slide with Open shown on hover. Review tasks lists the project's tasks. Settings is PROJ-008. Files dropped anywhere on the page open the upload (INGEST-021).
  Done when component tests cover each tab and filter, and E2E opens a slide from a row and starts an upload by dropping files.
  Depends on PROJ-001, WL-001. Refs mock: project, doc 38 "Project", doc 40 R5.
  Size: M.

- [x] PROJ-007 · New project and new case
  New project asks for a name, the privacy mode as plain radio rows with a sentence each, a template and a class list. New case inside a project asks for its ID and specimen, and patient fields only in a clinical project.
  Done when component tests cover both forms in each privacy mode and E2E creates a project and a case.
  Depends on PROJ-002, PROJ-004, ADAPT-005. Refs mock: newcase.
  Size: M.

- [x] PROJ-008 · Project settings
  Privacy mode, review defaults (blind review, hide the AI for a first read), the default study template (EVAL-007) with the decision style and the display defaults and locks it presets for new tasks (GUIDE-015, TASK-011, [ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks), the analysis template, the taxonomy, the opinion form (GUIDE-006), automatic imports (REMOTE-002), the ID matching thresholds (IoU for regions, distance for cells, [ADR 0071](adr/0071-object-id-grammar.md)) and members with project roles. In a clinical project the settings also pick the clinical report template, and the Members zone gains a "Can sign out" column with Own cases, Any case or Never per member (PROJ-009). Viewers show Never, dim, with "Viewers cannot sign out", and setting Never for the last member who could sign out shows the warning that every report would go for co-sign ([ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Done when component and API tests cover each setting and its audit entry, and component tests cover the Can sign out column with a viewer and the last-member warning.
  Depends on PROJ-003, PROJ-004, PROJ-005, GUIDE-006, PROJ-009, REPORT-024. Refs mock: project/settings, doc 43, doc 44.
  Size: L.

- [x] PROJ-009 · Can sign out, a project right in clinical projects
  Each member of a project in Clinical privacy mode holds Can sign out as Own cases, Any case or Never. Own cases is the default for the owner and for project reviewers, and covers a case when the member holds an assignment on one of its slides. Viewers are fixed at Never. Only the project owner changes the value, every change is audited, and setting Never for the last member who could sign out is allowed and answered with a warning. The right does not exist in a de-identified project. The permission page is regenerated with the right ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md) (researcher and reviewer with admin rights), [ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Done when the table-driven permission test gains rows for Own cases on an own and another case, Any case and Never, API tests cover the defaults, a refused change by a non-owner, a refused value for a viewer, the last-member warning and a de-identified project without the right, and the audit entry is checked.
  Depends on PROJ-003, PROJ-002, IAM-024. Refs mock: project/settings, doc 43, doc 44.

- [x] PROJ-010 · Delete a project
  Any project owner may delete any project behind a typed confirmation of its name, the owner's answer to decision 20b on 2026-11-02. Delete is a soft delete through the existing `deleted_at`: the project leaves every list and route, and its slides, stored originals, result sets, review tasks, decisions, evaluations and audit entries stay in storage and can be restored. Rows and bytes are erased for real only through the GDPR erasure path of SEC-021 (GDPR documentation), never from this action ([ADR 0064](adr/0064-project-api.md), the project API, gains this rule). The Settings danger zone of PROJ-008 (project settings) gains the action.
  Done when API tests cover delete by an owner, refusal for a viewer and reviewer, the typed confirmation, the audit entry, isolation, hidden routes after delete, a restore, and a check that no row or stored byte was removed, and a component test covers the confirmation dialog.
  Depends on PROJ-003, ONB-005.
  Size: M.

- [x] PROJ-011 · Restore a deleted project and revoke its links
  PROJ-010 soft-deletes a project and restores it only through `POST /api/projects/{id}/undelete`, and a shared report link to a deleted project answers 410 but its owner cannot revoke it, because the revoke route 404s on a deleted project. Add a Deleted projects list in Admin with Restore for owners, and let the owner revoke a deleted project's report links.
  Done when a browser test deletes a project, finds it in Deleted projects, restores it and sees it back in every list, and an API test revokes a deleted project's report link.
  Depends on PROJ-010.
  Size: S.

- [x] PROJ-012 · Removing a class that stored work uses is refused, not a crash
  `PUT /api/projects/{id}/classes` checked only task annotations before it deleted a class, so a class used by a person's own annotation, an imported result set, a review edit, a skip or a decision broke a foreign key and answered 500. The write isolation suite of SEC-043 (every write route is sent as another workspace) found it when the owner of a seeded project replaced its class list. Check every column that points at a class without a cascade.
  Done when an API test removes a class that a person's own annotation uses and gets 409 `class-in-use`, and a test pins the list of columns the check reads.
  Size: S.
- [x] PROJ-013 · New project opens its drawer anywhere and an empty result layer can be deleted
  On 2026-11-17 the owner found on app.parfocal.eu that the New project button sends them to the first project in the list instead of opening the create drawer, and that the result sets tab of a project has no way to delete an empty result layer.
  Open the create-project drawer over the current page wherever the button is (projects list, home, palette) with no navigation to any project, and go to the new project after creating. Give an empty result layer or set a visible delete action with a confirm, and let the API allow it. A layer with results keeps its current rules.
  Done when unit tests cover both, API tests with `uv run pytest -m db` cover deleting an empty layer, and one Playwright spec for each bug passes.
  Size: S.

---

## 41 RSET · Result sets and AI result import

Importing AI results made elsewhere is first class. A result set is one import or one model run on one slide ([ADR 0053](adr/0053-ai-results-review-direction.md), doc 37 "AI results and import").

- [x] RSET-000 · Research check
  Done when an ADR names the parsers for GeoJSON, QuPath exports, CSV and TSV, and masks and heatmaps, and the Parfocal JSON schema is drafted.
  Decided in [ADR 0070](adr/0070-result-file-parsers.md), with the [draft schema](reference/parfocal-results-v1.schema.json) and a [spike](results/2026-10-18-result-parsers-spike.md).

- [x] RSET-001 · Result set model and API
  Per slide: model name and version, date, source file or run, imported or run here, class mapping, object count and stats. The AI output is immutable. Result sets list in the project and the slide view.
  Done when API tests cover create, list and delete, isolation tests pass, and a test proves an imported set cannot be edited. The confirmation before deleting a reviewed set moved to RSET-009 ([ADR 0077](adr/0077-result-sets.md)).
  Depends on PROJ-001, ANN-020.

- [x] RSET-002 · Parfocal JSON schema and validator
  A documented schema with a template to download and a validator in the API and as a command line tool.
  Done when schema tests accept the template and reject each documented error with its line. The help drawer moved to RSET-010.
  Depends on RSET-000. Refs mock: formats, doc 38 answer 7.

- [x] RSET-003 · Readers for GeoJSON, CSV and masks
  GeoJSON including QuPath exports, CSV or TSV of cells or detections with a column-mapping step, and masks and heatmaps as PNG or TIFF aligned to a slide level.
  Done when parser tests read a fixture of each kind into the same object form, including a QuPath export and a CSV with renamed columns. The readers and the object form are in [ADR 0070](adr/0070-result-file-parsers.md), and the fixture must be a real QuPath 0.7 export.
  Depends on RSET-001, RSET-000.

- [x] RSET-004 · Pairing results with slides
  Results pair with slides on drop by folder shape first (next to the slide or in a folder named like it), then file name, then an embedded slide ID, each with how it was paired and how sure it is (sure, likely). The user can pick another slide in a row, and a result that matches no slide waits until one is picked.
  Done when unit tests cover each pairing rule and a tie, and API tests cover an override and an unpaired result.
  Also lets an upload say it is a result file and which slide or slide upload it pairs with, and has the ingest job of INGEST-017 (publish step and slide status) import a paired file as a result set once its slide is ready. Today the upload metadata cannot mark a result file, so a result file sent through the upload API is refused as not a slide.
  Decided in [ADR 0125](adr/0125-result-files-pair-in-python-and-import-as-their-own-job.md) (result files pair in Python and import as their own job). The import writes regions and zones, and cells wait for RSET-011 (cells from imported files).
  Depends on RSET-001. Refs mock: upload/files.

- [x] RSET-005 · Import checks and fixes
  Schema and parse errors name the line or feature and offer a downloadable error report and "import the other N". A coordinate or scale mismatch guesses the level or microns per pixel and shows both overlays with the share on tissue. Unknown classes are mapped to project classes once and remembered (PROJ-004). Missing scores count as no score or as 1.0.
  A heatmap with no slide at Check offers "Choose a slide" or "Leave it out", and either clears it. A result file that lands outside its slide changes nothing and says so on the project page. Each problem shows in place in the upload or the project, in the issue styles of SHELL-010.
  Done when tests cover each problem with fixtures: three objects without a class, a heatmap at level 2 scaled by 4, three new classes, rows without a score, a heatmap without a slide and a file outside its slide.
  Depends on RSET-003, RSET-004, PROJ-004. Refs mock: upload/check, mock: upload/unmatched, mock: project/importfail, doc 44.
  Size: L.

- [x] RSET-006 · Add a result set from the viewer
  On an open slide a file is previewed as an overlay before it is saved, with alignment and scale fixes, and shown next to the existing sets once added.
  Done when E2E adds a GeoJSON from the slide view, fixes its offset and sees it in Layers.
  Depends on RSET-005, VIZ-001. Refs mock: upload/viewer.
  Size: M.

- [x] RSET-007 · Reviewed layer
  Reviewer edits (retype, outline, delete, add) are recorded per reviewer in a layer over the AI set, so the AI output is never overwritten and can be compared with what reviewers made of it. Added objects get IDs with a plus (OBJ-003).
  Done when API tests cover each edit, prove the AI set is unchanged, and compare a reviewed layer with its set.
  Depends on RSET-001, OBJ-001, ANN-020.

- [x] RSET-008 · Export reviewed annotations
  Reviewed annotations export as Parfocal JSON and GeoJSON with full IDs, per reviewer or as the consensus after adjudication.
  Done when round-trip tests export and re-import a reviewed layer with no loss.
  Depends on RSET-007, OBJ-001.

- [x] RSET-009 · Confirm deleting a reviewed result set
  Deleting a result set that a review task or a reviewer's decision uses needs `confirm=true`, and the response says how many tasks and decisions it touches.
  Done when API tests refuse the delete without confirmation when a task uses the set, allow it with confirmation, and allow an unreviewed set without it.
  Depends on RSET-001, TASK-001. Split from RSET-001 by [ADR 0077](adr/0077-result-sets.md).

- [x] RSET-010 · Help drawer "What files work?"
  The drawer opens from the upload and from an import error, lists the formats that import, links the Parfocal JSON template and schema, and explains the error codes of the validator.
  Done when a component test opens it from both places and shows each format.
  Depends on RSET-002. Split from RSET-002 so the schema and validator have no screen work. Refs mock: formats.
  Size: S.

- [x] RSET-011 · Cells from imported files
  An imported GeoJSON, QuPath export, Parfocal JSON or CSV writes its cells into chunks with the chunk store of AIP-013, numbered per slide and inheriting the numbers of cells an older set shares (OBJ-002, IDs across result sets), with each cell's region from the regions it lies in. It writes them with `build_cells` and `write_cells` and adds the rows with `ChunkRow.of`, and it adds each class's cell count from the chunk entries to the set's class counts, which `finish` counts only for regions and zones today. The API already reads chunk files from object storage since AIP-013 (result chunk store), so review order and cell scopes see them. Sets imported before this task have no cells, and their kept source file can be imported again as a new set.
  Done when an imported QuPath 0.7 export shows its cells in a ready set, a second import of it inherits every cell number, and a review task with a cell scope reads its chunks from MinIO.
  Depends on RSET-004, AIP-013. Split from RSET-004 by [ADR 0125](adr/0125-result-files-pair-in-python-and-import-as-their-own-job.md) (result files pair in Python and import as their own job).
  Decided in [ADR 0127](adr/0127-imported-cells-keep-numbers-by-centre-and-take-the-innermost-region.md) (imported cells keep their numbers by centre distance and take the innermost region): cells match older sets by the vertex-mean centres of their summary files within 4 µm, each cell takes the innermost region of its own set, and a file of only cells imports.

- [x] RSET-012 · Large result files in bounded memory
  A result file of 1.6 million cells imports through the real worker within the 2 GiB memory request of the Modal worker (`INGEST_MEMORY_MIB` in `parfocal_ingest.settings`, with a 4 GiB hard limit in `INGEST_MEMORY_LIMIT_MIB`, as the owner chose on 2026-11-02), with the GeoJSON features read in batches instead of one decoded tree, and the job's lease never lapses during the import step. The [cell import result](results/2026-11-01-cell-import.md) measured about two minutes and 6 GB of memory for a 900 MB GeoJSON outside the worker.
  Done when a benchmark imports the synthetic 1.6 million cell GeoJSON through `python -m parfocal_ingest` against MinIO, records the peak memory and the step time in a result file, and the job is claimed once.
  Depends on RSET-011. Split from RSET-011 by [ADR 0127](adr/0127-imported-cells-keep-numbers-by-centre-and-take-the-innermost-region.md) (imported cells keep their numbers by centre distance and take the innermost region).
  Decided in [ADR 0128](adr/0128-result-files-stream-through-a-byte-scanner-into-cell-columns.md) (result files stream through a byte scanner into cell columns): JSON arrays are read in batches by a byte scanner and msgspec, cells are kept as numpy columns spilled to the work folder, and the worker writes chunks from those columns. The [bounded cell import result](results/2026-11-01-bounded-cell-import.md) measured 824 to 1,025 MiB and 42 to 45 s per import, claimed once.

- [x] RSET-013 · Heatmap storage and the import check leftovers
  An imported heatmap is stored and shown after the uploader accepts the level and scale guess, instead of ending with `result-heatmap-not-stored`. Each scale guess carries its share on tissue, an unreadable `.png` or `.tif` heatmap is refused with a named problem, and uploads left waiting on the uploader's choices in quarantine are swept after a set time.
  Done when the RSET-005 test of a heatmap at level 2 scaled by 4 ends in a ready set, a test refuses a corrupt `.png` with its named problem, a test checks the share on tissue of each guess, and a test sweeps a waiting upload past its time.
  Depends on RSET-005. Split from RSET-005 on 2026-11-14.
  Size: M.

- [x] RSET-014 · Imported heatmaps on the slide, and a choice of scale guess
  RSET-013 stores an accepted heatmap as a byte grid beside its result set, but the viewer does not draw it yet, and the uploader can accept only the first level and scale guess. The viewer fetches the stored grid and draws it as a heatmap layer in Layers with the VIZ colour maps, and the import choices take a `heatmap_level` so the uploader can pick any guess, each shown with its share on tissue.
  Done when a component test picks the second guess and the import ends ready at that level, and an E2E imports a heatmap, opens the slide and sees it in Layers over the right tissue.
  Depends on RSET-013, VIZ-001.
  Size: M.

- [x] RSET-015 · Masks import as result sets
  An instance mask or a class mask as PNG or TIFF, dropped on the upload page beside its slide or onto a slide already there, imports through the same pairing, isolated parse and import checks as GeoJSON and becomes a result set of regions or cells with its classes mapped, using the RSET-003 (readers for GeoJSON, CSV and masks) readers that today only unit tests call. The import check tells a mask from a heatmap, asks for the level or scale when the size does not match a slide level, and refuses an empty or all-background mask with a plain reason. Found by the thesis evaluation of FR2 (import of model outputs) on 2026-11-25.
  Done when API tests import a fixture instance mask and a class mask into result sets with the expected object counts, classes and level-0 outlines, a mask whose size matches no level is refused or asks for a scale, and a real-stack Playwright test uploads a slide with a mask and sees its objects drawn.
  Depends on RSET-003, RSET-014.

---

## 42 OBJ · Object IDs

IDs short enough to say out loud, scoped to the slide ([ADR 0053](adr/0053-ai-results-review-direction.md), doc 37 "IDs for objects", kit: ID system).

- [x] OBJ-000 · Research check
  Done when an ADR fixes the ID grammar, the full path, the overlap threshold and the split and merge rules.
  Decided in [ADR 0071](adr/0071-object-id-grammar.md). The thresholds are project settings with defaults, because the kit lists them as an open question for the owner.

- [x] OBJ-001 · ID grammar and allocation
  T for AI regions of any class, T2·C145 for a cell inside a region, C for other cells, R for regions of interest, Z for unsure zones and M for measurements, allocated per slide and stable. Cells are numbered once per slide, so T2·C145 and C145 are the same cell. The full path is `P07/S26-04812/A1/T2·C145`, percent-encoded per segment with `~` for a loose slide's case, and `~` is refused as a case label ([ADR 0071](adr/0071-object-id-grammar.md)).
  Done when unit tests cover allocation order, the full path and parsing every form back.
  Depends on OBJ-000, RSET-001.

- [x] OBJ-002 · IDs across result sets
  When a new set arrives on a slide, objects that overlap an existing object above the threshold inherit its ID, new objects get new IDs, and missing ones show as "not in this set".
  Done when tests on two fixture sets cover inherited, new and missing objects.
  Depends on OBJ-001.

- [x] OBJ-003 · Split, merge and added objects
  Splitting T2 gives T2a and T2b and keeps T2 in the history. Merging T2 and T3 keeps T2 and retires T3 as an alias. Objects a reviewer adds get a plus, as in T6⁺.
  Done when unit tests cover each rule and an alias that still resolves.
  Depends on OBJ-001, RSET-007.

- [x] OBJ-004 · ID resolution and search
  Any part of a full path resolves to the object, including aliases, for links, search (CASES-009) and the palette (CMD-002).
  Done when API tests resolve every form and an alias after a merge.
  Depends on OBJ-003.
  Size: M.

- [x] OBJ-005 · IDs on the slide and in lists
  ID labels on the slide (switchable in Layers), the object ID tag in every list (DS-008) and copy of the full ID.
  Done when component tests cover labels on and off and copying, and a golden test places labels without overlap on the fixture.
  Depends on OBJ-001, DS-008, VIEW-026.
  Size: M.

---

## 43 TASK · Review tasks and the slide pipeline

A researcher hands slides to reviewers as a review task ([ADR 0053](adr/0053-ai-results-review-direction.md), doc 37 "Pipeline").

- [x] TASK-000 · Research check
  Done when an ADR records the slide pipeline (uploaded, AI running or imported, ready, assigned, in review, submitted, disagreement queue, signed off, exported), what is derived and who moves each state.
  Depends on ADAPT-007. Decided in [ADR 0069](adr/0069-slide-pipeline.md).

- [x] TASK-001 · Review task model and API
  A task (RT-14) has a name, a project, slides or cases, a result set, reviewers, a split (everyone reviews all, split evenly, chosen per slide), a scope, an opinion form version, blinding, the start mode (guided or full viewer), a due date and reminders.
  Done when API tests cover create, edit, list and each split, with isolation and audit.
  Depends on PROJ-003, RSET-001, TASK-000. A task refuses a result set that is not `ready` or is deleted ([ADR 0077](adr/0077-result-sets.md)).
  A project reviewer reads only the slides of their tasks, so this task extends `project_access.readable` and the case check with task slides ([ADR 0065](adr/0065-project-role-enforcement.md)).
  Since 2026-11-01 a task also pins a decision style and its Counts as mapping from its study template. GUIDE-015 (decision styles with the raw answer and Counts as) adds them ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating).

- [x] TASK-002 · Slide states per task and reviewer
  Each slide in a task moves through the pipeline per reviewer, with derived states (imported, ready) and states people move (submitted, signed off), each transition audited. One pure function derives the states from stored facts, and only submit, reopen, sign-off and task reopen are stored moves ([ADR 0069](adr/0069-slide-pipeline.md)).
  Done when a table-driven test covers every allowed and refused transition with its actor.
  Depends on TASK-001.

- [x] TASK-003 · Scope and progress
  Scopes are all regions, a random N cells per slide that is the same for every reviewer, cells below a score, objects inside ROIs, and unsure zones. Progress counts against the scope, as in 37 of 50 sampled cells.
  Done when unit tests prove the sample is deterministic and shared, and progress counts match on a fixture.
  Depends on TASK-001, OBJ-001.

- [x] TASK-004 · Blinding and first read
  Reviewers see others' decisions and comments only after they submit. A project can hide the AI for a first read and reveal it afterwards. The researcher sees everything.
  Done when permission tests cover each role before and after submit, and API tests show the AI hidden before a first read, shown after it, and the first read kept unchanged.
  Depends on TASK-002, GUIDE-001. The first read is a stored step that is never changed, and the AI is hidden from a project reviewer on that slide until it is recorded ([ADR 0118](adr/0118-blinding-and-a-kept-first-read.md)).
  Split on 2026-10-31: the E2E that reveals the AI after a first read moved to TASK-010, because it needs the review screens.
  Display locks, such as confidence hidden for a round, also keep a reviewer blind to part of the AI. They are TASK-011 (display defaults, locks and presets, [ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).

- [x] TASK-005 · New review task stepper
  A flow page that starts with the kind, review AI results or annotate, then Slides, Reviewers, What to check (review tasks only), How it runs, and Send. For an annotate task, the first step offers the presets of TASK-015, Slides may include slides with no result set, What to check holds the check options, and How it runs holds the blind first switch (COLLAB-017), where every visited step can be clicked. Reviewers are picked in the token field (DS-020). The estimate follows every choice. What to check holds the decision question: the four decision styles as plain radio rows, and under the picked one the Counts as line with its preview bar and a Preview of the question card, with the mapping steppers for 5-point certainty (GUIDE-015, [ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating). Send is the one place that sums the task up, with a Change link per row and an optional note to the reviewers. It shows no preview of the email.
  Done when component tests cover each step, the estimate, each decision style with its Counts as line and a refused mapping with no agree or no disagree answer, and E2E creates a task from the project page and from the end of an upload.
  Depends on TASK-001, TASK-013, TASK-015, DS-020, DS-022, GUIDE-015, PROTO-020. Refs mock: task/check, mock: task/decision, mock: task/send, doc 39, doc 44.
  Size: L.

- [x] TASK-006 · Invitations to a task
  Inviting someone new to a task sends an email without PHI that names who asked, the project, the work and the due date. Accepting creates the account and opens the first slide (ONB-003).
  Done when API and E2E tests cover invite, accept and landing on the first slide.
  Depends on TASK-001, IAM-007, NOTIF-004.
  Size: M.

- [x] TASK-007 · Nudge, reassign and change a task
  The researcher nudges reviewers who are behind with a message, reassigns slides, adds a reviewer and changes the due date, each audited and notified. Reassigning moves a reviewer's slides that are not started by default, or every slide, and then the decisions already given stay with the first reviewer's name and the new reviewer starts fresh on those slides. A reassign never goes to the same person.
  Done when API tests cover each action, both ways of reassigning with the decisions kept under the first reviewer, and a refused reassign to the same person, and E2E nudges from Assigned by me and from Team (TEAM-007).
  Depends on TASK-001, NOTIF-001. Reassigning never drops a recorded first read ([ADR 0118](adr/0118-blinding-and-a-kept-first-read.md)). Refs mock: team/nudge, mock: team/reassign, mock: team/partial, doc 44.
  Size: L.

- [x] TASK-008 · Submit a slide review
  A slide is submitted only when every object in the task's scope on it has a decision, with Not sure counting as decided, and every required opinion question is answered ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating). Otherwise the API refuses with a problem that lists the open objects and the unanswered questions. Objects a reviewer added sit outside the scope and never block. On screen the primary is disabled while anything blocks. One blocker shows as the reason under it, as in "T5 is still open.", and two or more show as a "Before you submit" list with a Go to link per row, which jumps to the object, opens the cells panel at the first open cell or focuses the question. Skipped objects have hollow dots and are exactly what the list shows. The primary reads "Submit and open slide 9", or "Submit and finish the task" on the last slide. Submitting saves the review and opens the next slide, and the Submit buttons of the slide behind it are off and say why. A failed submit shows an inline error under the primary saying that every decision is saved, and the primary reads Try again. A submitted review can be reopened by its reviewer until sign-off.
  Done when API tests refuse a submit with an open object and with an unanswered required question, accept one whose last open object was answered Not sure and ignore added objects, component tests cover one blocker, several blockers with each Go to link and a failed submit, and E2E submits, reopens and submits again, and the next slide opens.
  Depends on TASK-002, GUIDE-007, GUIDE-015, CASES-020. Refs mock: guided/skipped, mock: guided/required, mock: guided/submitfail, mock: next, doc 44. In a task that hides the AI, the first read comes before submit and the API answers `first-read-needed` without it ([ADR 0118](adr/0118-blinding-and-a-kept-first-read.md)).
  Size: L.

- [x] TASK-009 · Study template in a new review task
  The first step of a new review task asks for the study template, with the project's default picked. The template fills what to check, the opinion form and how and when, and each step marks what came from the template. Changing a preset keeps the template for the report. The summary names the template ([ADR 0097](adr/0097-report-templates-built-from-blocks.md)).
  The API only records the pinned version, so the stepper fills the steps from the presets itself, and a template with its own opinion form questions publishes them as the project's next form version first ([ADR 0120](adr/0120-study-templates-are-workspace-rows-and-tasks-only-pin-them.md), study templates as workspace rows that a task only pins).
  Done when component tests show each step filled from two different templates and a changed preset kept, and E2E creates a task from a template and finds its blocks in the report.
  Depends on TASK-005, EVAL-007. Refs mock: task, doc 43.
  Size: M.

- [x] TASK-010 · Reveal the AI after a first read, end to end
  In a task that hides the AI, a reviewer opens a task slide and sees no AI objects, answers the opinion form, adds an object they found, records the first read, sees the AI appear, gives decisions and submits. Their first read stays as it was recorded.
  Done when E2E walks that flow and checks that the AI is absent before the first read and present after it, and that the first read is unchanged after the decisions and the submit.
  Depends on TASK-004, GUIDE-002, GUIDE-007. Split from TASK-004 ([ADR 0118](adr/0118-blinding-and-a-kept-first-read.md)).
  Size: M.

- [x] TASK-016 · Mock API blinds like the real one
  Review of TASK-010 (reveal the AI after a first read) found the fake API still serves AI result sets while a first read is open. Answer 403 `ai-hidden` on the result set routes and return no AI objects on every slide of a hide-the-AI task until its first read is recorded, as the real API does, and treat only a 404 from `getFirstRead` as not recorded so a passing server error never shows the first-read step again.
  Done when fake API tests cover the 403 and the empty objects before and after a first read, and a component or browser test shows a 500 from the first read keeps the AI step.
  Depends on TASK-010.
  Size: S.

- [x] TASK-017 · First read notice in the full viewer and paged screen
  While a first read is open, the full viewer and the paged screen show a blank slide because the API hides the AI. Show a notice there that sends the reviewer to guided review to record the first read, and guard the `scene` search parameter so it never skips the first-read gate outside the prototype.
  Done when a browser test opens the full viewer and the paged screen of a hide-the-AI task before the first read and finds the notice and its link, and a test shows `scene` is ignored on a real task.
  Depends on TASK-010.
  Size: S.

- [x] TASK-018 · Sample size in the annotate task stepper
  Review of TASK-005 (new review task stepper) found the sample check option says "about 50" while the preset sends 200, as ADR 0238 (check options and presets on annotate tasks) sets, so the estimate disagrees with the request. Fix the text and the estimate to use the sent size, add a sample size input to What to check sent as `random-cells.count`, align the UI by-hand preset order with the API preset, and add a component test for the Kind step.
  Done when model tests show the estimate and the request use the same size, a browser test changes the sample size and finds it in the created task, and a component test covers the Kind step.
  Depends on TASK-005.
  Size: S.

- [x] TASK-011 · Display defaults, locks and presets
  A task holds display defaults preset by its study template and changed in the New review task flow: draw as, width, opacity, colour by, ID labels, confidence as a number, a word, a colour or hidden, the heatmap, the score cutoff, the other result sets, the order, the zoom around the object, moving on by itself and where the buttons sit. The task may lock confidence, the heatmap, the score cutoff, the other result sets and the order, each with a reason of 5 to 120 characters, and the API refuses a reviewer's change to a locked value. A reviewer saves presets with a name of 1 to 40 characters, unique among their presets, for one task or for all their tasks. Every decision stores the preset in force, the task default or a preset's name, and the evaluation returns who used which preset on how many objects for the report's Methods block and its Preset column ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Done when API tests cover the defaults from two templates, each lockable setting with and without a reason, a refused change to a locked value, saving, renaming and deleting presets with a refused duplicate name, the preset stored with a decision, and the preset counts in the evaluation, with isolation and audit.
  Depends on TASK-001, EVAL-007, GUIDE-015. Refs mock: task/locks, mock: layers/locked, mock: layers/preset, doc 44.
  Size: L.

---

- [x] TASK-012 · A task scope as a list of kinds
  A review task's scope becomes a list, such as all regions plus a random sample of 200 cells, as the mock's sentinel node template shows. The review order, the counts and the evaluation take every part of the list. The owner chose this on 2026-11-02, decision 4b for EVAL-007 (study template model and API).
  Done when API tests create a task with two scope parts, show both kinds in the review order and the counts, and an old single-kind task reads as a list of one.
  Depends on EVAL-007, GUIDE-012. Refs [ADR 0120](adr/0120-study-templates-are-workspace-rows-and-tasks-only-pin-them.md) (study templates as workspace rows).

- [x] TASK-013 · Annotate task kind
  A task is `review` (the default) or `annotate` ([ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md), annotate tasks on one shared layer). An annotate task pins one ready result set per slide or none, takes no scope or the check options of TASK-015, snapshots the project classes, stores no review order and refuses decisions, opinion-form answers per object, review edits and the queue with `not-a-review-task`. Ready follows the slide's ingest status. Removing a class that task annotations use is refused.
  Done when API tests create an annotate task on slides with no result set and with one, refuse a decision in it, derive Ready from the slide alone, list old tasks as `review`, refuse deleting a used class, and the isolation test covers the new columns.
  Depends on TASK-001, PROJ-004. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.

- [x] TASK-014 · Check and sign off an annotate slide
  Each assigned expert marks a slide checked, or checked with "nothing to mark" when it is empty, and can uncheck it until sign-off. The task owner signs a slide off once every assigned expert has checked it and, when the task's sign-off rule asks for it, every AI object in the check scope is checked (TASK-015), with a warning for open threads (COLLAB-012). After sign-off the shared layer is locked, and a change by the owner goes to the change log (ADJ-005).
  Done when API tests cover checking, nothing to mark, unchecking, a refused sign-off with an unchecked expert, sign-off, a refused edit after it and an owner change with its log entry, and E2E checks two slides and signs one off.
  Depends on TASK-013, ANN-030, ADJ-004. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.


- [x] TASK-015 · Check options and presets on annotate tasks
  An annotate task stores its check options ([ADR 0238](adr/0238-check-options-and-presets-on-annotate-tasks.md), check options and presets on annotate tasks): a check scope from the TASK-012 scope kinds, the check order (least sure first or by position), the sign-off rule (every object in the scope checked, or only a warning) and the export of unchecked AI objects (left out by default, or included as `ai-unchecked`). Objects that a model run inside the task adds join the scope as they land. The review order job (GUIDE-013) runs for tasks with a check scope. The presets "Annotate by hand", "Check a whole-slide run", "Check a sample", "Fix AI on selected areas" and "Mixed" fill in the options.
  Done when API tests create a task from each preset, change an option after a preset, store the least sure first order for a check scope, add the objects of a new run to the scope, and refuse sign-off with an unchecked object when the rule requires it.
  Depends on TASK-013, TASK-012, GUIDE-013. Refs [ADR 0238](adr/0238-check-options-and-presets-on-annotate-tasks.md).
  Size: M.
## 44 GUIDE · Decisions, guided review and the opinion form

- [x] TASK-019 · Adding a run to a signed-off annotate slide can carry its reason
  `POST /api/review-tasks/{task_id}/slides/{slide_id}/runs` calls `editable_layer` without a reason and takes none, so on a signed-off slide the owner always gets 400 `reason-needed` and can never add the run, while every other shared layer write takes `reason` as a query parameter. The write isolation suite of SEC-043 (every write route is sent as another workspace) found it. Take `reason` like the other routes, log the change in the layer history and ask for the reason in the web app where the run is added.
  Done when an API test adds a run to a signed-off slide with a reason and finds it in the layer history, and a browser test adds one through the reason dialog.
  Size: S.
- [x] TASK-020 · The new review task wizard shows the true slides, results and dates
  The click-through of app.parfocal.eu on 2026-11-17 found the Slides step listing "Tumour detector v1 v1.0, imported 16 Nov" 13 times, once per slide instead of once per result set, and reading "13 picked. 1 have Tumour v1.0, 12 are left out." The default study template "Cell typing study" asked for "200 random cells per slide" while the only AI result holds regions. The sent page said "Sent to 1 reviewer on 15 Oct", a date from the prototype. My work then showed "Assigned by me 0" and the bell 0 unread after the task was sent to the owner.
  List each result set once with the number of slides it covers, write the slide count as one plain sentence with singular and plural right, pick a default template whose object kind matches the chosen result, show the real send date, count tasks the person created under Assigned by me, and notify the assignee in the bell as well as by email.
  Done when unit tests cover the result set grouping, the sentence and the template choice, and a browser test sends a task and finds the real date, one result row, Assigned by me 1 and a bell notification for the assignee.
  Size: M.

Doctors judge AI objects in a simple guided mode, or in the full viewer with the same keys ([ADR 0053](adr/0053-ai-results-review-direction.md), doc 37 "Doctors first").

- [x] GUIDE-000 · Research check
  Done when an ADR records the decision model, the disagree reasons per object kind and the opinion form schema.
  Decided in [ADR 0072](adr/0072-decisions-reasons-and-opinion-forms.md).

- [x] GUIDE-001 · Decision model and API
  Agree, Disagree or Not sure per object and reviewer, a reason on Disagree, saved at once, changeable until sign-off, and audited.
  Done when API tests cover each decision, a change, a refused change after sign-off and the audit entry.
  Depends on OBJ-001, TASK-002.

- [x] GUIDE-002 · Guided review
  One object at a time with the question, the buttons and the keys of the task's decision style (GUIDE-015, [ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating), for example "How sure are you that T2 is tumor?" with 1 to 5 in the default 5-point certainty, what the AI said in a 16 px line when the style shows the claim, and a Not sure answer in every style. It moves on by itself, zooms the slide to the object, allows drag and zoom with Back to the object and Whole slide, and shows progress dots with a check, a cross or a question mark. My work is one click away, and the Guided and Full viewer switch keeps one review. The slide uses the smart minimap of NAV-006 instead of its own fixed 136 px map ([ADR 0185](adr/0185-smart-minimap-state-machine-and-placement.md)).
  Done when E2E reviews a slide by mouse and by keyboard only, unit tests cover the auto-advance, and a test proves the dots carry a glyph per state.
  Objects come in the task's review order (GUIDE-012).
  Depends on GUIDE-001, VIEW-020, GUIDE-012, GUIDE-015. Refs mock: guided/region, mock: guided/certainty, mock: guided/yesno, mock: guided/blind, doc 38, doc 40 G1, G3 and G5, doc 44.
  Size: L.

- [x] GUIDE-003 · Disagree reasons and optional fixes
  Disagree asks what is wrong with four quick reasons per object kind, coded as [ADR 0072](adr/0072-decisions-reasons-and-opinion-forms.md) lists. Redrawing the outline or changing the type is optional.
  Done when component tests cover reasons for a region and a cell, and E2E redraws an outline from guided review.
  Depends on GUIDE-002, RSET-007. Refs mock: guided/disagree.
  Size: M.

- [x] GUIDE-004 · Undo after a decision
  Every decision shows what was recorded with an Undo (DS-021), which restores the decision and the position.
  Done when E2E undoes a decision on the last object of a slide and the slide is open again.
  Depends on GUIDE-002, DS-021. Refs doc 40 G2.
  Size: S.

- [x] GUIDE-005 · Decisions in the full viewer
  K, X and U act on the selected object in the full viewer, and the Objects tab lists IDs with decisions.
  Done when E2E gives the same decisions in both modes and sees one review.
  Depends on GUIDE-001, CASE-014.
  Size: M.

- [x] GUIDE-006 · Opinion form builder
  The researcher builds a short form per project from a default template (acceptable 1 to 5, main error type, a free comment), with scale, choice, yes or no and text questions, versioned.
  Done when API tests cover each question kind and a new version leaving old answers intact.
  Depends on PROJ-001.
  The question asked of every object is not an opinion form question. It is the task's decision style, preset by the study template (GUIDE-015, [ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating).

- [x] GUIDE-016 · First read questions in the opinion form
  Each question of an opinion form says when it is asked: in the first read, after the AI is shown, or both. The first read asks only its questions, and the default form's "Is the AI result acceptable for this slide?" is asked only after the AI is shown. The owner asked on 2026-11-02 that forms be very customizable everywhere, so every question of a project's form carries the setting, and a study template's form carries it with its questions. A task picks the form version that asks what it needs. A form stored before the setting asks every question in both reads, and a task without a first read asks every question. The form builder screen shows the setting when its UI task wires it. Decision 2c, for TASK-004 (blinding and first read).
  Done when API tests show a first read asks and stores only its questions, the aided read asks the rest, a task without a first read asks everything, and an old form behaves as before.
  Depends on GUIDE-006, TASK-004. Refs [ADR 0118](adr/0118-blinding-and-a-kept-first-read.md) (blinding and a kept first read).

- [x] GUIDE-007 · Slide done card with the opinion form
  One card in one column ends a slide. It replaces the question card in guided review and is the Opinion tab of the full viewer at panel width. It shows the counts in one line, as in "55 objects checked: 48 agree, 5 disagree, 2 not sure. 1 added.", then the opinion form's questions with "Required" next to the required ones, the submit blockers of TASK-008 and the submit button. Answers save at once as a draft and can change until sign-off. There is no separate opinion screen ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating).
  Done when component tests cover each question kind, the Required mark, the counts from the mapped decisions of GUIDE-015 and the card at panel width, and E2E answers on the card in guided review and finds the same answers in the full viewer's Opinion tab.
  Depends on GUIDE-006, GUIDE-002, GUIDE-009. Refs mock: guided/done, mock: guided/required, mock: case, doc 44.
  Size: M.

- [x] GUIDE-008 · How this works
  A first-time coach in guided review with four numbered tips, reopened from How this works.
  Done when component tests cover the coach and its dismissal per user.
  Depends on GUIDE-002. Refs mock: guided/first.
  Size: S.

- [x] GUIDE-009 · Opinion answers API
  One opinion per task, reviewer and slide on the form version the task pinned, saved as a draft by merging answers, checked against each question's kind, locked once the slide is submitted until it is reopened, and audited without the answers. The reviewer and project owners read it.
  Done when API tests cover every question kind, a merge, a refused answer, the pinned version, the lock after submit and the roles.
  Depends on GUIDE-006, TASK-002. Split out of GUIDE-007 so the screen has no backend work.
  Required questions block the submit of a slide until they are answered, which TASK-008 (submit a slide review) checks ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating).

- [x] GUIDE-010 · Notes on decisions
  After any decision, in guided review, the full viewer and the cell view, an "Add a note" link and the ⇧N key (N is No in the yes or no style, DS-030) open a short field with Save on Enter and Cancel on Esc. Disagree and Unsure offer their quick reasons as toggles before the text, and none is required. A saved note shows the reviewer as avatar and name, the decision, the reasons and the text with Edit, can mention people as comments do, and never blocks moving on. Notes show as a thread on the object in the Comments tab, and under each reviewer's decision in the disagreement queue and the adjudicator view, blinded there ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)).
  Done when component tests cover writing, editing and cancelling a note with each decision, E2E adds a note with a mention in guided review and finds it in the full viewer's Comments tab and in the adjudicator view, and an axe check passes on the open field.
  Depends on GUIDE-011, GUIDE-002, GUIDE-005, COLLAB-005, COLLAB-006. Refs mock: guided/note, mock: case, doc 42.
  Size: L.

- [x] GUIDE-011 · Optional and several reasons, reasons on Unsure
  The decision API takes zero or more reason codes on Disagree instead of exactly one, and Unsure takes the optional codes `need_deeper_level`, `need_ihc`, `border_unclear` and `out_of_focus`. Existing decisions keep their single reason as a set of one. The evaluation report counts each code of a decision once ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md), amending [ADR 0072](adr/0072-decisions-reasons-and-opinion-forms.md)).
  Done when API tests cover Disagree with no reason and with several, Unsure with a code, a refused Agree with a code and the migrated rows, and EVAL tests count several codes per decision.
  Depends on GUIDE-001, EVAL-001.

- [x] GUIDE-012 · Least sure first order
  The thesis assignment promises a review that starts with the outputs the model is least sure of ([ADR 0114](adr/0114-thesis-assignment-tasks.md), tasks the thesis assignment adds). Each reviewer's objects in a task come in ascending order of the model's certainty: the calibrated probability of the AI class where the result set has one, else its score. Ties break by object ID. Objects without a score come after the scored ones in the task's fixed random order (TASK-003), so imported outputs without scores are still reviewed in an order every reviewer shares. Regions are few and all of them are checked, so the order matters most for cells. The order is computed once per task and stored, so a later recalibration does not reshuffle a running review.
  Done when unit tests cover the order on a fixture with known scores, ties, a set without scores and a mixed set, and API tests show two reviewers getting the same order and a recalibration leaving a running task unchanged.
  Depends on TASK-003, GUIDE-001. Refs doc 33 (showing type confidence to a doctor), doc 28 (calibrated type confidence).
  The order covers the regions and cells in the task's scope and is stored as one packed array per task slide in `review_order` when the task is made ([ADR 0117](adr/0117-review-order-is-stored-per-task-slide.md), review order stored per task slide). Cells are read from their chunk files through the result store. A cell's certainty is its chunk's probability for its AI class, and a chunk without probabilities gives unscored cells rather than falling back to the detection score, because the chunk format cannot mark a score as missing.

- [x] GUIDE-013 · Review order as a background job
  Storing the least sure first order reads every chunk file of a cell scope inside the request that creates or rescopes a task ([ADR 0117](adr/0117-review-order-is-stored-per-task-slide.md), review order stored per task slide). For real slides this moves onto the Postgres job engine ([ADR 0044](adr/0044-background-jobs-and-workflows.md), background jobs and workflows): the task is created at once, a job computes each slide's order, and the order route answers that the order is not ready until it is.
  Done when API tests create a cell scope task, see the order reported as not ready, run the job and read the same order the inline path gives, and a test shows a failed job retried without a duplicate order.
  Depends on GUIDE-012, INGEST-003.

- [x] GUIDE-014 · Use "decision" in code identifiers
  The docs call a reviewer's call on an object a decision since 2026-11-01, as the mock and the kit do, and the code still uses the old word. Rename every identifier that carries it to decision: the table and its migration, the API module and its routes, the OpenAPI operation and schema names, the audit event names, the generated client, the Python and TypeScript types, the test files and their fixtures, and the agent guide's product sentence. A new migration renames the table. New audit entries use the new event names, and stored entries keep the old ones because the hash chain covers them. The docs that still quote an old identifier in backticks are updated in the same change.
  Done when the API, database, isolation and client tests pass with the new names, the regenerated client has no old operation names, a test reads an audit entry written under the old event name, and a search of the repository finds the old word only in migration history and stored audit data.
  Depends on GUIDE-001. Refs mock: guided, kit: decision styles.
  Size: L.

- [x] GUIDE-015 · Decision styles with the raw answer and Counts as
  A task asks every object in one decision style, preset by its study template and pinned by the task: 5-point certainty (the default, keys 1 to 5), Agree with the AI (K, X, U), Yes or no (Y, N, U) or Pick the class blind (one key per project class and U). Every style has Not sure, which gains the optional reason "Need a second look" next to the Not sure reasons of GUIDE-011 (optional and several reasons, reasons on Unsure). A decision stores the raw answer as pressed, the style and the agree, disagree or not sure value it counts as. For 5-point certainty the template's Counts as mapping decides that value, 4 and 5 agree, 3 not sure and 1 and 2 disagree by default, and a mapping must keep at least one agree and one disagree answer. Yes or no and Pick the class blind compare the answer with the AI's claim, and Agree with the AI counts each answer as itself. The task owner may change the mapping until sign-off. A change after answers exist is written with who and when to the audit log and the task's log, every stored value is recomputed from the raw answers, and the report's Methods block says so. The style cannot change once a decision exists. The evaluation reads the mapped values and returns the three-way counts with the spread of raw answers ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating).
  Done when API tests cover each style's answers with their mapped values, a refused answer outside the style, the default and an edited mapping, a refused mapping with no agree or no disagree answer, a mapping change that recomputes every value and writes both log entries, and a refused style change after the first decision, and EVAL tests return the three-way counts and the raw spread for a seeded 5-point certainty task.
  Depends on GUIDE-001, EVAL-006, EVAL-007. Refs mock: task/decision, mock: guided/certainty, mock: guided/yesno, mock: guided/blind, mock: gallery/blind, mock: admin (the template editor), kit: decision styles, doc 44.
  Size: L.

- [x] GUIDE-018 · Change Counts as on an existing task
  GUIDE-015 left no screen that changes Counts as once a task exists, although the client's `useChangeReviewTask` does it. Put it in a task settings drawer on the project's Tasks list, with a confirm that says how many answers it recounts, which was the recommended option when GUIDE-015 handed back on 2026-11-02.
  Done when a Playwright test changes Counts as on a seeded task, sees the recount count in the confirm, and the report's Methods block shows the change.
  Depends on GUIDE-015.
  Size: M.

- [x] GUIDE-017 · Pick the class blind on cells
  GUIDE-015 (decision styles with the raw answer and Counts as) counts a blind class answer against the AI's class for regions, whose class sits in a database row. A cell's class lives in its result chunk in object storage, so a blind answer on a cell is refused with `blind-cells-unsupported` for now. Look up the cell's class from its chunk, or store it with the review order when the task is scoped, and count the answer the same way.
  Done when API tests count a blind answer on a cell from a chunked result set as agree for the AI's class and disagree for another, and the refusal is gone.
  Depends on GUIDE-015. Refs mock: guided/blind, mock: gallery/blind.
  Size: M.


---

- [x] GUIDE-019 · Guided check in Annotate
  Steps through the AI objects in an annotate task's check scope in the task's order, least sure first by default, inside the Annotate workspace. Confirm, fix and delete sit on keys, and the drawing and one-click tools stay at hand for what the AI missed. Objects that a running model adds join the queue.
  Done when E2E checks a slide by keyboard only in least sure first order, fixes one object and draws a missed one, and component tests cover the queue growing during a run.
  Depends on ANN-032, ANN-031, GUIDE-002. Refs [ADR 0238](adr/0238-check-options-and-presets-on-annotate-tasks.md).
  Size: M.

- [x] GUIDE-020 · Guided check follows the task's check scope and order
  GUIDE-019 walks every unchecked AI object least sure first. Read the stored review order (`getReviewOrder`, as `slide-progress.ts` does) so the queue keeps to the task's check scope (below a score, a sample, regions) and its by-position order, with the client sort as fallback.
  Done when unit tests cover each scope and order and the guided check browser spec walks a scoped task in its stored order.
  Depends on GUIDE-019.
  Size: S.

- [x] GUIDE-021 · Guided check key safety
  Review of GUIDE-019 found three gaps. A fast D then Shift X can delete the object just confirmed because there is no optimistic check state, Shift G turns guided mode on even when the panel cannot show it (locked, AI hidden or no AI), and clicking a list row moves the selection off the guided object so D and Shift X act on another object than the one shown. Ignore guided keys while a save runs or advance the queue at once, gate Shift G, and keep the selection on the guided object.
  Done when unit or interaction tests cover each of the three cases.
  Depends on GUIDE-019.
  Size: S.

- [x] GUIDE-022 · Mentions in decision notes notify
  GUIDE-010 (notes on decisions) highlights a mention in a note but notifies nobody. Add a decision target kind to notifications, check the mentioned person may see the slide as ADR 0165 (mentions in thread messages) does, respect blinding and mutes, and show other reviewers' notes in the Comments tab once they may see them.
  Done when API tests notify a mentioned colleague, refuse one who cannot see the slide and hold a blinded reviewer's note until submit, and a browser test opens the note from the bell.
  Depends on GUIDE-010.
  Size: M.

- [x] GUIDE-023 · Mentions saved as user tokens
  GUIDE-022 (mentions in decision notes notify) found the web app writes a mention as a plain name such as "@Daniel Hruška" in decision notes and thread messages, while the API notifies only `@[user-id]` tokens, so against the real API nobody is told. Convert a picked mention to its token on save and back to the name on display, in notes and in thread messages, keeping old plain-name text readable.
  Done when unit tests convert both ways, an API test notifies a person mentioned from the web client's saved text, and the decision notes and comments browser specs pass against the token form.
  Depends on GUIDE-022.
  Size: S.

## 45 ADJ · Disagreements, adjudication and sign-off

- [x] ADJ-000 · Research check
  Done when an ADR records the disagreement rule (reviewers differ, or all differ from the AI above a threshold) and what sign-off locks, including when sign-off is allowed ([ADR 0069](adr/0069-slide-pipeline.md) left that open for the owner).
  Decided by the owner in [ADR 0080](adr/0080-disagreement-rule-and-sign-off.md): reviewers differ or more than half disagree with the AI, and sign-off needs every slide submitted and no undecided object.

- [x] ADJ-001 · Disagreement detection
  When every reviewer has submitted, objects where reviewers differ, or where more than half of them disagree with the AI, go into a queue per task ([ADR 0080](adr/0080-disagreement-rule-and-sign-off.md)).
  Done when unit tests cover both kinds on a seeded task.
  Depends on GUIDE-001, TASK-002.
  Since 2026-11-01 a Not sure with the reason "Need a second look" also queues an object. ADJ-007 (queue decisions in the task's style and leaving open) adds that rule ([ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, proposed).

- [x] ADJ-002 · Disagreement queue
  The researcher's queue for one task, headed with the round, the result set and how many objects need a decision out of the task's total. The list is filtered by All, Reviewers differ and Both vs AI, and each row has the object, the AI's claim and score, why it is queued (reviewers differ, both vs AI or second look asked) and its state (with the adjudicator, left open, declined or edited after decisions). Under the slide sit the AI's claim and each reviewer's decision by name, because the researcher is not blinded, with the preset under a decision when it was not the task default ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks). The decide panel offers the buttons of the task's decision style, then "Edit T2 myself in the viewer", "Send to an adjudicator" and "Leave open". A decision moves to the next open row. Rows can be selected with checkboxes, and with a selection the only action is Send to an adjudicator, which opens the small modal of ADJ-008. "Go to sign-off" is the primary only when every row is decided, left open or with the adjudicator. The queue says it opens only when every reviewer has submitted and offers a nudge, and declined and edited rows offer their way out ([ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, left open and anonymous adjudicators).
  Done when component tests cover each filter, a decision in each decision style, leaving open, a multi-selection sent to an adjudicator, the locked queue, a declined row and an edited row, and E2E resolves a queue with one decision, three objects sent to an adjudicator and two left open.
  Depends on ADJ-001, ADJ-006, ADJ-007, ADJ-008, GUIDE-015. Refs mock: disagree/queue, mock: disagree/selected, mock: disagree/sendadj, mock: disagree/sent, mock: disagree/lockedqueue, mock: disagree/declined, mock: disagree/edited, doc 40 D7, doc 44.
  Size: L.

- [x] ADJ-003 · Adjudicator view
  The adjudicator opens the sent objects from their own entry in My work, as in "Daniel Hruška asked you to decide 3 objects in RT-14". The view is guided review's layout with the review top bar in its adjudication form. Each object shows why it was queued, the AI's line as the task's confidence setting and locks allow, and Reviewer A and Reviewer B with their answers, reasons and notes, never a name or an avatar, then the buttons and keys of the task's decision style and a note. The adjudicator cannot edit outlines or classes. A decision moves to the next sent object, and after the last the card says they are all decided and that the researcher is told ([ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, left open and anonymous adjudicators).
  Done when component tests cover an object with each reason for queueing and the all decided state, an API test shows that no reviewer name, avatar or note author reaches the adjudicator, and E2E adjudicates the sent objects and the researcher sees the decisions in the queue.
  Depends on ADJ-002, ADJ-008, GUIDE-002, GUIDE-015. Refs mock: disagree/adjudicate, mock: disagree/adjdone, mock: worklist/anna, doc 44.
  Size: M.

- [x] ADJ-004 · Sign-off as a soft lock
  Before signing, a one-column modal lists what is complete, each open item with a Go to link. Signing is allowed only when every assigned reviewer has submitted every slide and every queued object is decided or left open on purpose ([ADR 0080](adr/0080-disagreement-rule-and-sign-off.md), amended by [ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, proposed). Objects left open show as an allowed warning and are named in the report. Signing confirms with single sign-on, with the password as a fallback when single sign-on does not answer, makes Evaluation v1 with a checksum and notifies reviewers. The exports leave the sign step and come after it, and starting v2 needs a reason. The owner can still change things, every change is logged, and reopening is possible.
  Signing also stores the report's block list (EVAL-008).
  Done when API tests cover signing, a change after sign-off with its log entry and reopening, and E2E signs off a task.
  Depends on ADJ-002, ADJ-007, IAM-002. Refs mock: signoff/blocked, mock: signoff/ready, mock: signoff/ssofail, mock: signoff/signed, mock: signoff/amend, doc 40 R2, doc 44.
  Size: L.

- [x] ADJ-005 · Changes after sign-off
  The log of changes after sign-off with who, when and what, flagged in the evaluation report.
  Done when API tests list the changes and the report shows the flag.
  Depends on ADJ-004, EVAL-002.
  Size: M.

- [x] ADJ-006 · Decisions on queued objects
  The researcher or an adjudicator decides a queued object: keep the AI's call or go with the reviewers, with an optional note. It sits next to the reviewers' decisions, can be changed until sign-off, removes the object from the open count and is audited.
  Done when API tests cover each decision, a change, a refused change after sign-off, the open count and the audit entry.
  Depends on ADJ-001. Split from ADJ-002 by [ADR 0084](adr/0084-evaluation-metrics.md).
  Since 2026-11-01 the researcher decides in the task's decision style and may leave an object open on purpose. ADJ-007 (queue decisions in the task's style and leaving open) changes this API ([ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, proposed).

- [x] ADJ-007 · Queue decisions in the task's style and leaving open
  A decision on a queued object takes the raw answer in the task's decision style and stores the value it counts as, like a reviewer's decision (GUIDE-015). Stored "keep the AI's call" and "go with the reviewers" read as agree and disagree. The researcher may leave a queued object open on purpose with an optional note, which takes it out of the open count, and sign-off then lists it as an allowed warning. The queue also takes an object that any reviewer answered Not sure with the reason "Need a second look", tagged "second look asked". An object redrawn after its reviewers decided is tagged "edited after decisions", and the researcher either reopens both decisions with a note or keeps them ([ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, proposed).
  Done when API tests cover a decision in each decision style with its mapped value, the old two choices read back, leaving open and undoing it, sign-off allowed with objects left open and refused with an undecided one, the second look rule in the queue, and both ways out of an edited object, with isolation and audit.
  Depends on ADJ-006, GUIDE-015, GUIDE-011. Refs mock: disagree/queue, mock: disagree/edited, doc 44.
  Size: M.

- [x] ADJ-008 · Send to an adjudicator
  The researcher sends one or more queued objects to one adjudicator, a member who is not a reviewer of the task, with an optional note of up to 300 characters, in the small Send to an adjudicator modal. A reviewer of the task is shown dim and cannot be picked, and someone away shows as a warning. The adjudicator gets one notification for all the objects, reads them with the reviewers as Reviewer A and Reviewer B fixed per task, without names, avatars or note authors, decides them as ADJ-007 does, and may decline with a note, after which the rows say so and can be sent to someone else. Objects with the adjudicator and not yet decided still block sign-off ([ADR 0133](adr/0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md), queue decisions in the task's style, proposed).
  Done when API tests cover sending several objects, a refused reviewer of the task, declining with a note, sending again, a decision by the adjudicator next to both reviewers', the A and B labels staying the same across objects, and no reviewer name, avatar or note author in any adjudicator response, with isolation and audit.
  Depends on ADJ-007, NOTIF-001. Refs mock: disagree/sendadj, mock: disagree/sent, mock: disagree/declined, mock: disagree/adjudicate, doc 44.
  Size: M.


---

## 46 EVAL · Evaluation report, study templates and exports

The research output of a review task ([ADR 0053](adr/0053-ai-results-review-direction.md)).

- [x] EVAL-000 · Research check
  Done when an ADR defines the metrics (sensitivity, precision and Dice for regions against the consensus, Cohen's kappa between reviewers, cell agreement) and confirms the PDF choice (STACK-035).
  Decided in [ADR 0084](adr/0084-evaluation-metrics.md), with the PDF in [ADR 0083](adr/0083-typst-for-report-pdfs.md).

- [x] EVAL-001 · Metrics engine
  Computes the metrics from the reviewers' decisions, the decisions on queued objects and the reviewed layers per task, as [ADR 0084](adr/0084-evaluation-metrics.md) defines them.
  Done when unit tests reproduce hand-computed values on a fixture task.
  Depends on EVAL-000, ADJ-006.
  The engine reads each decision's agree, disagree or not sure value. Since [ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md) (decision styles, raw answers and submit gating) that value is mapped from the raw answer in the task's decision style, and GUIDE-015 (decision styles with the raw answer and Counts as) adds the spread of raw answers next to the three-way counts.

- [x] EVAL-002 · Evaluation report page
  The report shows as its pages, the same pages as the PDF (EVAL-008), under a header with the Research output tag, the version, the page count and a flag for changes after sign-off. A side panel picks the study template, opens the PDF preview (EVAL-010), starts Arrange (EVAL-009) and offers the downloads the template allows. The blocks of the sentinel node template are the headline numbers, the confusion matrix with axis titles, the disagreement reasons sorted by size, the opinion answers, and the objects that went worst with a column header per reviewer.
  Done when component tests render a seeded report and axe passes.
  Depends on EVAL-001, EVAL-006. Refs mock: evaluation, doc 40 D8 and E1.
  Size: M.

- [x] EVAL-003 · Exports
  PDF in the task's block order, decisions per object as CSV with full IDs, the objects as CSV, and annotations as JSON and GeoJSON (RSET-008), each with the checksum of the evaluation version.
  Done when tests check every export's columns and counts and the PDF text.
  Depends on EVAL-002, RSET-008.
  Size: L.

- [x] EVAL-004 · Compare two evaluations
  Two result sets of the same slides side by side, for example CAMELYON against PathoSAM.
  Done when component tests render a comparison of two seeded tasks.
  Depends on EVAL-002.
  Size: M.

- [x] EVAL-005 · Read-only link for co-authors
  A link to the report without slides, revocable and logged.
  Done when API tests cover the link, revocation and the log.
  Depends on EVAL-002.
  Size: M.

- [x] EVAL-012 · Share a report link from the report page
  EVAL-005 (read-only link for co-authors) built the API: owners create, list and revoke links under /api/review-tasks/{id}/evaluation/links and anyone with the link opens GET /api/shared-reports/{token}. Add the owner's Share button with the link list and revoke on the report page, the public /shared-reports/{token} page that shows only the numbers, and a rate limit on the public route (ADR 0236 TODO).
  Done when E2E creates a link, opens it signed out, sees Reviewer A and B with no names, revokes it and sees it refused, and an API test shows the rate limit.
  Depends on EVAL-005.
  Size: M.

- [x] EVAL-006 · Task evaluation API
  An endpoint that gathers a task's reviewer decisions, decisions on queued objects, reviewed layers, added objects, region areas (with PostGIS) and opinion answers into the EVAL-001 engine and returns every metric with its counts.
  Done when API tests return the expected metrics for a seeded task, refuse reviewers and pass isolation.
  Depends on EVAL-001. Split out so EVAL-002 (evaluation report page) has no backend work.

- [x] EVAL-007 · Study template model and API
  A study template has a name, a kind of study, an ordered list of blocks from the catalogue with their settings, and task presets (objects to check, opinion form, blinding, first read, start mode, split). Templates are versioned per workspace, the five built-in ones (detection, segmentation, cell typing, reader study, sentinel node AI evaluation) are seeded, and a task pins a version. Researchers read and use templates, and only researchers with admin rights create, edit and retire them ([ADR 0097](adr/0097-report-templates-built-from-blocks.md)).
  Done when API tests cover create, edit as a new version, retire, the seeded five, a task pinning a version, a refused unknown block kind or setting, isolation and the audit entry.
  Depends on TASK-001, GUIDE-006, IAM-024. Refs [ADR 0120](adr/0120-study-templates-are-workspace-rows-and-tasks-only-pin-them.md) (study templates as workspace rows that a task only pins).
  Since 2026-11-01 the task presets also hold the decision style with its Counts as mapping, which GUIDE-015 (decision styles with the raw answer and Counts as) adds ([ADR 0131](adr/0131-decision-styles-raw-answers-and-submit-gating.md), decision styles, raw answers and submit gating), and the display defaults with their locks, which TASK-011 (display defaults, locks and presets) adds ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).

- [x] EVAL-011 · Reader study and outline quality forms
  Draft the questions of the "Reader study form" and the "Outline quality form" that the mock names but never defines, from the POC and the mock, for the owner to review, and seed them into the reader study and segmentation built-in templates once the owner agrees. The owner chose this on 2026-11-02, decision 4c.
  Done when the drafts sit in `docs/decisions.md` for the owner and, after the owner's answer, the built-ins carry the forms with API tests.
  Depends on EVAL-007, GUIDE-006.

- [x] EVAL-008 · Report from template blocks
  The report page (EVAL-002) and the Typst PDF (EVAL-003) render the task's block list and format from the evaluation JSON, one component and one Typst function per block kind. The page splits the blocks into pages the way the PDF does, honouring half widths, page breaks, the paper, orientation, text size, header, footer, page numbers, watermark, signature, language of labels, decimals and appendices. A block with nothing to show says why. Sign-off (ADJ-004) stores the block list with the evaluation version, so a signed report renders as it was signed.
  Done when component tests and PDF text tests render every block kind on a seeded task, a test shows the PDF and the page list the same blocks in the same order, and a signed report keeps its layout after the template changes.
  Depends on EVAL-007, EVAL-006, STACK-035.
  Size: L.

- [x] EVAL-009 · Arrange one report
  On the report page, Arrange turns the pages into the editor of ADMIN-008 with the Block and Page and format tabs: blocks are dragged onto the pages or clicked in, selected on the page with a toolbar to move, duplicate and remove, and set in the side panel. Changes belong to this task, never to the template, and Save as template sends the arrangement to the library for someone with admin rights to accept. After sign-off a layout change is logged like any change.
  Done when component tests cover adding, moving, removing and setting a block, and E2E arranges a report, exports the PDF in the new order and saves it as a template.
  Depends on EVAL-008, EVAL-002, ADJ-005. Refs mock: evaluation/arrange, doc 43.
  Size: L.

- [x] EVAL-018 · Compare with picker in Arrange
  EVAL-009 (arrange one report) rebuilt Arrange on the shared report editor without the Compare with task picker for comparison blocks, and removed its old browser test. Add the picker to the editor's comparison block settings, and let a researcher without the template permission offer Save as template to an admin instead of seeing only a notice.
  Done when a browser test sets a comparison block's task and finds it in the PDF, and a test shows the offer reaching an admin.
  Depends on EVAL-009.
  Size: S.

- [x] EVAL-010 · PDF preview
  Preview the PDF opens the file the export would download, rendered by the Typst worker as SVG pages, in a viewer with the file name, paper and page count, page thumbnails that jump to a page, the current page, zoom, Print, Download and Close. It opens from the report page, from the template list and editor with the sample project's numbers, and from the template step of a new review task ([ADR 0097](adr/0097-report-templates-built-from-blocks.md)).
  Done when component tests cover thumbnails, the page indicator while scrolling, zoom and closing, an API test returns the same pages as the PDF export for a seeded task, and E2E opens the preview from the report and from a template.
  Depends on EVAL-008, STACK-035. Refs mock: evaluation/pdf, mock: admin/templates, doc 43.
  Size: L.

- [x] EVAL-017 · Page and cache long PDF previews
  Review of EVAL-010 (PDF preview) found a long task report returns every SVG page in one response and compiles the same Typst source again for Download and Print. Return the first pages and fetch the rest as the viewer scrolls, and cache the compiled report by the task version checksum.
  Done when an API test pages a long seeded report, a second preview and a download reuse the cache, and the preview browser spec still passes.
  Depends on EVAL-010.
  Size: S.


---

- [x] EVAL-013 · How the experts changed the AI
  For an annotate task with result sets, per slide and class: AI objects confirmed, edited, deleted and left unchecked, objects added, and by whom, with totals, in the evaluation API and as report blocks.
  Done when unit tests reproduce hand-counted values on a fixture task with two experts and three classes, including a slide with no result set.
  Depends on ANN-030, ANN-032, EVAL-006. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.

- [x] EVAL-014 · Training dataset export
  Exports the signed-off slides of an annotate task as GeoJSON per slide, each object with its class name, key and colour, origin, pseudonymous author letter and full ID, in the form QuPath reads, plus a manifest with the slides, microns per pixel, level-0 sizes, the class snapshot, the annotators, the sign-off and a checksum per file. Origins are `human`, `ai-confirmed` and `ai-edited`. Unchecked AI objects are left out unless the task includes them as `ai-unchecked` ({A}), and the manifest records the check options and how many were left out.
  Done when round-trip tests re-import every GeoJSON file with no loss, a schema test validates the manifest, and a test opens an exported file in QuPath's GeoJSON reader or a fixture of its format.
  Depends on TASK-014, ANN-024, ANN-032. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: M.

- [x] EVAL-015 · Patch and mask export
  As a job, tiles of the signed-off slides at a chosen level with a label mask per tile and an index CSV of tile, slide, position and classes.
  Done when a test exports a small slide and every mask matches the GeoJSON it came from.
  Depends on EVAL-014, AIP-008. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md).
  Size: L.

- [x] EVAL-016 · Annotate task reports in the evaluation export
  EVAL-013 added the ai-changes report block, but the evaluation PDF export accepts only review tasks, so no annotate task report shows it. Let the export take an annotate task with the blocks that apply to it, ai-changes among them, and leave out the blocks that need review decisions.
  Done when an API test exports an annotate task report with the ai-changes block and its hand-counted values, and a review task export is unchanged.
  Depends on EVAL-013.
  Size: S.

- [x] EVAL-017 · A large COCO patch export is never empty
  TEST-060 (the main paths the performance measurement still lacks) found that a COCO patch export of a signed-off slide with 10,000 annotations finishes as done with a zip of about 1 KB, no image and no COCO annotation, and a manifest that lists the slide as skipped for `unreadable`. The patch cut runs in the ingest's isolated parse process and sends its facts, the COCO annotations among them, back to the worker in one message of about 3 MB, over the 1 MiB the worker allows, and the failure is reported as an unreadable slide. Send the cut's results so that their size does not matter, for example written to a file or streamed in parts, and make an export that loses a slide for any reason other than a truly unreadable file fail visibly instead of finishing as done.
  Done when a test exports a slide with 10,000 annotations as COCO patches and finds every annotation in the zip, an export whose cut fails is marked failed with its reason, and `bash scripts/main-path-exports.sh` records the COCO budget at 10,000 annotations within its 30,000 ms in the TEST-060 result file.
  Depends on EVAL-015, TEST-060. Size: S.

## 47 JOBS · Model runs, the jobs tray and lab models

- [x] JOBS-000 · Research check
  Done when an ADR records the model run contract with Parfocal and lab endpoints, building on AIP-008.
  Depends on AIP-000.
  Size: S.

- [x] JOBS-001 · Model run API
  Run a Parfocal or lab model on chosen slides. The latest version is used and recorded. Each slide gets a new result set. The estimate uses measured throughput (AIP-011) and the queue ahead.
  Done when API tests cover a run, its result sets and the estimate.
  Depends on AIP-008, RSET-001.

- [x] JOBS-002 · Run a model window
  A small window in three parts: the slides as a token field with the slides without results picked, one model dropdown grouped into Parfocal's models and the lab's models with what each makes and its time per slide, and what happens (the result set name, the time with the expected finish and a notification). No version picker. It opens from the project, a slide's menu and the end of an upload.
  Done when component tests cover each part and the estimate, and E2E runs a model from the upload's end.
  Depends on JOBS-001, DS-020. Refs mock: runmodel, doc 39.
  Size: M.

- [x] JOBS-003 · Jobs tray
  A ring in the top bar with the number running opens a list of running and finished uploads and runs. Each row opens its steps.
  Done when component tests cover the states and E2E opens an upload and a run from the tray.
  Depends on JOBS-001, DS-019. Refs mock: upload/tray, doc 41.
  Size: M.

- [x] JOBS-004 · Job window with steps per slide
  One bar for the run, then each slide with its steps (queued, tiles read, tissue found, model running, objects placed, IDs given, result set added). A slide opens once its objects are placed. A paused run says why and offers Resume or Move it to the Parfocal GPU. Cancel keeps what is finished and offers an Undo. Close keeps the run going.
  Done when component tests cover running, paused and finished runs, and E2E cancels and undoes a run.
  Depends on JOBS-003, AIP-011, DS-021. Refs mock: job, doc 41.
  Size: M.

- [x] JOBS-005 · Connect a lab model
  A researcher with admin rights points Parfocal at the lab's HTTP endpoint (MONAI Label, Triton or any service following the Parfocal contract) with its authentication, tile size and magnification, tests it with a sample tile, maps its classes and chooses who can run it. The endpoint follows the address rules of INGEST-025 when saved and on every call, follows no redirects, keeps its credentials sealed with the tenant data key, and lists the projects that may use it ([threat model](security/threat-model.md) J1 to J3).
  Done when API tests cover a passing and a failing test call and the class map, and E2E connects a stub endpoint.
  Depends on JOBS-001, PROJ-004. Refs mock: admin/addmodel, doc 39.
  Size: M.

- [x] JOBS-006 · Show or hide Parfocal models
  Parfocal's models are always listed unless a researcher with admin rights hides one. A hidden model leaves every model list and its result sets stay. Hiding shows an Undo.
  Done when API tests cover hiding and E2E hides a model and finds it gone from Run a model.
  Depends on JOBS-001, DS-021. Refs mock: admin/models, doc 40 R1.
  Size: M.

---

- [x] JOBS-007 · Run a model on a selection in Annotate
  In the Annotate workspace the selection or the current view can be sent to a model run (JOBS-001 already takes both scopes). The result streams onto the slide, and in an annotate task its objects are AI objects the experts can fix in the shared layer, and they join the task's check scope (TASK-015).
  Done when component tests cover the selection and view scopes from the Annotate workspace, and E2E runs a model on a drawn selection and fixes one of its objects.
  Depends on JOBS-001, ANN-031, AINUC-013. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md), doc 19.
  Size: M.

- [x] JOBS-008 · Confirm tile sharing before a lab model joins a clinical project
  Decision 138 (tile sharing when a lab model runs on a clinical project) chose option A. Adding a lab model to a clinical project's allowed list asks the project owner to confirm, once per model and project, that tiles of its slides will be sent to the lab model's named server. The confirmation is stored and audited, a lab model without one cannot run on that project, and removing the model clears it. [ADR 0363](adr/0363-the-model-run-contract-with-parfocal-and-lab-endpoints.md) (the model run contract with Parfocal and lab endpoints) records the contract.
  Done when API tests show the refusal without a confirmation, the audit event on confirming and the reset on removal, and a browser test covers the confirmation dialog.
  Depends on JOBS-000. Size: S.

- [x] JOBS-009 · Run a connected lab model
  [ADR 0363](adr/0363-the-model-run-contract-with-parfocal-and-lab-endpoints.md) (the model run contract with Parfocal and lab endpoints) found that a lab model connected by JOBS-005 cannot run: run start knows only Parfocal models and accepts an unknown name when a version is given, and the ML worker has no detector that calls an endpoint. Make run start resolve a lab model by its connection, refuse it with `lab-model-not-allowed` when the project does not allow it or JOBS-008 (confirm tile sharing) has no confirmation, and with `lab-model-changed` when the endpoint changed since the run was planned. Add a worker detector that sends one tile per call through `call_endpoint` and stores what the endpoint returns as a result set.
  Done when API tests cover both refusals and an unknown name, and a worker test runs a lab model against a fake endpoint into a stored result set.
  Depends on JOBS-008. Size: M.

- [x] JOBS-010 · The GPU pool runs a lab model stage
  JOBS-009 (run a connected lab model) built the run start checks and `LabDetector` in `workers/ml/src/parfocal_ml/lab_detector.py`, but no deployed worker picks a lab model stage: nothing reads the lab model row, opens its sealed token or calls the detector when the stage starts. Wire the stage into the worker that runs model stages, reading the row and opening the token with the workspace key the way INGEST-026 (saved import sources) opens a source credential, and store region objects as well as cells.
  Done when a worker test runs a queued lab model stage end to end against a fake endpoint with a sealed token and stores cells and regions, and the token never appears in logs or stored rows.
  Depends on JOBS-009. Size: M.

## 48 REMOTE · Remote sources, webhooks and events

- [x] REMOTE-000 · Research check
  Done when an ADR records read in place with a tile cache, the webhook signature and the event delivery guarantees.
  Depends on INGEST-026.
  Size: M.

- [x] REMOTE-001 · Read in place from a connected source
  A connected source is browsed like a folder. Read in place streams tiles on demand and copies nothing, with a 7-day tile cache, a remote tag on the slide and an offline state that opens from the cache. Copy into Parfocal copies once. Result files next to a slide are always imported. Slides get their storage (uploaded or the connected source), and My work's All slides gains the storage filter ([ADR 0082](adr/0082-my-work-query-api.md)). Source credentials are sealed with the tenant data key and source addresses follow the rules of INGEST-025 ([threat model](security/threat-model.md) T5).
  Done when E2E opens a remote slide, a test serves tiles from the cache with the source down, and a copy keeps IDs and reviews.
  Depends on REMOTE-000, TILES-001. Refs mock: upload/remote, mock: states/remoteoff.
  Size: L.

- [x] REMOTE-002 · Webhook in per project
  A signed URL per project takes a slide link, result links, a case ID and optionally a task, answers what was done, and logs every call.
  Done when API tests cover a valid call, a bad signature and the log.
  Depends on REMOTE-000, INGEST-025, RSET-005. Refs mock: upload/webhook.
  Size: M.

- [x] REMOTE-003 · Events out
  Parfocal calls a pipeline back when a review is submitted, a task has disagreements, a task is signed off or a result set is added, signed, retried and logged. A failed delivery is an `integration-down` target that the notification resolver opens ([ADR 0091](adr/0091-notification-catalogue-and-targets.md)).
  Done when tests deliver each event, retry after a failure and prove the signature.
  Depends on REMOTE-000. Refs mock: upload/events.
  Size: M.

- [x] REMOTE-005 · The event delivery sweep runs in production
  REMOTE-003 (events out) writes project events to an outbox, but nothing in production runs `python -m parfocal_api.event_delivery`, so events stay pending. Run the sweep on a Modal schedule that scales to zero between runs, and record events that happen while a target is paused so they can be replayed.
  Done when a deployed schedule delivers a test event to a fake receiver set up for the check, a paused target's events are kept and replayable, and the schedule's cost is in `knowledge/platform.md`.
  Depends on REMOTE-003. Size: S.

- [x] REMOTE-006 · A connected source that stays down notifies the admins
  [ADR 0379](adr/0379-remote-sources-read-in-place-signed-webhooks-and-at-least-once-events.md) (remote sources read in place) says a source that stays down for 15 minutes writes one `integration-down` notification. Slides already count failures and keep `remote_failing_since`, but nothing notifies. The catalogue entry for `integration-down` targets a delivery, so this needs a source target kind, a resolver that opens the source for people who hold the integrations permission, one notification per source outage rather than per slide, a check that runs on the hourly event schedule or when a token is minted, and the web inbox line for it.
  Done when an API test keeps a source failing past 15 minutes and finds one notification for the admins, a second check writes none, and a recovered source can notify again.
  Depends on REMOTE-001. Size: S.

- [x] REMOTE-004 · Watched folder or bucket
  New files in a watched folder or bucket arrive in a project, checked like an upload.
  Done when a test drops files in a bucket fixture and they arrive.
  Depends on REMOTE-001. Refs mock: upload/watch.
  Size: M.

- [x] REMOTE-007 · Finish the watched folder and the source-down notice
  REMOTE-004 (watched folder or bucket) and REMOTE-006 (a source that stays down notifies the admins) left gaps. The imports overlay has no on and off switch or source picker wired to `watchSource` and `stopWatchingSource`, and it lists "1 hour" twice. A result file that arrives in a later scan than its slide is never imported. The hourly down check does not probe the source first, so a short outage with nobody reopening the slide can send a notice after the source has recovered.
  Done when a browser test turns a watch on and off from the overlay with one interval shown, an API test imports a result file that arrives a scan after its slide, and an API test finds no notice when a one-byte probe answers before sending.
  Depends on REMOTE-004, REMOTE-006. Size: S.

---

## 49 ONB · Sign-up, setup and the sample project

- [x] ONB-000 · Research check
  Done when an ADR records the sign-up and setup flow on top of IAM-002 and IAM-007.
  Size: S.

- [x] ONB-001 · Sign-in screens
  Parfocal with the workspace logo, single sign-on first when the email domain matches, email and password, a sign-in link with a code, and forgot password with a reset checked for length, reuse and leaks. A deep link lands on its target after sign-in.
  Done when E2E covers each path and the deep link.
  Depends on IAM-002. Refs mock: signin.
  Size: M.

- [x] ONB-002 · Sign-up and email confirmation
  Name, work email, password or single sign-on, and what the person mostly does, then a one-time code.
  Done when E2E signs up, confirms and reaches setup.
  Depends on ONB-001. Refs mock: signup.
  Size: M.

- [x] ONB-003 · Invite landing
  Who invited, the project and task, the work, the due date, blinding and the privacy mode, then join in one step and open the first slide.
  Done when E2E accepts an invite and lands on the first slide.
  Depends on TASK-006. Refs mock: invite.
  Size: M.

- [x] ONB-004 · First-run setup
  Five skippable steps whose choices carry through: role and specialties (the role sets the recommended first project and the checklist), the workspace (join, ask or create with a name, logo and default privacy), the first project (sample, create or wait), the input device and the theme (applied at once), and a checklist that ends in the chosen place.
  The person who creates a workspace becomes a researcher with admin rights, whatever they picked as their role, and setup says so ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md), researcher and reviewer with admin rights).
  Done when component tests cover each choice and its effect, E2E finishes setup into each of the three first-project choices, and an API test shows the creator of a workspace holds admin rights.
  Depends on ONB-002, ONB-005, IAM-024. Refs mock: setup, doc 41.
  Size: L.

- [x] ONB-010 · Join or ask for a workspace and keep the setup profile
  ONB-004 sends join and ask through a draft `answerWorkspace` that only the fake API answers, and does not save specialties or the workspace logo. Add the real join and access request endpoints with the workspace admins notified, save specialties on the person and the logo on the workspace with an additive migration, and delete the draft.
  Done when API tests cover join, ask, an admin approving the ask and the saved specialties and logo, and the setup browser spec runs on the real client with no draft left.
  Depends on ONB-004.
  Size: M.

- [x] ONB-011 · Answer workspace asks and set the join domain in Admin
  ONB-010 lets a person ask to join a workspace and notifies its admins, but admins can only approve through the API, cannot decline, and cannot set the workspace's email domain, its join policy or an image logo. Add a Join requests list in Admin People with Approve and Decline, open it from the admin's notification, and add the email domain, join policy and logo upload to the workspace settings, with the domain refused when it is a public mail domain.
  Done when API tests cover decline and the domain and policy change with a public domain refused, and a browser test opens an ask from the notification and approves another.
  Depends on ONB-010.
  Size: M.

- [x] ONB-005 · Sample project
  A new workspace gets a sample project with 4 CAMELYON16 slides, two result sets and a review task for the person, deletable and left out of every evaluation.
  Done when API tests seed and delete it, and an evaluation test proves it is excluded.
  Depends on PROJ-001, RSET-001, TASK-001.

- [x] ONB-006 · Getting-started checklist
  On Home until each item has been tried once, and hideable.
  Done when component tests tick items from real events.
  Depends on ONB-004, HOME-002. Refs mock: home/new.
  Size: S.

- [x] ONB-007 · Sample slide files
  The four CAMELYON16 slides of the sample project open in the viewer: their originals sit once in storage, each sample slide row points at them with size and checksum, and the edge serves them under the tile token ([ADR 0139](adr/0139-sample-project-flag-and-soft-delete.md), the sample project).
  Done when an API test shows a seeded sample slide gets a tile token and an E2E test opens one.
  Depends on ONB-005, TILES-001.
  Size: M.

- [ ] ONB-012 · The sample is a short review with cells, a slide to run a model on, and its real size in setup
  The owner likes trying a review on the sample project from workspace setup, but asked on 2026-11-25 whether it is really 12 steps. It is. apps/api/src/parfocal_api/sample_project.py seeds every slide in sample_results.json, which is 12 slides (one CAMELYON16 slide and 11 format samples such as CMU-1.ndpi and OS-1.bif) with one result set each and 56 regions, and the review task covers all of them. The setup screen (apps/web/src/screens/onboarding/setup-screen.tsx) promises "4 CAMELYON16 slides with two AI result sets" and its Done step says "Sample project ready: 4 slides, 2 result sets", and ONB-005 (sample project) describes the same 4 slides, so all three are out of date. Make the sample review a short tour of at most 4 slides that show the review best, keep the other format samples in the project outside it, and let setup and Done state the counts the seed returns instead of fixed text. The sample today holds only tumor regions, so the owner asked on 2026-11-25 for one slide with a cell review too: seed a small set of typed cells (a few dozen nuclei with classes such as Tumor, Lymphocyte and Stroma) on one sample slide and give it a cell review task, or a cell part of the same task if a task can hold both, so a new user tries deciding on cells as well as on regions. The owner also asked on 2026-11-25 for one small slide with no results at all, so a new user can start a whole slide run and watch it find cells. The point is that it is cheap but shows the models really work, so pick a real tissue slide of only a few tiles with plenty of nuclei, such as CMU-1-Small-Region.svs, never a synthetic slide whose found cells look like nothing, so a run stays quick and costs little and its cells look right on the tissue, point the sample's first step or the setup Done step at Run a model on it, and leave it out of the review so the review counts stay true. A run starts only when the user asks for it, never at seed time, and PROTO-168 (a queued whole slide run starts within its promised time) covers the wait seen on such runs.
  Done when an API test seeds the sample project and finds a review of at most 4 slides with the rest of the slides in the project and one slide whose review is of typed cells and one small slide with no result set, a browser spec on the fake API shows setup and Done counts that match the seed, and on the deployed app a new workspace's sample review ends within those slides and lets the agent account decide on a cell, and a whole slide run on the empty small slide finds cells, recorded with its time and cost.
  Depends on nothing.
  Size: M.

- [ ] ONB-013 · Setup's Done step says nothing about a workspace when that step was skipped
  The second walkthrough skipped the workspace step in setup and found that Done still lists a bare Joined line with no workspace name, although nothing was joined. Leave the line out when no workspace was joined or asked for.
  Done when a unit test of the Done list covers joined, asked and skipped, a browser spec skips the step and finds no Joined line, and the deployed setup does the same.
  Depends on ONB-012. Size: S.

- [x] ONB-014 · Setup shows a loader while it creates the sample slides
  The owner's look at the app on 2026-11-29 found that Open the sample project at the end of workspace setup (finish in apps/web/src/screens/onboarding/setup-screen.tsx) waits on creating the sample project's 12 slides with nothing on screen to say it is working. Show a loader on the button and over the Done step while the sample is created, say what is happening in a few words such as Preparing the sample slides, keep the button from being pressed twice, and leave the loader only when the project opens or the error shows.
  Done when a browser spec on the fake API delays the sample create, finds the loader and a disabled button while it waits and the sample project open after, and the deployed setup shows the loader on a new workspace.
  Depends on ONB-012. Size: S.

---

## 50 ADMIN · Admin page

Admin is its own page with its own sidebar and the app's top bar, never a page inside a page (doc 39). Researchers with admin rights open it, and nobody else sees it ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md), researcher and reviewer with admin rights).

- [x] ADMIN-000 · Research check
  Done when the admin sections and their permissions are listed in an ADR. Who opens the page is settled by [ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md).
  Size: S.

- [x] ADMIN-001 · Admin page shell
  A sidebar with Back to Parfocal, the workspace and the sections (overview, people and roles, projects, AI models, report templates, storage and sources, API and webhooks, audit log, security), and flat content.
  Done when component tests cover navigation and permission tests refuse reviewers and researchers without admin rights.
  Depends on SHELL-001, IAM-024. Refs mock: admin.
  Size: M.

- [x] ADMIN-002 · Overview
  Stat tiles and a short summary per section. Storage shows the same split bar as ADMIN-006 in a compact size.
  Done when component tests render seeded data.
  Depends on ADMIN-001.
  Size: S.

- [x] ADMIN-003 · People and roles
  People with a role dropdown (researcher or reviewer), an admin rights switch on researchers, projects, last active and status, with invite, resend and search (IAM-014). Above the list, a table states what each role and admin rights are responsible for, in the words of ADR 0096.
  Done when E2E changes a role, gives and removes admin rights and resends an invite, each audited, and a component test shows the switch disabled for the last holder and absent on reviewers.
  Depends on ADMIN-001, IAM-014.
  Size: M.

- [x] ADMIN-004 · Projects
  Every project with its privacy mode, owner, size and status, with archive.
  Done when component and API tests cover archiving.
  Depends on ADMIN-001, PROJ-001.
  Size: M.

- [x] ADMIN-005 · AI models
  Parfocal models with the Shown switch (JOBS-006), the lab's models (JOBS-005) and running jobs with Cancel and Undo.
  Done when E2E hides a model and cancels a run with undo.
  Depends on ADMIN-001, JOBS-005, JOBS-006.
  Size: M.

- [x] ADMIN-006 · Storage, sources, API and webhooks
  Connected sources and their state (REMOTE-001), API tokens (IAM-011) and webhooks (REMOTE-002, REMOTE-003). Space is one bar split by kind (copied slides, tile cache for remote slides, results and reviews, free) with a legend and sizes, slides read in place as a line under it, and a by-project list largest first. The colours differ in lightness and avoid the tumor red ([ADR 0095](adr/0095-ux-round-5-upload-by-slide-and-decision-notes.md)).
  Done when an API test checks the space per kind and per project adds up to the total, component tests render the bar with seeded usage including an empty workspace and a nearly full one, and E2E creates and revokes a token.
  Depends on ADMIN-001, REMOTE-002, IAM-011.
  Size: L.

- [x] ADMIN-007 · Audit log and security
  The audit log with filters and a signed export (SEC-024), and the security settings (single sign-on, session policy, MFA).
  Done when E2E filters and exports the log.
  Depends on ADMIN-001, SEC-024.
  Size: M.

- [x] ADMIN-008 · Report templates
  The workspace's study template library: the five built-in templates and the lab's own, each with its kind of study, its blocks as a strip, the tasks that use it and its version, with Preview, Duplicate or Edit, Use for new projects and Retire with an Undo. New template asks for a name, the kind of study, what to start from and the paper. The editor shows the report as its pages filled with the sample project's numbers. Blocks are dragged from the catalogue onto a page or clicked in after the selected block, a selected block has a toolbar to move, duplicate and remove it, and the side panel has three tabs. Block holds the title, showing the title, full or half width, a page break and the fields of that kind of block. Page and format holds the paper (A4 or US Letter), orientation, text size, workspace logo, title and subtitle with placeholders, running header, page numbers, draft watermark, signature block, language of labels, decimals, appendices and the downloads offered. Task presets hold the objects to check, opinion form, blinding, first read, start mode and split ([ADR 0097](adr/0097-report-templates-built-from-blocks.md)).
  Done when component tests cover adding a block by drag and by click, moving, duplicating, removing and setting each kind of block, and every format setting, with the mouse and the keyboard, E2E creates a template, previews its PDF, uses it in a review task and retires it, and an axe check passes on the editor.
  Depends on ADMIN-001, EVAL-007. Refs mock: admin/templates, mock: admin/tpledit, doc 43.
  Size: L.

- [x] ADMIN-009 · Named actors and real sign-in settings in Admin
  ADMIN-007 shows "A member" in the audit log's Who column against the real API, because audit events name actors by pseudonym, and the Security page's single sign-on and two factor switches save nothing. Let admins with the audit permission resolve a pseudonym to the member's name in the log view only, never in the export or logs, and wire single sign-on and two factors to the IdP settings that IAM-012 and the session policy already hold.
  Done when an API test resolves actor names for an admin and refuses others, the export still carries pseudonyms only, and a browser test changes the two factor setting and reads it back.
  Depends on ADMIN-007.
  Size: M.

- [x] ADMIN-010 · Wire the class lists, retention and session lock controls
  ADR 0266 (admin sections and their permissions) found three Admin controls that are still mock only: class lists, retention and session lock. Save each through the workspace settings API under its permission, or hide it until its feature exists.
  Done when API tests save and read back each setting with the permission refused to others, and a browser test changes one and reloads.
  Depends on ADMIN-000.
  Size: M.

- [x] ADMIN-011 · Last mock controls in Admin
  ADMIN-010 (wire the class lists, retention and session lock controls) left the log-slides, watermark and EU switches in Security and the privacy and who-can-create controls in Projects as mock only. Wire each to a real setting or hide it until its feature exists, delete the unused `lock_after_minutes` setting since the lock reads the session policy, and make the retention route check the permission ADR 0266 (admin sections and their permissions) gives Storage, or correct the ADR.
  Done when every control in Admin saves and reads back or is hidden, a test shows `lock_after_minutes` is gone, and the permission matrix covers the retention route under one permission.
  Depends on ADMIN-010.
  Size: M.

- [x] ADMIN-012 · Workspace storage capacity constant
  Decision 142 (where a workspace's storage capacity comes from), option A: capacity is a constant per plan kept in API code, 1 TB per workspace for now. The overview and the storage usage routes return it as `capacity_tb`, and the Space bar in Admin draws used space against it.
  Done when an API test reads 1 TB from both routes and a web test measures the bar, its warning and its full state against 1 TB.
  Depends on ADMIN-006.
  Size: S.

- [x] ADMIN-013 · The row menu in Admin People opens and acts
  The owner found on 2026-11-25 that the three dots button at the end of each row in Admin People (apps/web/src/screens/admin/people.tsx) does nothing when clicked. Open a menu with the actions an admin can take on that person, such as change role, resend or revoke an invite, suspend and remove, each saving through the API under its permission, and leave out an action that has no route yet instead of showing a dead item.
  Done when a browser spec on the fake API opens the menu on a row, runs one action and reads the change back after a reload, and the deployed app opens the menu.
  Depends on nothing.
  Size: S.

- [x] ADMIN-014 · Admin tables show an empty state
  The owner found on 2026-11-25 that the Projects table in Admin, filtered to Archived with 0 archived projects, shows only its header row and nothing below it, and the owner found the same on the "Your lab's models" table (apps/web/src/screens/admin/sections.tsx) when the lab has connected no model. Give those tables and every other Admin table (people, invites, storage, audit and the rest) an empty state that says what is missing and, where it makes sense, how to get some, worded per filter, such as "No archived projects" on the Archived filter.
  Done when a browser spec on the fake API shows the empty state for the archived projects filter and for the lab models table, with a way to connect a model, and a sweep in the log lists every Admin table it checked.
  Depends on nothing.
  Size: S.

- [x] ADMIN-015 · The templates table shows each action once
  The owner found on 2026-11-25 that each row of the templates table in Admin (apps/web/src/screens/admin/templates.tsx) shows Preview and Duplicate as buttons, and its three dots menu repeats them as "Preview the PDF" and "Duplicate and edit" next to "Use for new projects" and "Retire". The menu is also so narrow that every item wraps onto two lines. Keep each action in one place, the frequent ones as row buttons and the rest in the menu, and size the menu so its items fit on one line.
  Done when a browser spec on the fake API opens a row's menu and finds no action that the row already shows as a button, and Storybook or a screenshot shows the menu items on one line each.
  Depends on nothing.
  Size: S.

---

## 51 VIZ · Layers and visualization

- [x] VIZ-000 · Research check
  Done when an ADR records how result sets, styles and maps are drawn on the overlay system (VIEW-026), and how the Display panel's state with its task locks ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks) reaches it.
  Size: S.

- [x] VIZ-001 · Result sets in the Display panel
  The other result sets are rows in the Display panel's What the AI shows group, each with show or hide, its colour swatch, its version and "imported 12 Oct" or "run here 13 Oct". A set that is on draws its objects dashed in its colour behind the task's set. The person's review is its own row, "Your review". In the full viewer each row keeps a menu to compare, run again or add another. When the task locks the other result sets the rows are read-only and show the reason ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Done when component tests cover each control and a locked group, and E2E hides a set.
  Depends on RSET-001, VIEW-026, TASK-011. Refs mock: layers/display, doc 38 answer 2, doc 44.
  Size: M.

- [x] VIZ-002 · How objects draw
  Per class visibility with counts and keys, and the Display panel's How objects draw group: draw as outline, fill or dots (cells as dots, regions still outlined), width 1, 2 or 3 at screen scale, opacity 20 to 100, colour by class, score or decision, and ID labels. The score cutoff in What the AI shows draws objects below it dashed at half opacity and never changes the scope. Confidence shows as a number, a word, a colour or hidden in the "AI says" line, and colour also tints the current object's outline ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Done when golden tests cover each style, width and opacity, and tests prove the cutoff dims objects below it without changing the scope, and each confidence form renders.
  Depends on VIZ-001, VIEW-027, TASK-011. Refs mock: layers/display, mock: guided/display, doc 44.
  Size: M.

- [x] VIZ-008 · How objects draw on the live slide
  VIZ-002 added the drawing styles, the score cutoff and the confidence tint to the engine's `drawObjectOverlays` and drives the still preview with them, but the live slide renderer does not use them. Wire the Display panel's How objects draw group, the cutoff and the confidence choice into the live Viv overlays.
  Done when the live renderer's golden tests match the still preview's for each style, width, opacity and the cutoff.
  Depends on VIZ-002.
  Size: M.

- [x] VIZ-009 · Confidence map in the View group
  VIZ-003 added the confidence map to the engine but not to the Display panel's View group, because the screens have no mock scene for it. Add the entry with its threshold beside the heatmap and density map, with a mock scene, and lock it with the other maps when a task locks the display.
  Done when a browser test turns the confidence map on and off from the View group and a golden matches the engine's confidence golden.
  Depends on VIZ-003.
  Size: S.

- [x] VIZ-003 · Heatmap, density and confidence maps
  Each with its ramp and a threshold. The heatmap's strength is a slider in the Display panel, off or 20 to 100%, which starts at the task's display default and can be locked by the task. In the full viewer the maps sit in the Display panel's View group ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Done when golden tests cover each map, the slider's steps and the off state.
  Depends on VIZ-001, AITUM-002. Refs mock: layers/heat, doc 40 G4.
  Size: M.

- [x] VIZ-004 · Diff and agreement
  AI against reviewed, model A against B and reviewer against reviewer, coloured by agreement and also drawn differently (dashed for AI only, double for reviewer only), so colour is never the only cue.
  Done when golden tests cover each comparison and a test proves each kind has a non-colour cue.
  Depends on VIZ-001, OBJ-002. Refs mock: layers/diff, doc 40 G1.
  In the full viewer the comparisons sit in the Display panel's View group ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Size: M.

- [x] VIZ-005 · Swipe and side by side
  A swipe line and a side-by-side split between two sets.
  Done when E2E drags the swipe and both halves stay in sync.
  Depends on VIZ-004, CMP-002.
  It sits in the Display panel's View group in the full viewer ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Size: M.

- [x] VIZ-006 · Object table and stats
  A table of ID, class, score, size and decision that stays in sync with the slide, with counts and histograms and a CSV download. The Score column follows the confidence setting and hides when confidence is hidden, and a Preset column shows when anyone used a preset other than the task default ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Done when component tests sync a selection both ways, hide the Score column with confidence hidden and show the Preset column only when a preset was used, and a test counts the CSV rows.
  Depends on VIZ-001, OBJ-005, TASK-011. Refs mock: layers/table, mock: case/objects.
  Size: M.

- [x] VIZ-007 · Display panel
  One Display panel in four groups, How objects draw, What the AI shows, How the review moves and the presets at the top, plus a View group with the comparison views in the full viewer. It is the Display tab of the full viewer's side panel and of guided review's right column next to Review and Comments, and the review top bar has no Display button. Each group folds to a one-line summary such as "Outline 2 px · by class · IDs on". How the review moves holds the order (AI order, largest first, least sure first, random seeded per reviewer and slide), the zoom around the object (fit, tight, context), moving on by itself and the buttons in the card or under the slide. The presets menu reads "Task default" or the preset's name with a dot when the settings differ, and offers the saved presets with their keys, Save, Save as in the small Save a preset modal and Reset to the task default. Shift+1 is the task default and Shift+2 to Shift+4 the first three presets, each change with an Undo. A locked control is dim read-only text with a lock icon and the task's reason, as in "Locked by RT-14: confidence hidden this round" ([ADR 0132](adr/0132-display-settings-presets-and-task-locks.md), display settings, presets and task locks).
  Done when component tests cover each group and its summary, the presets menu with a disabled Save that says why, Save as with a refused duplicate name, the Shift keys with Undo and a locked control, axe passes, and E2E switches presets in guided review and in the full viewer and finds the preset recorded with the next decision.
  Depends on VIZ-001, VIZ-002, VIZ-003, TASK-011, GUIDE-002. Refs mock: layers/display, mock: layers/locked, mock: layers/preset, mock: guided/display, mock: guided/locked, mock: guided/preset, kit: Display, doc 44.
  Size: L.

- [x] VIZ-010 · Mount the engine overlay draws on the live slide
  VIZ-000 (visualisation research check) found that VIZ-008 (how objects draw on the live slide) added the engine adapter but no screen uses it, so the full viewer and guided review still draw SVG stills with their own copy of the style rules. Mount the engine draws in `slide-stage.tsx` through `createObjectDrawing`, and share one set of style constants between the stills and the engine. VIZ-007 (Display panel) does not wait for it.
  Done when the overlay golden tests pass with the shared constants and a browser test finds the engine layer drawing objects on the live slide in the full viewer and in guided review.
  Depends on VIZ-000.
  Size: M.

- [x] VIZ-011 · Display choices drive guided review
  Review of VIZ-007 (Display panel) found that order, zoom, move on and button place are saved but do not yet change guided review, although ADR 0268 (how display state reaches the overlay system) says they drive the camera and working set. Make them drive it, keep a failed second save after Save as from leaving an orphan preset, stop rapid Shift preset presses from racing so the decision stamps the preset shown, persist the reviewer's other sets choice from VIZ-001 in my display, and move the adjudicator view off the draft `getTaskDisplay`.
  Done when browser tests show each of order, zoom, move on and button place changing guided review, and unit tests cover the Save as failure and the racing presses.
  Depends on VIZ-007.
  Size: M.

- [x] VIZ-012 · Guided review and the full viewer on the live slide
  VIZ-010 (mount the engine overlay draws on the live slide) found that only the separate `live` route mounts the Viv slide stage. Guided review, the full viewer, the first-read step, Annotate tasks, the cell view, the focus view and the adjudicator view all draw the SVG `SlideStill`, so a reviewer never sees the real pixels there. Mount the live slide stage with the engine object layer in guided review and the full viewer first, keeping each screen's camera, keys and Display settings, and keep the still only as the fallback where WebGL is missing.
  Done when browser tests open guided review and the full viewer on a fixture slide and find the Viv canvas and the engine object layer drawing, the golden image tests pass, and the viewer performance budgets hold.
  Depends on VIZ-010.
  Size: L.

- [x] VIZ-013 · Engine behind the still for any slide
  Review of VIZ-012 (guided review and the full viewer on the live slide) found the engine draws real pixels but takes objects from the mock region table, so a non-fixture slide shows no or misplaced outlines. Feed real object geometry to the engine, clamp the still's camera to the engine's bounds so wheel-out and off-slide drags stay aligned, clear the drawing before the viewport is disposed, release the WebGL probe context and move it out of render, align the no-results guard between the two screens and surface tile failures, and add a test that the canvas and the SVG line up.
  Done when browser tests open a non-fixture slide with real objects in both screens and find outlines aligned with pixels after wheel-out and a drag, and leaving the screen raises no engine error.
  Depends on VIZ-012.
  Size: M.

---

## 52 ADAPT · Reverting or reworking the built hospital code

Code built for the hospital direction is reverted or reworked so nothing runs that the product does not use ([ADR 0053](adr/0053-ai-results-review-direction.md)). The ticked tasks that built it stay ticked as history. Each task supersedes the ADR it undoes, regenerates the permission doc and the data map, updates the OpenAPI client, and keeps the isolation suite green. Hospital tasks that remain ideas can be rebuilt from git history if they come back.

Since [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders and everything clinical is removed), ADAPT-012 and the tasks after it remove cases, patients, the clinical report and the Clinical privacy mode, and leave folders of one level that only group slides. Four rules hold for each of them. A removal lands in the web app first and in the API second, so the generated client never loses an operation a screen still calls. A task drops or renames what it owns in its own revision, adds that revision to the approved list in `workers/deploy/tests/test_migration_check.py`, and names it in its log line, and the lead asks the owner in chat before the hand deploy with `allow_destructive`. Only one of these tasks with a revision runs at a time. Audit action names that go out of use move to `legacy_names.py`, because old audit rows stay.

- [x] ADAPT-000 · Inventory and plan
  List every endpoint, table, column and permission the hospital tasks added (migrations `0005`, `0010`, `0012` to `0019`, `apps/api/src/parfocal_api/` modules `cases`, `case_creation`, `case_states`, `accessions`, `folders`, `folder_access`, `routing`, `signing`, `availability`, `emergency`, `permissions`), mark each as kept, reworked or reverted, and order the work so each step leaves `main` green.
  Done when an ADR holds the table and the order, and the owner has accepted it. STACK-040 (FHIR) added no code and needs no change.
  Refs [ADR 0053](adr/0053-ai-results-review-direction.md), ADR 0026, 0032, 0036, 0037, 0038, 0046, 0047, 0051. Planned in [ADR 0054](adr/0054-hospital-code-inventory-and-revert-order.md).

- [x] ADAPT-001 · Remove hospital-only permissions, grants and the guest scope
  Remove the permissions that only served sign-out (cancel, take and reassign cases, order lab work, draft, sign out, co-sign and amend reports, ask for and give second opinions, share reports, tumor boards, approve models), the grants needs co-sign, as named supervisor, shared with them and measure and comment, the outside consultant column, `GuestPrincipal`, `GuestGrant`, `ActorKind.GUEST`, the case and view settings in `DatabaseScope` and the `guest_case_scope` and `guest_hidden` policies. The five membership roles stay until IAM-022 replaces them. The code is throwaway, so migrations are edited in place ([ADR 0054](adr/0054-hospital-code-inventory-and-revert-order.md)).
  Done when the table-driven permission test runs the smaller matrix on every endpoint, the permission doc is regenerated, no guest code or policy is left and the isolation suite passes.
  Depends on ADAPT-002, ADAPT-003, ADAPT-007.

- [x] ADAPT-002 · Revert folders
  Remove folders, folder members, the folder on a case, `all_folders` on the membership, the "in their folders" grant and folder-scoped permissions (`folders.py`, most of `folder_access.py`, migrations `0016` and `0017`). Until project roles (PROJ-003) land, members see every case their role allows in the workspace. The emergency path keeps working for administrators.
  Done when the migrations are gone, the isolation suite passes without the tables, no endpoint refers to folders, and an ADR supersedes ADR 0046.
  Depends on ADAPT-000.

- [x] ADAPT-003 · Revert signing rights and supervision
  Remove "signs alone", the supervisor and the stored signature image (`signing.py`, migration `0010`). Sign-off confirms with single sign-on (ADJ-004), and supervision and co-sign stay ideas.
  Done when the columns and endpoints are gone, no code reads them, and an ADR supersedes ADR 0032.
  Depends on ADAPT-000.
  Sign-out came back on 2026-11-01 in a narrower form, only for clinical reports in clinical projects, as the project right Can sign out with co-sign (PROJ-009, REPORT-008, REPORT-019, [ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).

- [x] ADAPT-004 · Rework cases for projects
  Create the minimal `projects` and `project_members` tables that [ADR 0062](adr/0062-project-model.md) names, including the privacy mode and the project number. A case belongs to a project and is optional, and a slide belongs to a project with an optional case. The case ID is free text unique within the project, the patient link is optional and allowed only in clinical projects, and the columns priority, due time, assignee, clinical note, clinical question and requester are dropped. The source loses `lis`. Specimen and blocks stay optional (`cases.py`, migration `0012`). Existing rows need not survive ([ADR 0054](adr/0054-hospital-code-inventory-and-revert-order.md)).
  Done when API tests cover cases in both privacy modes and a loose slide, isolation tests pass, and an ADR updates ADR 0036.
  Depends on PROJ-000, ADAPT-002, ADAPT-006, ADAPT-007.

- [x] ADAPT-005 · Rework case creation
  Creating a case takes a project, an ID and an optional specimen, with patient fields only in a clinical project. Drafts, service, AI plan and the rule hooks in `case_creation.RULES` go (`case_creation.py`, migration `0015`). Idempotency per request key stays.
  Done when API tests cover creation in each privacy mode and idempotency, and no rule hook is left.
  Depends on ADAPT-004.

- [x] ADAPT-006 · Revert accession numbers
  Remove the per-workspace templates and counters (`accessions.py`, migration `0013`). Case creation takes a typed case ID, unique within the workspace until ADAPT-004 makes it unique within the project. Later the ID can also come from file names (CASES-024).
  Done when the tables and endpoints are gone, a uniqueness test passes, and an ADR supersedes ADR 0037.
  Depends on ADAPT-000.

- [x] ADAPT-007 · Revert the case state machine
  Remove the case states, their history columns, cancel and restore, and the state filter on the case list (`case_states.py`, migration `0014`, the `state` column from `0012`). The slide pipeline per task (TASK-002) replaces them and may reuse its table-driven test pattern.
  Done when the columns and endpoints are gone, no code reads a case state, and an ADR supersedes ADR 0038.
  Depends on ADAPT-000.

- [x] ADAPT-008 · Revert case routing rules
  Remove assignment by folder, specimen and load (`routing.py`). Researchers assign reviewers in a task. Nothing calls the module.
  Done when the module and its tests are gone and nothing calls it.
  Depends on ADAPT-000.

- [x] ADAPT-009 · Rework availability
  Keep "away until" with an optional note, shown when picking reviewers in a task. Remove busy, the back-up and the routing of new cases to it (`availability.py`, `availability.covering` in case creation, migration `0019`).
  Done when API tests cover the status and its expiry, the back-up column is gone, and an ADR supersedes ADR 0051.
  Depends on ADAPT-000.

- [x] ADAPT-010 · Rework emergency access for clinical projects
  A person outside a clinical project, administrators included, opens it only with a reason, for a set time, audited and notified to the owner. The grant names the project instead of a case ([ADR 0062](adr/0062-project-model.md)). De-identified projects need no emergency path (`emergency.py`, `folder_access.require_case_access`, migration `0018`).
  Done when API tests cover grant, expiry, refusal without a reason and an administrator reading a clinical project's patient only through it, and an ADR updates ADR 0047.
  Depends on ADAPT-001, PROJ-003. The privacy mode column exists since ADAPT-004, so it no longer waits for PROJ-002 ([ADR 0065](adr/0065-project-role-enforcement.md)).

- [x] ADAPT-011 · Patients only in clinical projects
  Keep the encrypted patient table and blind indexes (SEC-004) for clinical projects, refuse patient data in de-identified ones, and update the data classes (SEC-001). Each patient belongs to one clinical project, a key on the project's privacy mode refuses a patient in a de-identified project, and the MRN index is unique per project ([ADR 0062](adr/0062-project-model.md)).
  Done when API tests refuse a patient in a de-identified project, the data map is regenerated, and isolation tests pass.
  Depends on ADAPT-004. It needs only the privacy mode column, which ADAPT-004 created ([ADR 0063](adr/0063-cases-and-slides-in-projects.md)), so it no longer waits for PROJ-002 (privacy modes).

- [x] ADAPT-012 · Inventory and plan for folders instead of cases and no clinical mode
  On 2026-12-02 the owner asked to remove cases and keep only folders that group slides inside a project, then chose folders of one level and the removal of everything clinical, the Clinical privacy mode included. Two read-only inventories, one of the Python side and one of the TypeScript side, listed every table, endpoint, screen, message and test the change touches. [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) holds the rules and the order, and the tasks below hold the inventory, each with the files it found.
  Done when the ADR holds the rules and the order, ADAPT-013 to ADAPT-035 are in this file, the thesis repository has its own task, and the owner has read the ADR and the order of the tasks.
  Needs: owner.
  Size: M.

- [ ] ADAPT-013 · API tests stop defaulting to a clinical project
  `make_project` in `apps/api/tests/workspace_support.py` makes a clinical project unless told otherwise, and 52 test files call it, so most of the suite runs in a mode that is about to go. `seed_project` in `apps/api/tests/case_support.py` has the same habit. Make de-identified the default in both, and let only the tests about patients, the clinical note, the clinical report, sign-out, emergency access, the privacy switch and label images ask for a clinical project by name. Fix what shifts in the other tests: a person outside the project gets 404 instead of 403 `emergency-access-needed`, slide labels become neutral, and no restricted image is stored. No product code changes.
  Done when the whole API suite passes with the new default, and the log line lists the test files that still ask for a clinical project, which are the ones ADAPT-017 to ADAPT-022 delete or rewrite.
  Depends on ADAPT-012.
  Size: M.

- [x] ADAPT-014 · Shared code moves out of the clinical report folder and the case modules
  Code that other features use lives in files that are about to be deleted. In the web app, `ReasonModal`, `useSignature` and `closeOn` from `apps/web/src/screens/clinical-report/modals.tsx` serve the sign-off screen, the annotate task panel and the send modal of the disagreement queue, and `readerZone` from `pdf-link.ts` serves the evaluation PDF overlay and `download-export.ts`. In the API, `keyring_of` in `cases.py` is imported by 12 other modules, and `require_owner` and `privacy_of` in `case_creation.py` by 7. Move each to a neutral home with no change in behaviour.
  Done when no file outside `apps/web/src/screens/clinical-report` imports from that folder, no API module outside the case and clinical modules imports from `cases.py` or `case_creation.py` apart from the routers in `app.py`, and the existing unit, API and browser tests pass without edits to their assertions.
  Depends on ADAPT-012.
  Size: S.

- [ ] ADAPT-015 · Guides and maps drop the clinical lane
  The app tour, the flow map, the in-app walkthrough, the prototype index and the deployed walkthrough script need a clinical project with a case and show nothing without one. Remove the report and co-sign steps of the tour chapter "Cases and reports" (`apps/web/src/app-tour/tour-chapters.ts`, with the report cases that `caseHit` in `tour-routes.ts` looks up), the clinical lane of the flow map (`flow-map/review-flow.ts` boxes `ccase` to `signed`, with `geometry.ts`, `targets.ts`, `built-screens.ts` and `issue-states.ts`), the chapter "Clinical report" in `flow-map/walkthrough.ts`, the "Full viewer · a clinical case" links in `routes/prototype.tsx` and `screens/viewer/prototype-scenes.ts`, the clinical lane of the flow map story in `packages/ui/stories/fixtures.ts`, and the report and co-sign steps of `scripts/walkthrough/chapters/09-cases.toml`. `useScenarioIds` in `flow-map/hooks.ts` must return a project, task and slide from any project. The New case step and the words about cases stay until ADAPT-033.
  Done when `app-tour.spec.ts`, `flow-map.spec.ts`, `walkthrough-links.spec.ts` and `scripts/test_walkthrough.py` pass, a new unit test shows `useScenarioIds` answering on fake data with no clinical project, and no guide step links to a report or co-sign route.
  Depends on ADAPT-012.
  Size: M.

- [ ] ADAPT-016 · The clinical report, sign-out and co-sign screens are removed
  Delete the routes `projects.$projectId.cases.$caseId.index.tsx`, `.report.tsx` and `.co-sign.tsx` with their entries in `shell/shell-routes.ts` (also the stale `/slides/$slideId_/co-sign` entry), `shell/page-title-names.ts` and `test/scene-gate.test.ts`, and the whole folder `apps/web/src/screens/clinical-report`. Remove every link to them: "Open report" on a case row (`screens/project/slides-tab.tsx`), in the viewer top bar (`viewer/live-top-bar.tsx`) and in `screens/viewer/use-viewer-panels.tsx`, the co-sign destination in `shell/destinations.ts` and the "Asks for you" co-sign list in `screens/my-work/to-review-tab.tsx`. Remove the report template and the Can sign out rights from the project settings (`settings-zones.tsx`, `settings-model.ts`) and from the admin People page, the shortcut "Sign out the case" in `screens/settings/keymap.ts` with its recording scene, and the `sign_out` figure in `screens/kpi`. In the UI kit, remove `packages/ui/src/components/clinical-report.tsx` with its stories and visual baselines. In the fake API, remove `case-report-handlers.ts`, `clinical-handlers.ts`, the report and sign right data of `scenario-clinical.ts` and `cosignRequests`. Delete the specs and unit tests that are wholly about them (`clinical-report.spec.ts`, `clinical-report-live.spec.ts`, `clinical-cosign-live.spec.ts`, `showcase-case.spec.ts`, `clinical-case-report.test.ts`, `clinical-report-model.test.ts`, `clinical-report-sync.test.ts`, `clinical-report-pdf-link.test.ts`, `report-document-parity.test.ts`, `packages/api-client/test/clinical.test.ts`), and check whether `signature-sign-in.spec.ts` covers the task sign-off signature, which stays.
  Done when the web app calls none of the clinical report, co-sign or sign-out operations of the generated client (a grep in the log), a browser spec shows a case row, the viewer top bar and My work with no report or co-sign entry, an old report link answers the app's not found page, the i18n catalogs are regenerated, and the UI kit visual check passes with the removed baselines gone.
  Depends on ADAPT-014 (shared code moves out), ADAPT-015 (guides drop the clinical lane).
  Size: L.

- [ ] ADAPT-017 · The clinical report, the Can sign out right and co-sign are removed from the API
  Delete `clinical_reports.py`, `clinical_report_views.py`, `clinical_document.py`, `sign_out.py` and `tables/clinical.py` with their 18 operations (the twelve under `/api/projects/{project_id}/cases/{case_id}/clinical-report`, `listMyCosignRequests`, the four under `/slides/{slide_id}/clinical-report` and `setProjectMemberSignOut`), `SignOutRight` and the `SIGN_OUT_*` texts in `permissions.py`, `ProjectMember.sign_out`, `Project.clinical_template`, `AdminOverview.can_sign_out_user_ids`, the `clinical-template-only` error and the report seeding in `showcase_case.py`. One revision drops `clinical_reports`, `clinical_deposits`, `clinical_report_versions`, `project_members.sign_out` and `projects.clinical_template`, with a downgrade that rebuilds them empty. The nine `clinical-report.*` audit actions, `project.sign-out-set` and the `clinical-report` audit target move to `legacy_names.py` so old rows still read. This is the first destructive revision of the plan, so it gives `test_the_real_migrations_form_one_chain_and_the_latest_only_adds` in `workers/deploy/tests/test_migration_check.py` a list of approved destructive revisions that names [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md), leaving the deploy check itself as it is. Delete `test_clinical_reports.py`, `test_clinical_report_sign.py`, `test_clinical_report_cosign.py`, `test_report_document.py` and `test_sign_out_right.py`, the fixtures `packages/test-fixtures/clinical-report-screen.json` and `report-document.json`, and the `clinical_reports.py` entry in `scripts/guard_file_length.py`. Mark ADR 0134 and ADR 0252 (the clinical report per case) superseded.
  Done when the OpenAPI file and the generated client hold none of those operations or schemas, `test_migrations.py` passes up, down and up with `policies_at_head.json` rewritten, the permission, isolation and audit suites pass with the tables gone, the data map and the permission doc are regenerated, and an API test shows an old `clinical-report.signed` audit row still listed by its name.
  Depends on ADAPT-013 (tests default to a de-identified project), ADAPT-016 (the clinical report screens are removed).
  Size: L.

- [ ] ADAPT-018 · Patient details and the clinical note leave the screens
  Remove the patient banner (`apps/web/src/viewer/patient-banner.ts`, `patient-banner-view.tsx`, `test/patient-banner.test.ts`) and the `patient` part of `viewer/case-load.ts`, the patient zone of the New case form (`packages/ui/src/components/new-forms.tsx`, `packages/ui/src/lib/new-forms.ts`, `screens/project/new-forms-model.ts`), the clinical note in the slides editor of a case (`screens/project/case-slides-editor.tsx`, `slide-edits.ts`) and in the Case details popover (`packages/ui/src/components/review-popovers.tsx`, `screens/review/case-details.ts`), the patient names and patient banner settings (`screens/settings/sections.ts`, `settings-screen.tsx`, `privacy.ts`, the admin `workspace-settings.tsx` and `shared-settings.tsx`), the "Patients" search scope and the `patient-case` hit in `shell/search-hits.ts`, and the patient data of the fake API (`scenario-clinical.ts`, `case-handlers.ts`, `create-handlers.ts`, `work-handlers.ts`). The requester, specimens and blocks stay until ADAPT-023, because round 5 of the study reads them.
  Done when the web app sends no patient field and calls no clinical note operation (a grep in the log), browser specs show the New case form, the viewer and the settings with no patient field or banner, the test ID `patient-banner` is gone from every spec, the catalogs are regenerated and the UI kit baselines of the New case form and Case details are retaken.
  Depends on ADAPT-016 (the clinical report screens are removed).
  Size: M.

- [ ] ADAPT-019 · Patients and the clinical note are removed from the API
  Remove the patient from `createCase`, `getCase` and `listCases` (`case_creation.py`, `cases.py`), `setCaseClinicalNote` (`clinical_notes.py`, keeping `setCaseRequestedBy` for now), `exportPatientData` and `erasePatient` (`personal_data.py`, keeping the member's own export), the patient part of `identifiers.py` with the name tokens and blind indexes that only patients use, the patient columns of the CSV import and of the bulk import manifest (`case_imports.py`, `bulk_import.py`), the search scope `patients` and the hit kind `patient-case` (`search.py`), the `patient_id` filter of the audit trail, the settings `patient_names` and `patient_banner` (`settings_catalogue.py` and the generated catalogue in `packages/api-client`), the errors `patient-exists`, `patient-not-found`, `owners-handle-patient-requests` and `project-holds-patients`, and `apps/api/tests/synthetic_people.py` if nothing else reads it. One revision drops `patients`, `cases.patient_id` and `cases.clinical_note_ciphertext` and joins the approved list. The audit actions `case.patient-viewed`, `case.clinical-note-changed`, `patient.data-exported` and `patient.erased` and the `patient` target move to `legacy_names.py`. `tenant_keys` and the sealing helpers stay for the secrets that still use them. Delete `test_clinical_note.py`, `test_identifiers.py` where it is about patients, and the patient half of `test_personal_data.py`, `test_cases.py`, `test_case_creation.py`, `test_case_imports.py` and `test_search.py`. Mark ADR 0309 (the sealed clinical note) superseded and note ADR 0034 (blind indexes for patient identifiers) as unused.
  Done when the OpenAPI file holds no patient schema or field, `test_migrations.py`, the isolation suites and the permission suite pass with `policies_at_head.json` rewritten, the data map lists no column about a patient, and API tests cover a case created, read and listed without a patient.
  Depends on ADAPT-017 (the clinical report is removed from the API), ADAPT-018 (patient details leave the screens).
  Size: L.

- [ ] ADAPT-020 · The privacy mode and emergency access leave the screens
  Remove the Privacy choice from the New project form (`packages/ui/src/components/new-forms.tsx`) and from setup (`screens/onboarding/setup-screen.tsx`, `setup-rules.ts`, the copy line in `invite-screen.tsx`), the privacy zone of the project settings (`screens/project/settings-tab.tsx`), the privacy tag on Home (`screens/home/home-screen.tsx`), the emergency hours and default privacy settings of the workspace (`screens/admin/workspace-settings.tsx`, `workspace-settings-model.ts`, `shared-settings.tsx`), the emergency access title in `shell/activity.ts`, the `clinical` flag of `viewer/case-load.ts` and every branch on `privacy_mode` in `apps/web/src`. In the fake API, every project becomes de-identified, `scenario-clinical.ts` goes, and its cases move into an ordinary fake project so the Slides tab still shows groups. `e2e/real.ts` stops skipping clinical projects, and `apps/web/e2e/phi-telemetry.spec.ts` and `feedback/phi-areas.ts` lose the areas that no longer exist.
  Done when `apps/web/src` and `packages/ui/src` read `privacy_mode` nowhere (a grep in the log), browser specs create a project and walk setup with no privacy step, `project-settings.spec.ts` and the workspace settings tests pass, and the catalogs and UI kit baselines are regenerated.
  Depends on ADAPT-018 (patient details leave the screens).
  Size: M.

- [ ] ADAPT-021 · Emergency access is removed from the API
  Delete `emergency.py` and `requestEmergencyAccess`, the `emergency=True` argument of `require` on every read route (about 100), `Grant.EMERGENCY` and `may_ask_for_emergency_access` in `permissions.py`, the permission `emergency-access`, the 403 `emergency-access-needed` branch of `project_access.py` (a person outside a project gets 404), `session_policies.emergency_hours` with `SessionPolicy.emergency_hours`, and the notification kind `emergency-access` from the catalogue, the mandatory kinds, `BREAKS_MUTES` and the `kind` checks on `notifications` and `notification_preferences`. One revision drops `emergency_grants` and `emergency_hours`, deletes stored `emergency-access` notifications and preferences, rewrites the two checks and joins the approved list. The audit action `project.emergency-access` moves to `legacy_names.py`. Delete `test_emergency_access.py` and the emergency rows of `test_permissions.py`, `test_project_roles.py` and the notification tests. Mark ADR 0066 (emergency access per clinical project) superseded.
  Done when the OpenAPI file holds no `x-permission-emergency` mark and no emergency schema, an API test shows a researcher and an admin outside a project getting 404 on its reads, the permission matrix test and the generated `docs/reference/permissions.md` have no emergency grant, and `test_migrations.py` and the isolation suites pass.
  Depends on ADAPT-019 (patients are removed from the API), ADAPT-020 (the privacy mode leaves the screens).
  Size: L.

- [ ] ADAPT-022 · The privacy mode is removed, and every project behaves as a de-identified one
  Remove `PrivacyMode`, `Project.privacy_mode`, `changeProjectPrivacy`, the permissions `privacy-mode` and `see-labels`, `getRestrictedImage` (`restricted_images.py`), `WorkspaceDraft.default_privacy_mode` and the `default_privacy_mode` setting, and the error `copy-needs-de-identified-project`. Every branch on the mode takes the de-identified side: neutral slide labels in `slide_ingest.py`, `keeps_restricted_images` and `held_privacy` in `deidentified.py` and `workers/ingest/src/parfocal_ingest/workflow.py`, range blanking in `tile_access.py`, the tile confirmation in `lab_models.py` and `workers/ml/src/parfocal_ml/lab_model_stage.py`, the rule in `security_contact.py` and the file name in `project_overview.py`. `copySlides` copies between any two projects, into a folder named like the source case, and the pseudonym of `deidentified.py` goes. One revision drops `projects.privacy_mode` with its two unique keys and `slides.restricted_images`, and joins the approved list. The showcase seed makes one project per workspace instead of one per mode, and the three cases of `showcase_case.py` move into it without reports. Label and macro files already stored under the restricted prefixes of the dev bucket are listed, and deleted only after the owner's yes in chat. The audit actions `project.privacy-changed` and `slide.restricted-image-viewed` move to `legacy_names.py`. Delete `test_privacy_modes.py` and `test_restricted_images.py` and rewrite `test_deidentified_projects.py` as the tests of the only behaviour. Mark ADR 0124 (labels and macros in clinical projects) superseded and ADR 0062 (project model) and ADR 0333 (de-identified projects and pseudonyms) superseded in part.
  Done when the OpenAPI file holds no `privacy_mode`, API and ingest tests show an upload into any project getting a neutral label and no label or macro image, `test_migrations.py`, the isolation suites and the permission suite pass, the showcase seed test passes with one project per workspace, and a deployed check after the hand deploy shows the seeded workspaces opening.
  Depends on ADAPT-021 (emergency access is removed from the API).
  Size: L.

- [ ] ADAPT-023 · Case details, specimens, blocks and the requester leave the screens
  By decision 195 (round 5 of the study and the removal of cases), option B, the study changes first and round 5 runs on the final app. Remove the Case details popover (`CaseDetails` in `packages/ui/src/components/review-popovers.tsx`, `apps/web/src/screens/review/case-details.ts`, its use in `review-top-popovers.tsx`, the stories and `packages/ui/e2e/case-details.spec.ts`), the specimen and "Requested by" fields of the New case form so it asks only for a name, the block, level and requester of the slides editor (`case-slides-editor.tsx`, `slide-edits.ts` `blockChoices` and `requesterChange`), the specimen and requester subtitle of the slides popover (`viewer/live-slides-popover.tsx`) and the specimen subtitle of the task slide pickers (`screens/new-task/use-task-data.ts`). The study task `patient-details` is removed from `apps/web/src/study/study-model.ts`, with `study-participant.ts` in the fake API, and its ID stays in the round 4 records.
  Done when the web app sends no specimen, block, level or requester and calls `setCaseRequestedBy` nowhere (a grep in the log), browser specs cover the New case form with one field and the slides editor with label, stain and order only, `case-forms-fit.spec.ts` and `new-project-and-case.spec.ts` pass after their rewrite, the study walk spec passes without the removed task, and the catalogs and UI kit baselines are regenerated.
  Depends on ADAPT-020 (the privacy mode leaves the screens).
  Size: M.

- [ ] ADAPT-024 · A case is only a name and its slides in the API
  Remove specimens and blocks from `createCase` and `getCase`, `CaseGroup.specimen` and `SlideCase.specimen` from the project overview, `block_id` and `level` from `changeSlideDetails`, `block_cleared` from `moveSlide`, `setCaseRequestedBy`, the case `source`, the idempotency store `case_requests` (a second create with a taken name answers 409), the CSV import `importCases` (`case_imports.py`) with the manifest mode of `bulk_import.py`, and the mute of a case with `notifications.case_id`, `InboxItem.case_id` and `Target.case_id` (`inbox.py`, `notifications.py`, `notification_targets.py`). One revision drops `specimens`, `blocks`, `case_requests`, `slides.block_id`, `slides.level`, `cases.requested_by`, `cases.source` and `notifications.case_id`, deletes the mutes whose subject is a case, rewrites the subject check and joins the approved list. The study seed stops writing a requester (`study_projects.py`). The audit actions `case.requested-by-changed` and `case.opened`, which nothing records, go to `legacy_names.py`. Delete `test_case_imports.py` and the specimen, block and requester parts of the case, slide detail, slide move and bulk import tests.
  Done when the OpenAPI file holds no specimen, block, requester or case import schema and `MuteSubject` has no `case`, API tests cover creating a case with only a name and editing a slide's label and stain, `test_migrations.py` and the isolation suites pass with `policies_at_head.json` rewritten, and the data map is regenerated.
  Depends on ADAPT-022 (the privacy mode is removed), ADAPT-023 (case details leave the screens).
  Size: M.

- [ ] ADAPT-025 · The `cases` table becomes `folders` in the database and the Python code
  A rename with no change to the API contract, so the web app is untouched. One revision renames `cases` to `folders`, `label` and `label_lower` to `name` and `name_lower`, `slides.case_id` and `uploads.case_id` to `folder_id`, and the keys, indexes, checks and the policy that carry the old name, and makes the name unique only among live folders. It joins the approved list. In Python, rename the table object, `case_column`, `case_timestamps`, every query in the modules that join it, the helpers `make_case` and `seed_case` in the tests, and the modules themselves (`cases.py`, `case_creation.py`, `case_sorting.py`, `showcase_case.py`, `case_support.py`) to folder names. JSON field names, operation IDs, error codes and audit action names keep the word case until the tasks that change the contract. `security_alerts.py` maps the audit target `case` to the `folders` table. The `ALTER POLICY ... ON cases` in `test_migrations.py` points at the new table.
  Done when `test_migrations.py` passes up, down and up with `policies_at_head.json` rewritten, the generated OpenAPI file is byte for byte the one before the task, the whole API, ingest and deploy suites pass, and the data map is regenerated.
  Depends on ADAPT-024 (a case is only a name and its slides).
  Size: L.

- [ ] ADAPT-026 · The folder API and the project page replace cases
  The API gets `listFolders`, `getFolder` and `createFolder` under `/api/projects/{project_id}/folders` and `reorderFolderSlides`, in place of the four case operations. `moveSlide` takes `folder_id` and answers `from_folder_id` and `to_folder_id`, the project overview answers `folders` and `folder_groups`, `listProjectSlides` answers `folder` with an ID and a name, and `TaskDraft` takes `folder_ids`. Errors become `folder-name-taken`, `folder-not-found`, `folder-outside-project`, `slide-already-in-folder` and `slide-outside-folder`, and the audit actions become `folder.created`, `folder.slides-reordered` and `folder.slide-moved`, with the old names in `legacy_names.py`. In the web app the routes become `/projects/$projectId/folders/$folderId/upload`, and New folder is a dialog with one field on the project page instead of the route `cases/new`. The Slides tab groups by folder and lists the slides outside a folder after them, without the reserved group key `"loose"` and without finding an ID by its label. The move dialog, the slides editor, the delete warning of a project, the label filter, the compare partners ("Other slides in this folder"), the task slide pickers and the Run a model picker say folder. The `tab=cases` redirect goes. Every other caller of the removed operations switches to the new ones in this task (the viewer's load in `viewer/use-case-load.ts`, `review-top-popovers.tsx`, `use-viewer-state.tsx`, `app-tour/tour-routes.ts`, `scripts/walkthrough/resolve.py` and `gather.py`, and `apps/e2e/tests/upload-into-project.spec.ts` and `whole-path.spec.ts`), and their words on screen wait for their own tasks. The fake API gets `folder-handlers.ts` and folders in `scenario.ts`. The UI kit's New case form becomes the New folder form.
  Done when API tests cover the four folder operations, a move and a task made from `folder_ids` for an owner, a reviewer and a person outside the project, the permission and isolation suites list the new operations, browser specs cover making a folder, dragging a slide into and out of one, editing and ordering its slides and uploading into it on the fake and under `@real`, the OpenAPI file holds no path or operation with the word case, and the catalogs and UI kit baselines are regenerated.
  Depends on ADAPT-025 (the table becomes folders).
  Size: L.

- [ ] ADAPT-027 · Rename and delete a folder, and edit a slide outside a folder
  New behaviour that no case had. `renameFolder` and `deleteFolder` are for project owners. Deleting moves the folder's slides directly into the project, gives a slide whose label is taken there the next free label, and soft-deletes the folder. Both answer 409 while a signed-off task or a signed-off slide holds one of the folder's slides, as `moveSlide` does, because the folder name is part of exported object paths. Both are audited as `folder.renamed` and `folder.deleted` with the old and new name and the number of slides moved. On the project page a folder row offers Rename and Delete, with a confirmation that names how many slides move. A slide outside a folder gets the label and stain editing that only the slides editor of a case offered.
  Done when API tests cover rename, a taken name, delete with a label clash, the refusal under a signed-off task, the audit rows and every role, isolation tests cover both operations, and browser specs rename a folder, delete one and see its slides in the project, and edit the label and stain of a slide outside a folder, on the fake and under `@real`.
  Depends on ADAPT-026 (the folder API and the project page).
  Size: M.

- [ ] ADAPT-028 · Uploads and imports sort into folders
  `parfocal_common.sorting` keeps one rule: the nearest folder below the dropped root names the folder, and a file outside any folder lands directly in the project. `CASE_NUMBER`, the ancestor rule and the `file-name` rule go, with `CaseRule` reduced to `folder` and `picked`. `sortDroppedFiles` and `applyDroppedFiles` take `folders: "names" | "none"` and `slide_decisions` with a folder name, and answer `in-folder`, `in-project` or `left-out` and `new_folders`. `createUpload`, the upload states, `pairResultFiles`, `getUploadBatch`, `listSourceFiles`, `importFromLink`, `readInPlace` and `watchSource` carry `folder_id` or `folder_name`. `callProjectWebhook` takes an optional `folder_id` and places the slide directly in the project without one. The bulk import keeps only its names mode as `--folders-from-names`, and a slide outside a folder is no longer a problem that stops the run. In the web app, `upload/drop.ts`, `place.ts`, `entries.ts` and `engine.ts`, both upload wizards (`screens/upload/live-wizard.tsx`, `live-model.ts`, `files-step.tsx`, `check-step.tsx`, `progress-step.tsx`, `state.ts`), `case-upload-drawer.tsx` as the folder upload drawer and `link-import.tsx` say folder ("A folder you drop becomes a folder in the project"), and interrupted uploads stored under `parfocal.uploads.interrupted` with a case ID are dropped on read. Link imports and watched sources still leave a slide in the project when its folder does not exist yet, which the log notes as kept behaviour.
  Done when `packages/py-common/tests/test_sorting.py` covers the one rule with nested, flat and rootless drops, API tests cover sorting, applying, an upload into a folder, pairing inside a folder, the webhook with and without a folder and the bulk import dry run, `upload-wizard.spec.ts`, `project-upload.spec.ts` and `case-create-upload.spec.ts` (renamed) pass on the fake and under `@real`, `upload-drop.test.ts` and `upload-place.test.ts` pass, and `docs/knowledge/uploads.md` and `pilot-onboarding.md` describe the new rule.
  Depends on ADAPT-026 (the folder API and the project page).
  Size: L.

- [ ] ADAPT-029 · The viewer names the folder
  `CaseLoad` in `apps/web/src/viewer/case-load.ts` and `use-case-load.ts` become the slide load, with `folder {id, name, slideIds}` in place of `case`. The slides popover (`live-slides-popover.tsx`, `live-slides.ts`, `SlidesPopover` in `packages/ui/src/components/review-popovers.tsx`, the title in `review-top-bar.tsx`) shows the folder's name, "Slides in this folder", the task's slides outside it and "Add slides to this folder", and has a title for a slide outside a folder. The top bar fact, the page title, the next slide card and `cell-focus.tsx` say folder. Q and E keep their scopes of task, then folder, then project, and compare keeps offering the slides of the same folder, or every slide of the project for a slide outside one. In the API, `SlideRef` of the neighbours route (`neighbours.py`) and `SlideFacts` of the review objects (`review_objects.py`) answer `folder_name`. The test IDs `case-header`, `case-group`, `case-empty` and `slides-of-loose` are renamed in the app and in every spec that waits on them.
  Done when `case-load.test.ts` (renamed), `live-top-bar-parts.test.ts` and `compare-setup.test.ts` pass, `live-slides-popover.spec.ts`, `slides-popover-fits.spec.ts`, `review-popovers.spec.ts` and `case-loader.spec.ts` (renamed) cover a slide in a folder and one outside, the nine compare specs pass through `e2e/compare-open.ts`, `slidePairWithTiles` in `e2e/real.ts` finds two slides of one folder, and the catalogs and UI kit baselines are regenerated.
  Depends on ADAPT-026 (the folder API and the project page).
  Size: M.

- [ ] ADAPT-030 · My work, Home, search and notifications name the folder
  `listMySlides` answers `folder_id` and `folder_name` and its `q` matches the folder name, the Home resume target answers `folder_name`, and search has the scope `folders`, the hit kind `folder` and `SearchHit.folder_name` (`my_work.py`, `home.py`, `search.py`). The origin route `case` in `origins.py` and `Origin.case_id` become the folder's or go if nothing builds them. The notification `slide-moved` carries `to_folder_id` and says "moved to another folder", and `threads.py` names the folder in `SlidePlace`. In the web app, the My work tabs, the Home resume card and search hint, the search screen, the command palette and `shell/search-hits.ts` say folder, and a folder hit opens the project page with that folder in view. The fake API's `work-handlers.ts` follows.
  Done when API tests cover the folder name in My work rows and its filter, the resume target, a folder hit and an object path hit in search for a member and a person outside the project, the notification target test passes, `home-and-work.spec.ts`, `worklist-keys.spec.ts` and the search specs pass on the fake and under `@real`, and the catalogs are regenerated. It adds no migration.
  Depends on ADAPT-026 (the folder API and the project page).
  Size: M.

- [ ] ADAPT-031 · Object paths and exports name the folder
  The grammar of [ADR 0071](adr/0071-object-id-grammar.md) (object ID grammar) keeps its four segments, and only the words change: `LOOSE_CASE` and `ObjectPath.case` in `parfocal_common.object_ids`, the error "A path is project/case/slide/object", `path_parts` in `reviewed_export.py` and its callers in `annotation_exports.py`, `training_exports.py`, `evaluation_exports.py` and `ai_changes.py`, the path parse in `search.py`, `looseSlideCase` and `objectIdPath` in `packages/ui/src/lib/object-id.ts`, the path built in `screens/viewer/use-viewer-state.tsx`, and `objectIds.full`, `fullObjectIdPattern` and `slideOf` in the fake scenario, whose pattern demands an `S26-` segment. Exported files do not change.
  Done when `packages/py-common/tests/test_object_ids.py`, `test_reviewed_export.py`, the export tests of the annotation, training and evaluation exports and `packages/ui/test/object-id.test.ts` pass with paths such as `P01/Batch 1/A1/T3` and `P01/~/A1/T3`, and a test compares a GeoJSON export and a dataset version made before and after the task and finds them equal byte for byte.
  Depends on ADAPT-014 (shared code moves out). It was moved ahead of the folder tasks on 2026-12-03, because only names inside the code change.
  Size: S.

- [ ] ADAPT-032 · The permission and service scope `create-cases` becomes `edit-projects`
  `create-cases` guards about 40 operations, most of them about projects, tasks, the taxonomy and forms, and is a service account scope stored in `service_accounts.scopes` behind a check. Rename the permission, the `ServiceScope` value and `require` uses to `edit-projects` ("Create projects and folders, edit their details"), and reword `see-slides` ("See projects, folders and slides") and `move-slides` ("Move a slide between folders"). One revision rewrites stored scopes and the check in the platform scope, as `docs/knowledge/database.md` asks of a data migration. The admin role table, the generated `permission-matrix.generated.ts` and the token scopes in `screens/admin/tokens-model.ts` follow, with `docs/reference/permissions.md` and the scopes named in `docs/knowledge/pilot-onboarding.md`. At most one migration task runs at a time, so this one does not run beside another task with a revision.
  Done when the permission matrix test and the web permission matrix test pass with the new name, an API test shows a service account whose stored scope was `create-cases` working after the upgrade, `test_migrations.py` passes, and the OpenAPI file has no `create-cases`.
  Depends on ADAPT-014 (shared code moves out). It was moved ahead of the folder tasks on 2026-12-03, because the rename needs no folder, so the words about cases in the three descriptions stay until ADAPT-026 rewords them.
  Size: M.

- [ ] ADAPT-033 · Seeds, guides and the study use folders
  The showcase seed (`showcase_case.py`, renamed in ADAPT-025) makes folders with plain names in place of "Showcase case", "Showcase draft report" and "Showcase co-sign", and the loose slides named "Case ready" and "Case queue" in `showcase.py` get names without the word. The study seed makes a "Study folder" (`study_projects.py`, `StudyProject`), and the study tasks `compare` and `add-scans` in `apps/web/src/study/study-model.ts` say folder, with `e2e/study-round5-walk.ts` and `round-four-wording.test.ts` following, and `docs/project/study-round-5.md` gets the new task table, its research question on case details reworded and the column against round 4 updated. The tour chapter "Cases and reports" becomes a short chapter on folders (`app-tour/tour-chapters.ts`, `tour-routes.ts`), and `help/tour-steps.ts`, `help/help-topics.ts`, `flow-map/walkthrough.ts`, the prototype index and `screens/project/prototype-scenes.ts` say "grouped by folder". The deployed walkthrough gets `{folder:}` tokens in `scripts/walkthrough/resolve.py` and `gather.py`, chapter `09-cases.toml` becomes a folders chapter, and chapters 02, 06, 10, 11 and 12 lose the word. `scripts/load/locustfile.py` searches for another word. Round 4 and round 5 records in `scripts/study/round4.py` and `scripts/fixtures/study-round-5-export.json` keep their task IDs.
  Done when the showcase and study seed tests pass, `app-tour.spec.ts`, `walkthrough-links.spec.ts`, `flow-map.spec.ts`, the study walk spec and `scripts/test_walkthrough.py` pass, and after the hand deploy and a reseed the deployed walkthrough of TEST-056 (a walkthrough artifact of the whole deployed app) runs its folders chapter.
  Depends on ADAPT-027 (rename and delete a folder), ADAPT-028 (uploads sort into folders), ADAPT-029 (the viewer names the folder).
  Size: M.

- [ ] ADAPT-034 · Last sweep and a guard against the removed words
  Names that say case but mean the slide view or a list are settled one by one, and the log lists each with what happened to it: the scene key `case` and `newcase` in `screens/scenes.ts` and the flow map, the telemetry property `case_id`, which carries a slide or task ID, and the unused `navigation_case_opened` in `telemetry/events.ts`, the `TimedArea` value `cases` in `task_timing.py`, the allowed log field `case_id` in `parfocal_common.scrubbing`, the fake case ID `00000000-0000-4000-8004-000000000006` and the label `S26-04812` that about 50 specs and several UI kit stories use as sample text, the sample paths in `apps/edge/test`, the return path `/cases/S26-0001` in `apps/api/tests/idp_support.py` and `apps/e2e/tests`, and `tumorShareResultForCase` in `packages/ui/src/lib/tumor-share.ts`. A name stored in analytics history is renamed only with a data migration or kept with its reason. Then a guard test fails when the OpenAPI file holds a path, operation, schema or property with `case`, `patient`, `clinical`, `specimen`, `cosign`, `emergency` or `privacy_mode`, when `en.po` holds a message about a case, a patient or a clinical project outside a short allowlist, or when a table or column of the models carries one of those words.
  Done when the guard test runs in `pnpm -s verify` and in CI and passes, a grep for `case_id`, `caseId`, `case_label` and `CaseDetail` over `apps`, `packages`, `workers` and `scripts` finds only the kept names the log lists, the catalogs of all three locales are regenerated with `i18n:extract`, the UI kit visual check passes, and two `ci` runs on `main` are green.
  Depends on ADAPT-027 (rename and delete a folder), ADAPT-028 (uploads sort into folders), ADAPT-029 (the viewer names the folder), ADAPT-030 (My work, Home, search and notifications), ADAPT-031 (object paths and exports), ADAPT-032 (the permission becomes edit-projects), ADAPT-033 (seeds, guides and the study).
  Size: M.

- [ ] ADAPT-035 · Docs after the folders change
  Rewrite what the docs say about cases and clinical projects: the first line of the root `README.md`, which still describes reporting and sign-out, `docs/project/overview.md`, `roadmap.md` and `risks.md`, the knowledge files `api.md`, `uploads.md`, `pilot-onboarding.md`, `database.md` and `frontend-ui.md`, and the compliance and security documents (`dpia-ai-results-review.md`, `records-of-processing.md`, `dpa-template.md`, `controls.md`, `incident-response.md`, `tabletop-exercise.md`, `cookies-and-storage.md`, `subprocessors.md`, `threat-model.md`), which become the documents of a research tool that stores no patient data by design. Check every ADR that [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) names as superseded carries that status and the index row. In this file, give the CASES and REPORT epics a line that says their open ideas need a new ADR, say under epic 12 that its ID CASE means the slide view, reword the on-hold tasks whose text assumes patient data (SEC-020, SEC-030, SEC-017, SEC-019, SEC-022, PILOT-004 and the others the inventory listed), and update the Definition of Done's line on PHI.
  Done when a grep for "clinical project", "patient" and "case" over `docs/project`, `docs/knowledge`, `docs/compliance`, `docs/security` and the READMEs finds only history and the allowlisted uses the log names, `board.py check` and the docs checks pass, and the thesis task THESIS-047 (the text follows folders and no clinical mode) has the list of what changed.
  Depends on ADAPT-034 (last sweep and the guard).
  Size: M.

---

## Ideas for consideration

Kept from the hospital direction ([ADR 0053](adr/0053-ai-results-review-direction.md)). None of this is planned, except the tasks without the `Idea:` prefix in the REPORT and TEAM epics, which round 6 of the POC mock brought back ([ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign, and TEAM-007 for the Team workload view). The REPORT, BOARD, TEAM and TB epics below are otherwise ideas as a whole, and these tasks in other epics are ideas too: IAM-010 (guest consultant links), IAM-019 (sign-in by emailed code for outside consultants), SEC-023 (electronic signature record for sign-out), INGEST-023 (what the AI runs, per case), HOME-004 (variant B Department dashboard), HOME-005 (department metrics pipeline), HOME-006 (rebalance suggestion), WL-003 (AI status line), WL-004 (AI cell and dot semantics), WL-007 (case preview on demand), WL-009 (view D Day plan), WL-010 (reading-time estimate model), WL-011 (view E Slide grid), WL-012 (view switcher and persistence), WL-014 (AI queue panel), WL-015 (star and assign), CASE-008 (AI state: model not validated), CASE-012 (case state transitions), MEAS-004 (report linkage), COLLAB-008 (ask for a second opinion), COLLAB-009 (guest view), COLLAB-013 (consult record and structured opinion), COLLAB-014 (secure links for signed reports), CASES-005 (patient history), CASES-007 (FHIR import), CASES-008 (LIS adapter interface), CASES-010 (report output through the adapter), CASES-014 (field ownership between the LIS and the app), CASES-015 (patient matching and duplicates), CASES-018 (expected slides), CASES-019 (cancel, restore and merge cases), CASES-022 (assignment rules with a test run), CASES-025 (folder screens), CASES-023 (due time rules), AIP-005 (validation mapping per site and specimen), AIP-010 (pre-read on arrival), AIP-016 (AI plan per specimen type), AIP-017 (model approval and monitoring), SET-012 (home and worklist choice), NOTIF-003 (STAT banner), EXP-003 (home and worklist experiments).

---

## 19 REPORT · Clinical reports and sign-out

Idea for consideration since [ADR 0053](adr/0053-ai-results-review-direction.md), apart from four planned tasks. The evaluation report (EVAL) is the v1 output. A project in Clinical privacy mode also has a clinical report per case, which REPORT-024 (clinical report model and API), REPORT-025 (clinical report flow page), REPORT-008 (sign-out of a clinical report) and REPORT-019 (co-sign of a clinical report) build ([ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign). They have no `Idea:` prefix and depend on no idea. Every other task here starts with `Idea:` and keeps its ID.

- [ ] REPORT-000 · Idea: Research check
  Check ICCR and CAP datasets for sentinel lymph node reporting and IHE PaLM APSR structure, and confirm the template engine and PDF choice (STACK-035). Start from [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md), re-read CAP Breast Invasive Resection 4.11.0.0 (the ADR read the element text from 4.9.0.0), and settle with the supervisor which template, report language and registry coding (ICD-O-3, SNOMED) a Czech laboratory uses. TODO.
  Done when an ADR names the dataset versions used.
  Size: S.

- [ ] REPORT-001 · Idea: Report model and API
  Report per case with template id and version, field values with source (manual, measurement, AI confirmed), status draft, signed, amended, and signer.
  Done when API tests cover the lifecycle and audit entries.
  Size: M.

- [ ] REPORT-002 · Idea: Template engine
  Templates as versioned data, with fields, types, conditional visibility, validation and computed fields. Lab admins can enable templates per specimen type.
  Done when unit tests evaluate conditions and computed fields.
  Size: M.

- [ ] REPORT-003 · Idea: Sentinel lymph node template
  Elements from the ICCR dataset for surgically removed lymph nodes for breast tumours, with CAP's element names and answers and TNM 8 pN: clinical information, operative procedure, laterality, sentinel, non-sentinel and total nodes examined, nodes with metastatic carcinoma, with macrometastases and with micrometastases, isolated tumour cells only, tumour cells in a cluster at or under 0.2 mm, size of largest metastatic deposit, extranodal extension, treatment effect, ancillary studies, pN with (sn), (i+) or mi, and a local AI element. Each element is marked core, conditional or optional. A missing core or applicable conditional value renders as waiting with what it needs, never as a guess. When the breast is reported separately, a comment says "p" needs the primary tumour removed.
  Done when tests fill the template from seeded findings for a macrometastasis, a micrometastasis, isolated tumour cells only and a negative node, the category and pN are computed from the largest deposit and its count, and missing values render as waiting.
  Refs mock 14 and 15, kit Sign-out report, [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md).
  Size: M.

- [ ] REPORT-004 · Idea: Prefill from confirmed findings
  Fields fill only from what the doctor confirmed, never from raw AI output, and each AI-derived value names its source.
  Done when tests confirm unconfirmed AI areas never reach the report.
  Size: S.

- [ ] REPORT-005 · Idea: Report tab and editor
  Field editing, sources shown, validation messages, a way to the full report (REPORT-014) and to sign-out.
  Done when component tests cover editing and validation.
  Size: M.

- [ ] REPORT-006 · Idea: Before-signing checklist
  Category settled from the largest area, areas confirmed or marked as unable to change the category, unsure areas as a warning, tissue viewed percentage, open threads as a warning, and required report elements still empty, which block signing. Incomplete items link to the area, the element or to "go to unseen tissue".
  Done when unit tests compute the checklist from coverage and review data and E2E follows a "go to unseen" link.
  Size: M.

- [ ] REPORT-007 · Idea: AI disclosure
  Exact model names and versions for every model whose output influenced a confirmed value, plus validation status. No CAP or ICCR wording exists yet, so the statement follows [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md): which model and version, what it did, what the pathologist reviewed, and that no value was set without review. It is marked as a local element and replaced when guidance appears.
  Done when tests check the disclosure against the job records.
  Size: S.

- [x] REPORT-008 · Sign-out of a clinical report
  A member whose Can sign out right covers the case (PROJ-009) signs out its clinical report on the Sign out step. Sign out is the primary and "Send for co-sign instead" the secondary, and the hint names who signs. Signing confirms with the institution's single sign-on in a small modal, with the password as a fallback, and when single sign-on does not answer the modal says that nothing was signed. Sign-out is refused while a blocker stands: a required field empty, a deposit without a size or a category not confirmed, each shown in the "Before you can sign out" list with a Go to link. The signed report is a fixed version that names the signer and the time, its PDF can be downloaded, and the step shows "Signed out 15 Oct 11:42 by Lenka Malá". Delivery to a clinician's system stays an idea (REPORT-013, REPORT-022) ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md) (researcher and reviewer with admin rights), [ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Done when API tests cover signing with Own cases on an own case, a refused own-cases sign-out of another case, Any case, Never, a viewer, each blocker and a failed single sign-on that leaves nothing signed, the audit entry is checked, and E2E signs out from the flow page.
  Depends on REPORT-024, REPORT-025, PROJ-009, IAM-002. Refs mock: creport/sign, mock: creport/missing, mock: creport/unmeasured, mock: creport/ssofail, mock: creport/signed, doc 44.
  Size: L.

- [ ] REPORT-009 · Idea: PDF rendering
  A4 pages in the usual order: laboratory and report status, patient and dates (the items 42 CFR 493.1291(c) lists), an amendment box when amended, specimen, clinical history, final diagnosis, the synoptic block with the standards it follows, comment, gross, microscopic, slides and stains, AI statement and the electronic signature. A running header from page 2, page n of N, and a DRAFT watermark until signed. Optional sections can be left out, and value sources never print. The PDF and the on-screen pages come from the same model and paginate the same.
  Done when a golden PDF test compares text content and layout fingerprints for a draft, a signed and an amended report, and a test confirms no value source reaches the PDF.
  Depends on STACK-035. Refs [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md).
  Size: L.

- [ ] REPORT-010 · Idea: Amendments and addenda
  After sign-out, changes create an amendment with reason, new signature and a visible history. The amended report says at its top what changed, why, when and by whom, and both versions are kept (42 CFR 493.1291(k)). An addendum adds information that does not change the diagnosis, such as a late stain, as its own signed section below the original. Both are sent again through the outbox (REPORT-022).
  Done when tests confirm the original stays immutable, the amendment chain renders, and an addendum leaves the diagnosis and its signature untouched.
  Refs kit Flow 19.
  Amending a signed clinical report with a reason is part of REPORT-024 and REPORT-025 ([ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign). Addenda and sending again through an outbox stay in this idea.
  Size: M.

- [ ] REPORT-011 · Idea: "No tumor seen" variant
  For cases with no flagged area that went through a systematic scan.
  Done when tests require coverage above the lab threshold before this variant can be signed.
  Size: S.

- [ ] REPORT-012 · Idea: Report attachments
  Review CSV, measurement list and selected snapshots attached to the report.
  Done when tests confirm attachments are generated and stored with the report.
  Size: M.

- [ ] REPORT-013 · Idea: Report delivery hook
  Signed reports are published through the LIS adapter interface (CASES-010) and available as FHIR DiagnosticReport.
  Done when a contract test validates the FHIR resource.
  Size: M.

- [ ] REPORT-014 · Idea: Full report view
  The doctor can read the whole report as pages before signing, see which required elements are filled and which are waiting, choose which optional sections to include and, in a draft, see where each value came from. From there they can sign, see the PDF, print and share it, and after signing start an amendment.
  Done when component tests cover a draft with waiting elements, a draft ready to sign, a signed and an amended report, pagination keeps a section title with its first line, axe passes, and E2E signs from this view.
  Depends on REPORT-001, REPORT-002, REPORT-009. Refs mock 15, kit W37, kit Sign-out report, [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md).
  Size: L.

- [ ] REPORT-015 · Idea: PDF preview, print and share
  The doctor sees the PDF exactly as it is stored, can print it and download it, and can share it according to its state. A draft only goes to a colleague for a read. A signed report goes to the requesting clinician automatically and can join a tumor board pack (HOME-009), go out as a secure expiring link that needs sign-in (IAM-010), or go to another laboratory. Release to a patient portal after the hospital's delay is shown but waits for a portal integration. Every share is audited.
  Done when E2E shares a signed report each way, a permission test refuses sharing a draft outside the department, audit entries exist, and printing produces the same A4 pages as the PDF.
  Depends on REPORT-009, IAM-010, HOME-009. Refs mock 15, kit W38, [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md).
  Size: L.

- [ ] REPORT-016 · Idea: Tumour cell content for molecular testing
  For cellularity cases the report gives the block and slide, the field assessed (outlined for macrodissection), the share of nucleated cells that are tumour cells with its likely range, whether it clears the assay minimum set by the lab, the cells counted, the unsure cells the pathologist checked, cells changed by learning and a macrodissection note, following the CAP Molecular Oncology Committee recommendations as confirmed in REPORT-000.
  Done when tests fill the section from seeded REVIEW-017 data, the result is computed against the lab's minimum including the "could be either side" case, and the values match the review panel.
  Depends on REVIEW-017, REPORT-002, SET-011. Refs mock 15 cell case, [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md).
  Size: M.

- [ ] REPORT-017 · Idea: HL7 v2 and IHE APSR output
  Signed and amended reports also leave as HL7 v2.5 with the synoptic values as coded observations (the NAACCR Volume V style CAP checklists use) and as an IHE APSR document on HL7 CDA R2 with its diagnostic conclusion section, through the adapter interface (CASES-008).
  Done when contract tests validate the CDA against the APSR templates and the HL7 message with a parser, for a signed and an amended report.
  Depends on REPORT-013, CASES-008. Refs [ADR 0022](adr/0022-sign-out-report-standards-and-pdf-preview.md).
  Size: M.


- [ ] REPORT-018 · Idea: Undo window before delivery
  Signing locks the report version and starts a grace period, set by the lab (default 10 s), before the report goes to the outbox. Unsigning inside it returns the report to draft and is audited. After it only an amendment changes the report.
  Done when API tests with a fake clock cover unsigning inside and outside the window, and a test proves nothing reaches the outbox before the window ends.
  Depends on REPORT-008, REPORT-022. Refs kit W61, kit Flow 16, [ADR 0023](adr/0023-gap-review-backend-first.md).
  Size: M.

- [x] REPORT-019 · Co-sign of a clinical report
  A member without the right for the case sends the report for co-sign. The primary on the Sign out step is "Send for co-sign", with a type-to-find "Who co-signs" field listing only members whose right covers the case, each with "Can sign out" under the name, and the hint names who can sign. Sending records the request, and the step shows who has it and since when. The co-signer opens it from My work and reads the report as a flow page with a column for the sender's value and one for their own, the AI's value dim where one exists, and the values they change highlighted. They either return it with a note of 10 to 300 characters, which the sender sees with the changes, or co-sign and sign it out with the signing of REPORT-008. The signed report then names both, as in "Reported by Tomáš Beneš, verified and signed by Lenka Malá" ([ADR 0096](adr/0096-researcher-and-reviewer-with-admin-rights.md) (researcher and reviewer with admin rights), [ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Done when API tests cover sending to a member with the right, a refused co-signer without it, a return with a note at the length limits, sending again after a return, the changes between the two versions and co-signing that names both people, the audit entries are checked, and E2E sends, returns and co-signs.
  Depends on REPORT-008, NOTIF-001. Refs mock: creport/cosign, mock: creport/sent, mock: cosign/review, mock: cosign/returned, kit W55, doc 44.
  Size: L.

- [ ] REPORT-020 · Idea: Free-text templates and phrases
  Templates for specimens without a synoptic protocol: sections and required items, enabled per specimen type. A phrase library per lab and per person expands short codes into text. Measurements insert with their source, as in synoptic reports. The sign-out gate refuses a report with an empty required item.
  Done when unit tests cover expansion, required items and measurement sources, and API tests cover the phrase libraries' permissions.
  Depends on REPORT-002. Refs kit W72.
  Size: M.

- [ ] REPORT-021 · Idea: Report editing lease
  Only the assignee, or the supervisor during review, edits the calls and the report draft. Editing takes a lease that expires after 10 idle minutes. Anyone else reads, measures and comments. A take-over request reaches the lease holder, who can accept or refuse, and an expired lease can be taken.
  Done when API tests with two users cover the lease, a refused write, a take-over and expiry with a fake clock.
  Depends on REPORT-001, COLLAB-007. Refs kit W66, [ADR 0023](adr/0023-gap-review-backend-first.md).
  Size: M.

- [ ] REPORT-022 · Idea: Delivery outbox
  Signed reports, amendments, addenda and their messages leave through an outbox with states waiting, sent, delivered and rejected. Delivery retries with backoff and keeps the order per case. Sign-out succeeds while the LIS is down, and the queue drains when it is back. A rejected message keeps the receiver's error and can be retried after a fix, or answered with an amendment.
  Done when tests cover retry, ordering, a receiver that is down for an hour, a rejection and a retry after the fix, with the file-drop adapter.
  Depends on REPORT-013, CASES-008. Refs kit W67, kit W70, kit Flow 30.
  Size: M.

- [ ] REPORT-023 · Idea: Code mappings for outgoing reports
  Each tenant keeps a versioned mapping from report values to the codes its receivers need (HL7 tables, SNOMED CT, ICD-O-3). A value without a mapping stops that message with an error that names the value. Administrators edit the mappings and every change is audited.
  Done when tests cover a mapped value, an unmapped value that stops the message and names it, and a mapping change that lets a retry through.
  Depends on REPORT-017, REPORT-022.
  Size: M.

- [x] REPORT-024 · Clinical report model and API
  One clinical report per case in a project in Clinical privacy mode, never in a de-identified one. It pins a version of the project's clinical report template, whose steps it follows: the built-in sentinel node report has Findings, Staging, Report text and Sign out, and the lymph node excision report has no Staging. The report holds the specimen, the deposits, the confirmed category, nodes positive of examined, extranodal extension, the final diagnosis, the microscopic description and a comment. A deposit has its slide, the object ID it comes from or a hand measurement, its size in millimetres above 0 and an optional note. The largest deposit sets the suggested category through the staging function of [ADR 0086](adr/0086-node-staging-rules.md), nodes positive counts the nodes with at least one deposit, and a category that contradicts the largest size needs an explicit confirmation. The suggested pN is derived. The API returns the read-only findings drawn from the decisions and measurements on the case's slides and the blockers to sign-out. The states are draft, sent for co-sign, returned, signed and amended, and amending a signed report needs a reason of 10 to 300 characters and keeps the earlier version readable. Text fields are classed `phi`, and every change is audited ([ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Done when API tests cover the lifecycle, a template without staging, adding a deposit from an object and by hand, a refused size of 0, removing a deposit, the largest deposit setting the category, a contradicting category with and without confirmation, nodes positive with two deposits in one node, each blocker, an amendment that keeps the earlier version, a refused report in a de-identified project, isolation and the audit entries.
  Depends on PROJ-002, PROJ-009, REVIEW-003, GUIDE-001. Refs mock: creport, doc 44.
  Size: L.

- [x] REPORT-025 · Clinical report flow page
  The clinical report of a case as a flow page with the steps of its template and the shared stepper, where every visited step can be clicked. It opens from the review top bar's "Open report" in a clinical project and from the case's row. Findings shows the facts with an "Open on the slide" link each and the specimen field. Staging lists the deposits with "Add a deposit", which picks an object from the case's slides with type-to-find or takes a hand measurement, removes a row with an Undo, marks the largest "Largest, sets the category" and asks to confirm a category that contradicts it. Report text has its fields, "From the slide" chips that insert a measurement with its source, the standards line and a live A4 preview. Sign out lists every value with a Change link, then REPORT-008 or REPORT-019. A signed report shows its pages, Download PDF and Amend, which opens the small Amend with a reason modal ([ADR 0134](adr/0134-clinical-report-per-case-with-sign-out-and-co-sign.md), clinical report per case with sign-out and co-sign).
  Done when component tests cover each step, a template without Staging, adding and removing a deposit with Undo, the contradiction confirmation, the blockers list with its Go to links and the amended state, axe passes, and E2E fills a report from Findings to Sign out.
  Depends on REPORT-024, DS-022. Refs mock: creport/findings, mock: creport/staging, mock: creport/deposits, mock: creport/depadd, mock: creport/deprm, mock: creport/dephand, mock: creport/contra, mock: creport/text, mock: creport/nostaging, mock: creport/amended, mock: creport/amend, kit: clinical report, doc 44.
  Size: L.

---


## 37 BOARD · Status board, tickets and lab work

Idea for consideration since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Every task here starts with `Idea:` and keeps its ID.

A page of its own next to the worklist ([ADR 0021](adr/0021-chosen-home-worklist-status-board-and-account-menu.md)). Cases are tickets, and the lab work hanging off them (recuts, IHC stains, rescans, second opinions) are sub-tasks with their own owner, so hand-offs between pathologists and with the lab are visible. Layout follows the current prototype (mock 3, kit Status board page, kit W16 and W34).

- [ ] BOARD-000 · Idea: Research check
  Board and drag-and-drop libraries, ticket workflow models, and how LIS systems expose lab orders such as recuts, stains and rescans.
  Done when an ADR records the ticket and sub-task model and the library choice.
  Size: S.

- [ ] BOARD-001 · Idea: Ticket and lab task model and API
  A case ticket carries the case's workflow status, priority, due time, service, assignee, watchers and links (earlier cases, tumor boards). Lab tasks hang off a case with a type (recut, IHC stain, rescan, second opinion), block, notes, owner or team, status (requested, in progress, ready to scan, done) and due time. Every change is an event in the ticket's history.
  Done when API tests cover the lifecycle of tickets and lab tasks, tenant isolation and audit entries.
  Depends on CASES-001, BOARD-000.
  Size: M.

- [ ] BOARD-002 · Idea: Case workflow status
  Status is derived where it can be (waiting for AI from the jobs, waiting on others from open lab tasks or second opinions, report drafted from the report) and moved by people where it cannot, within allowed transitions. Signed is reached only by signing out the case (REPORT-008).
  Done when unit tests cover each derivation and every allowed and refused transition.
  Depends on BOARD-001, REPORT-001, AIP-010, CASES-012.
  Size: M.

- [ ] BOARD-003 · Idea: Board page
  Case tickets by workflow status, with today's signed cases as a count, reached from the sidebar next to the worklist. Each card identifies the case and patient and shows priority, specimen, service, lab work done of total, comments, due time (due today stands out) and assignee. A work-in-progress limit set by the lab warns when a status is over it.
  Done when component tests cover cards, the limit warning and empty statuses with seeded data, the board stays smooth with 500 tickets, and axe passes.
  Depends on BOARD-002, WL-002.
  Size: L.

- [ ] BOARD-004 · Idea: Scopes, filters and search
  Scopes for the whole department, only my tickets and the histology lab. Quick filters for STAT, due today, unassigned and waiting on the lab, a filter by person and a search. The state is kept in the URL.
  Done when component tests cover combined filters and E2E restores a filtered board from its URL.
  Size: M.

- [ ] BOARD-005 · Idea: Group by person
  The board can group tickets into one lane per assignee, with unassigned tickets in their own lane last.
  Done when component tests cover grouping with unassigned and empty lanes.
  Size: S.

- [ ] BOARD-006 · Idea: Ticket details
  Opening a ticket shows, without leaving the board, its status with the allowed moves, a way to open the case and to request lab work, the AI summary, clinical note, lab work with owners and status, linked items, the activity with comments (mentions through COLLAB-006) and history, and the fields: assignee, requesting clinician, priority, due with time left, time in the current status, service, watchers, created and updated. Closing it keeps the board's scroll, filters and selection.
  Done when component tests cover each part, E2E changes a status from the ticket, and keyboard users can open, read and close a ticket.
  Depends on BOARD-002, COLLAB-002.
  Size: L.

- [ ] BOARD-007 · Idea: Reassigning
  Anyone can hand off their own ticket or take an unassigned one, and lab leads can move anyone's. The picker shows each person's open cases, specialty and availability (IAM-015). People who are away are not selectable and their back-up is named. It suggests the consultant with the fewest open cases and a matching specialty and never suggests a resident alone. A reason is optional and goes into the history. Both people are notified, a ticket can go back to the unassigned pool, "assign to me" is one action, and a reassignment can be undone right after.
  Done when unit tests cover the suggestion, permission tests cover who may move what, and E2E reassigns with audit, history and notifications.
  Depends on BOARD-001, IAM-015, NOTIF-001.
  Size: L.

- [ ] BOARD-008 · Idea: Request lab work
  From a ticket or a case, request a recut, an IHC stain, a rescan or a second opinion, with the block, notes and who does it. A second opinion goes through COLLAB-008.
  Done when E2E requests a recut that appears on the histology lab's board and on the case.
  Depends on BOARD-001, COLLAB-008.
  Size: M.

- [ ] BOARD-009 · Idea: Histology lab view
  Lab tasks by requested, in progress, ready to scan and done today, for technicians to update. Each task links to its case ticket, and pathologists see the change on the ticket and in the worklist preview.
  Done when E2E has a technician move a task and the pathologist sees the new status.
  Depends on BOARD-004, BOARD-008.
  Size: M.

- [ ] BOARD-010 · Idea: Moving tickets
  Tickets move between statuses by drag and drop or by keyboard. Only allowed moves are accepted, and a move to signed is refused with a pointer to sign-out. Every move is audited.
  Done when E2E moves a ticket by pointer and by keyboard, and a refused move leaves the ticket where it was.
  Depends on BOARD-002, BOARD-003.
  Size: M.

- [ ] BOARD-011 · Idea: Realtime board
  Changes by others appear without a reload.
  Done when E2E with two sessions shows a move, a reassignment and a new lab task within 2 s.
  Depends on COLLAB-001.
  Size: M.

- [ ] BOARD-012 · Idea: Lab orders from the LIS
  Stains and recuts that the LIS already tracks are read through the adapter rather than kept as a second copy.
  Done when a contract test maps a lab order from the file-drop adapter to a lab task and back.
  Depends on CASES-008.
  Size: M.


- [ ] BOARD-013 · Idea: Lab work from the case, with a spot
  A lab request made while reading carries the spot on the slide (slide, position and zoom) for the lab, and a choice to keep the case in review or put it on hold, which moves it to waiting on others. When the stained or rescanned slide arrives it is linked to the request and marked new in the case.
  Done when API tests cover the spot, both choices, and the new slide linked to its request.
  Depends on BOARD-008, CASES-012. Refs kit W54, kit Flow 13.
  Size: M.

---

## 38 TEAM · Team, capacity, absences and hand-over

Idea for consideration since [ADR 0053](adr/0053-ai-results-review-direction.md), apart from TEAM-007 (Team, the researcher's workload view), which round 6 of the POC mock brought back and which depends on no idea. Every other task here starts with `Idea:` and keeps its ID.

How a lead controls who works on what: absences and back-ups, each person's capacity, moving many cases at once and handing work over. Backend first ([ADR 0023](adr/0023-gap-review-backend-first.md)). The Team page with its People, Capacity and Rota views (kit W45 to W48) gets its UI tasks when the prototype settles.

- [ ] TEAM-000 · Idea: Research check
  How hospitals keep rotas (iCalendar feeds, HR exports, CSV) and how scheduling products model capacity and absence.
  Done when an ADR records the absence and capacity model and the rota import format.
  Size: S.

- [ ] TEAM-001 · Idea: Absence model and API
  An absence has a person, dates, a kind (leave, sickness, course, tumor board, on call), a back-up and a source (entered here or imported). On its days the person's availability turns away by itself (IAM-015), except for kinds that only reduce capacity, such as a tumor board or on call. Absences are entered by the person or a lead.
  Done when API tests cover each kind, the availability it produces on its days with a fake clock, and who may enter absences for whom.
  Depends on IAM-015, TEAM-000. Refs kit W47, kit Flow 22.
  Size: M.

- [ ] TEAM-002 · Idea: Rota import
  The hospital's rota is read on a schedule from the format TEAM-000 chooses. Imports are idempotent, entries keep their source, and entries made here are never overwritten.
  Done when tests import the same rota twice without duplicates, update a changed entry and keep a manual one.
  Depends on TEAM-001.
  Size: M.

- [ ] TEAM-003 · Idea: Capacity and booked reading time
  Each person has a capacity per working day, reduced by absences and blocks. Booked reading time per day is the sum of the reading-time estimates (WL-010) of their open cases by due day. The API returns capacity, booked time and overflow per person and day.
  Done when unit tests cover capacity with absences and blocks, and an API test returns the overflow for a seeded week.
  Depends on TEAM-001, WL-010. Refs kit W46.
  Size: M.

- [ ] TEAM-004 · Idea: Absence hand-over
  Creating an absence lists the person's cases due while they are away. Each can stay, go to the back-up or go back to the pool, and the choice is applied on the first day of the absence. Everyone involved is notified.
  Done when API tests with a fake clock apply each choice on the start day and send the notifications.
  Depends on TEAM-001, BOARD-007, NOTIF-001.
  Size: M.

- [ ] TEAM-005 · Idea: Bulk reassign
  Move many cases in one request. Each case gets a suggested person by room and folders, the lead can override any of them, and an optional reason applies to all. The move is all or nothing, it is audited per case, and notifications are batched per person.
  Done when API tests cover a full move, a refused move that leaves every case where it was, the per-case audit entries and one notification per person.
  Depends on BOARD-007, TEAM-003. Refs kit W46, kit Flow 23.
  Reassigning one reviewer's slides in a review task is part of TEAM-007 (Team, the researcher's workload view) and TASK-007 (nudge, reassign and change a task). Moving many cases at once stays in this idea.
  Size: M.

- [ ] TEAM-006 · Idea: Team directory API
  People with role, folders, availability, open cases against capacity, back-up and last activity. Leads and administrators see everything, other staff see names, roles, folders and availability only, and outside consultants see nothing.
  Done when API tests cover each role's view and tenant isolation.
  Depends on IAM-016, TEAM-003. Refs kit W45.
  Who is reviewing what, with progress and last activity per reviewer, is part of TEAM-007 (Team, the researcher's workload view). Capacity, folders and back-ups stay in this idea.
  Size: M.

- [x] TEAM-007 · Team, the researcher's workload view
  Team, under Workspace in the sidebar, shows researchers who is reviewing what. Invites and roles stay in the admin page. It has one block per open task with the result set, the due date and "overdue by 1 day" in the bad colour once it has passed, and a row per reviewer with avatar and name, a progress bar with "7 of 12", the last activity and a status word: on track, behind (fewer slides done than the share due by today), not started, away until a date (ADAPT-009) or done. The researcher's own reviewing shows with "(you)". Nudge opens the small Nudge modal with a message filled in, and the row then says "nudged just now". Reassign opens the small Reassign modal with who takes over and what moves, and warns when slides with decisions would move. Both show an Undo. "Nudge all behind" asks to confirm inside the button. The Project and Reviewer filters work, and a Done tab lists the signed-off tasks with their sign-off dates and a link to each report. The API extends the Assigned by me query of [ADR 0082](adr/0082-my-work-query-api.md) (My work query API) with the last activity and the status word. This task takes over the parts of TEAM-005 (bulk reassign) and TEAM-006 (team directory API) that a research lab needs.
  Done when API tests compute each status word with a fake clock, including behind and overdue, component tests cover each status, the filters, the Done tab, both modals with the partial progress warning, Undo and the confirm of Nudge all behind, axe passes, and E2E nudges and reassigns from Team.
  Depends on TASK-007, WL-018, DS-022. Refs mock: team/open, mock: team/done, mock: team/nudge, mock: team/reassign, mock: team/sent, mock: team/overdue, mock: team/away, mock: team/partial, kit: Team, doc 44.
  Size: L.

---

## 39 TB · Tumor boards

Idea for consideration since [ADR 0053](adr/0053-ai-results-review-direction.md). Not planned. Every task here starts with `Idea:` and keeps its ID.

Preparing a multidisciplinary tumor board, presenting at it and bringing its outcome back into the case. Backend first ([ADR 0023](adr/0023-gap-review-backend-first.md)). The session and present-mode screens (kit W58, W59) get their UI tasks when the prototype settles.

- [ ] TB-000 · Idea: Research check
  How tumor board software prepares sessions, what the board records, and how outcomes reach the clinician.
  Done when an ADR records the session model.
  Size: S.

- [ ] TB-001 · Idea: Session model and API
  A session has a board (for example breast), a date and time, a place and a video link, members, and an ordered list of cases, each with the clinician's question, a presenter and whether it is prepared. A case is added from the case or from the session.
  Done when API tests cover sessions, ordering, adding and removing cases, permissions and tenant isolation.
  Depends on TB-000, CASES-001. Refs kit W58, kit Flow 17.
  Size: M.

- [ ] TB-002 · Idea: Pinned views and talking points
  Each case in a session holds pinned views (slide, camera and layers) and talking points for the presenter only.
  Done when API tests cover pinning, reordering and that talking points are visible only to the presenter.
  Depends on TB-001.
  Size: M.

- [ ] TB-003 · Idea: Outcome
  The board's outcome is written per case during the session, saved to the case history, audited and optionally sent to the requesting clinician.
  Done when API tests cover recording, the case history entry, the audit entry and sending.
  Depends on TB-001, NOTIF-001. Refs kit W59.
  Size: M.

- [ ] TB-004 · Idea: Handout pack
  A PDF for the session with each case's report and pinned views, with patients shown by initials when the session asks for it.
  Done when a golden PDF test checks a pack in both identity modes.
  Depends on TB-002, REPORT-009.
  Size: M.

## 53 PROTO · Prototype in React

The approved prototype moves from the two HTML artifacts into `apps/web` and `packages/ui`, so that the design is changed in one place, as React components over fake data ([ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md)). Speed comes first. The epic builds a rough copy of every kit component (PROTO-011) and every mock screen, so the owner can click through the whole design and change it early. Rough means the right names, props, layout, tokens and clicks, without the production tests. The DS and SHELL tasks then harden each component and the feature UI tasks wire each screen to the API and remove its fake data, so nothing is built twice. The setup tasks PROTO-000 and PROTO-002 can start now. PROTO-001 froze round 6 of the redesign in [docs/design/](design/README.md) on 2026-11-01, and everything that copies the design starts from those frozen copies. The owner allows copying markup, styles, text and fake data from the two prototype artifacts into this repository. That permission covers the kit and the mock only, and the rule against copying POC code still stands. The screen groups below follow the PROTO-001 inventory ([docs/design/prototype-inventory.md](design/prototype-inventory.md)), where every one of the mock's 40 screens sits in exactly one screen task.

- [x] PROTO-000 · Research check for the fake data layer
  Re-checks Orval's MSW mock output (version, its faker dependency and how it sits next to the `react-query` client in `packages/api-client/orval.config.ts`), MSW in the Vite dev server and in Storybook, and how one screen's fake data is switched off once its API is wired. Confirms or revises [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md).
  Done when an ADR records the fake data approach and a spike serves one generated handler in the dev server.
  Refs STACK-012, [ADR 0017](adr/0017-orval-api-client.md).

- [x] PROTO-001 · Freeze the redesigned prototype
  The owner finished round 6 of the redesign on 2026-11-01 and asked for the port to start. The agent records each artifact's version id, copies both artifacts into `docs/design/` (the owner chose this on 2026-11-01), and writes `docs/design/prototype-inventory.md`. The inventory lists every screen and scene of the mock and every page of the kit. Each row names the PROTO task that assembles it, the DS, SHELL or feature UI task that owns it and the API operations it reads, or "no API yet". A kit component with no DS task gets one in the same change.
  Done when the inventory covers every mock screen and kit page and the PROTO screen tasks match it. The owner reviews the inventory together with each screen group, as decision 15a in [decisions.md](decisions.md) (the owner's review of each ported screen group) says, so the owner's confirmation does not hold this task.
  Refs [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md), kit, mock.

- [x] PROTO-002 · Fake data layer for the app and the catalogue
  React 19 with the compiler ([ADR 0016](adr/0016-react-19-spa-compiler-strictmode.md)), TanStack Router with the route list of SHELL-001 (routes and code splitting) without its bundle budget ([ADR 0048](adr/0048-routing.md)), TanStack Query ([ADR 0049](adr/0049-server-state-and-data-fetching.md)) and a prototype index page in the dev build that links to every screen and scene. MSW answers the app's API calls in `pnpm dev` and in Storybook. Handlers for operations the API has come from Orval's mock output against `openapi.json`, so their fake data has the real types. Screens with no API yet use draft hooks in `packages/api-client` named as Orval will name the planned operation, each with a Zod schema for its response and an MSW handler on the planned URL, and the feature task deletes the draft once the route ships and the client is regenerated, so no screen import changes ([ADR 0135](adr/0135-fake-data-through-the-api-client-with-msw.md), fake data through the API client). One scenario seed holds the mock's people, projects, slides and object IDs (such as `P07/S26-04812/A1/T2·C145`) so every screen tells the same story, and none of it is real patient data. The seed starts from the current mock and is refreshed from the frozen one in PROTO-001. A badge marks every screen that still shows fake data, and builds for staging and production contain no handlers.
  Done when unit tests cover the handler switch and the scenario seed, a Playwright test opens one screen on fake data and one on the local API, and a build test confirms the production bundle holds no MSW code.
  Depends on PROTO-000.

- [x] PROTO-003 · Home, My work and the shell over fake data
  The global top bar, the sidebar, the account menu, the launchpad home with the first-week checklist, the To review, Assigned by me and All slides tabs of My work with Anna's adjudication entry, the bell and the command palette. Wired to the API later by HOME-002 (launchpad home), ONB-006 (getting-started checklist), WL-005 (To review tab), WL-018 (Assigned by me tab), WL-019 (All slides tab), NOTIF-002 (the bell), CMD-002 (command palette), SHELL-002 (global top bar and sidebar) and SHELL-012 (account menu).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-002, PROTO-011. Refs mock: home, mock: worklist, mock: notifs, mock: palette.

- [x] PROTO-004 · Project page, new project and upload over fake data
  The project page with its Slides, Review tasks and Settings tabs, the result sets of a slide, the Add a class modal and the import failure, New project and New case, the upload flow page with its Files, Check and Upload steps, the drop, the link, the remote source, the viewer and the automatic imports with their issue scenes, and the "What files work" help. Wired later by PROJ-006 (project page), PROJ-007 (new project and new case), PROJ-008 (project settings), PROJ-009 (Can sign out, a project right in clinical projects), CASES-002 (case creation UI), INGEST-021 (upload wizard with slides and results), INGEST-022 (per-file problems in the Check step), INGEST-024 (upload progress with steps per slide), INGEST-025 (import slides from a link), RSET-006 (add a result set from the viewer), RSET-010 (help drawer "What files work?"), REMOTE-001 (read in place from a connected source) and REMOTE-002 (webhook in per project).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: project, mock: newcase, mock: upload, mock: formats.

- [x] PROTO-005 · Model runs and jobs over fake data
  The Run a model window, 560 px with a row per slide, the jobs tray and the job window with steps per slide. Wired later by JOBS-002 (Run a model window), JOBS-003 (jobs tray) and JOBS-004 (job window with steps per slide).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: runmodel, mock: job.

- [x] PROTO-006 · New review task over fake data
  The New review task flow page with its five steps, Slides, Reviewers, What to check, How it runs and Send. It covers the slides and result set with the Add slides modal, reviewers with type-to-find, the scope and split, the decision question in each of the four decision styles with the Counts as line and the Preview the question modal, the display defaults with a lock and its reason, the opinion form, blinding, the due date, the study template, the Send step that sums the task up with a Change link on each row, and the flow's five issue scenes. Wired later by TASK-005 (New review task stepper), TASK-009 (study template in a new review task), GUIDE-015 (decision styles with the raw answer and Counts as) and TASK-011 (display defaults, locks and presets).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: task.

- [x] PROTO-007 · Guided review, the Slide done card and the next slide over fake data
  The shared review top bar, guided review with the Review, Comments and Display tabs in its right column, the decision card in each of the four decision styles, disagree reasons and notes, the floating cells panel with its crops, decision dots and Agree with the rest, comments as one thread per object ID with replies and the @ picker, the Display tab with a locked setting and a preset switch, the Slide done card with the opinion questions and submit gating, the next slide screen after a submit, and guided review's issue scenes. The Slide done card and the full viewer's Opinion tab replaced the old opinion screen. The slide canvas is a static image of the mock's slide until the viewer tasks put Viv there. Wired later by SHELL-003 (slide top bar), GUIDE-002 (guided review), GUIDE-003 (disagree reasons and optional fixes), GUIDE-007 (Slide done card with the opinion form), GUIDE-008 (How this works), GUIDE-010 (notes on decisions), GUIDE-015 (decision styles with the raw answer and Counts as), TASK-008 (submit a slide review), REVIEW-007 (cells gallery in the zone view), VIZ-007 (Display panel), COLLAB-005 (Comments tab), COLLAB-006 (mentions) and CASES-020 (next slide in a task).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: guided, mock: next, mock: gallery, mock: comments.

- [x] PROTO-008 · Disagreements, sign-off and the evaluation report over fake data
  The disagreement queue with row selection and the Send to an adjudicator modal, the adjudicator view with Reviewer A and Reviewer B, the queue's issue scenes, sign-off as a one-column small modal with its blockers, SSO failure and amendment, and the evaluation report as its pages with Arrange, the PDF preview and its issue scenes. Wired later by ADJ-002 (disagreement queue), ADJ-003 (adjudicator view), ADJ-004 (sign-off as a soft lock), ADJ-005 (changes after sign-off), ADJ-007 (queue decisions in the task's style and leaving open), ADJ-008 (send to an adjudicator), EVAL-002 (evaluation report page), EVAL-008 (report from template blocks), EVAL-009 (arrange one report) and EVAL-010 (PDF preview).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: disagree, mock: signoff, mock: evaluation.

- [x] PROTO-009 · Admin, sign-in, sign-up, invite and first-run setup over fake data
  The admin page with its sections, the report templates with New template and the template editor, the Invite people modal, the sign-in screens with single sign-on, a link, a passkey, the lock after inactivity, an expired session and no access, sign-up with the email confirmation, the invite landing and first-run setup. Connect a model inside Admin is PROTO-015, and the issue states index is PROTO-017. Wired later by ADMIN-001 (admin page shell), ADMIN-002 (overview), ADMIN-003 (people and roles), ADMIN-004 (projects), ADMIN-005 (AI models), ADMIN-006 (storage, sources, API and webhooks), ADMIN-007 (audit log and security), ADMIN-008 (report templates), ONB-001 (sign-in screens), ONB-002 (sign-up and email confirmation), ONB-003 (invite landing), ONB-004 (first-run setup), IAM-021 (lock screen that returns to the same view) and IAM-023 (sign in and unlock with a passkey).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: admin, mock: signin, mock: signup, mock: invite, mock: setup.

- [x] PROTO-010 · Make the React app the design source
  Applies the consequences of [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md): the design source sentence in `AGENTS.md`, the two artifact bullets at the top of this file, the "Design sources" section of `docs/project/overview.md` and the "How to use" rule that UI tasks wait for screens to settle now point at the app and its Storybook, and the artifacts are described as frozen history.
  Done when every PROTO screen task is ticked, the owner has accepted [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md), and a docs check finds no remaining reference that calls the artifacts the design source.
  Depends on PROTO-003, PROTO-004, PROTO-005, PROTO-006, PROTO-007, PROTO-008, PROTO-009, PROTO-011, PROTO-012, PROTO-013, PROTO-014, PROTO-015, PROTO-016, PROTO-017, PROTO-018, PROTO-019.
  Size: S.

- [x] PROTO-011 · Every kit component in rough form
  Every component and pattern page of the frozen kit in `packages/ui`, with the kit's tokens as CSS variables in `packages/tokens` and a Storybook story for each state the kit shows, built with shadcn/ui on Base UI and Tailwind CSS v4 ([ADR 0130](adr/0130-shadcn-ui-on-base-ui-with-tailwind-v4.md)) wherever a shadcn component fits. The PROTO-001 inventory marks which kit pages carry components: UI kit (tags, icons and type), Design system, decision styles, Display panel, submit and Slide done, Team, clinical report and sign-out, study templates, small modals and flow pages, error and issue states, and the flow map. The prose pages, the decision log, the roadmap and the galleries of mock stills stay in the frozen kit and are not rebuilt. Each component already has the name and props its DS task keeps, so the DS task adds tests, keyboard behaviour and missing states instead of rewriting it. A Storybook page lays out those pages the way the kit artifact does, so the owner can browse every component in one place.
  Done when every component and pattern page in the PROTO-001 inventory has its stories, a test renders every story without errors in dark and light, and the owner has looked through the catalogue. Axe, visual baselines and interaction tests come with the DS tasks.
  Depends on PROTO-001, DS-000. Refs [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md), kit.

- [x] PROTO-012 · How a review works, the flow map, over fake data
  The flow map in four lanes for the researcher, the reviewer, the adjudicator and the clinical project, with labelled arrows for the hand-offs. Each box opens its screen in the scene the map names, with Back to the map above the frame, and a box whose screen task has not landed yet shows dim. It is the start page of the dev build next to the prototype index of PROTO-002 (fake data layer for the app and the catalogue) and is not shipped, so no feature task wires it. The mock's nine-chapter walkthrough stays in the frozen mock.
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: flowmap.

- [x] PROTO-013 · Team over fake data
  Team, the researcher's workload view, with one block per open task and a row per reviewer with progress, a status word and the due date, Nudge all behind confirmed in the button, the Nudge and Reassign modals with Undo, the Project and Reviewer filters, the Done tab with the reports, Team opened from sign-off, and its three issue scenes. Wired later by TEAM-007 (Team, the researcher's workload view) and TASK-007 (nudge, reassign and change a task).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: team.

- [x] PROTO-014 · Clinical report, sign-out and co-sign over fake data
  The clinical report of a case as a flow page with the steps Findings, Staging, Report text and Sign out, a template without Staging, the deposits with Add a deposit, a removed row with Undo and a category against the size, Sign out with the right and Send for co-sign without it, the sign-out modal with single sign-on and the password fallback, the signed and amended report, the co-signer's side-by-side review with Return and co-sign, and the report's issue scenes. Open report in the review top bar of a clinical project leads here. Wired later by REPORT-024 (clinical report model and API), REPORT-025 (clinical report flow page), REPORT-008 (sign-out of a clinical report), REPORT-019 (co-sign of a clinical report) and PROJ-009 (Can sign out, a project right in clinical projects).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: creport, mock: cosign.

- [x] PROTO-015 · Connect a model over fake data
  The Connect your own model flow page in Admin, with the endpoint and its authentication, the test as the last zone, a passing and a failing test, the classes and who can run it, and The model contract modal. Wired later by JOBS-005 (connect a lab model) and ADMIN-005 (AI models).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: admin/addmodel, mock: admin/addtested, mock: admin/addfail, mock: admin/addmap.

- [x] PROTO-016 · Settings, Shortcuts and Developer mode over fake data
  The settings dialog with its sections and search for zoom, your changes, the Shortcuts section with recording a key, a key already used, a key kept by the browser, a risky single key and What does this key do, the Shortcuts screen that opens the same dialog at Shortcuts, and Developer mode with its sections. Wired later by SET-002 (settings modal shell), SET-003 (Display section), SET-004 (Layout section), SET-005 (AI and confidence section), SET-006 (Navigation and devices section), SET-007 (Shortcuts section), SET-008 (Notifications section), SET-009 (Privacy and session section), SET-010 (Account section), CMD-003 (`?` opens Shortcuts in Settings), CMD-004 (key conflict check), CMD-006 (rebinding UI), LAB-001 (developer drawer), LAB-002 (performance HUD), LAB-004 (pan sweep benchmark and export) and LAB-005 (debug handle).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: settings, mock: shortcuts, mock: developer.

- [x] PROTO-017 · Issue states index over fake data
  The Issue states screen, an index of every issue state grouped by flow, each with a button that opens it in its own flow. The states themselves are built by the task of the screen they live on, so a button whose screen task has not landed yet shows dim. Wired later by SHELL-010 (error and issue states in every flow).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: states.

- [x] PROTO-018 · Full viewer with Objects, Display and Visualize over fake data
  The full viewer with the shared review top bar, the side panel's Objects tab listing every object with what the AI says and the question in the task's style, the cells panel, AI still running, tiles loading and not loaded yet, one object at a time with its note, the Display tab with presets and a locked setting, the Visualize views (heatmap, cell density, AI against reviewed, model against model, reviewer against reviewer, swipe and the object table), the Opinion tab with the Slide done card at panel width, and the viewer's issue scenes. The slide canvas is a static image of the mock's slide until the viewer tasks put Viv there. Wired later by SHELL-003 (slide top bar), SHELL-005 (inspector panel with resize and hide), CASE-014 (inspector with Objects, Layers, Comments and Opinion), CASE-005 (AI state: still running), GUIDE-005 (decisions in the full viewer), GUIDE-007 (Slide done card with the opinion form), OBJ-005 (IDs on the slide and in lists), VIEW-041 (how a slide loads), VIZ-001 (result sets in the Display panel), VIZ-002 (how objects draw), VIZ-003 (heatmap, density and confidence maps), VIZ-004 (diff and agreement), VIZ-005 (swipe and side by side), VIZ-006 (object table and stats), VIZ-007 (Display panel) and TASK-011 (display defaults, locks and presets).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: case, mock: findings, mock: layers.

- [x] PROTO-019 · Viewer tools over fake data
  The smart minimap in each of its states, measuring, the annotate workspace with the auto region and its model picker, compare slides with the pane picker, focus mode and the whole-slide peek. The slide canvas is a static image of the mock's slide until the viewer tasks put Viv there. Wired later by NAV-006 (smart minimap state machine), NAV-007 (minimap placement scoring), NAV-008 (minimap content), NAV-010 (whole-slide peek), NAV-011 (travel animation and route line), MEAS-001 (ruler tool), MEAS-003 (measurement list in the inspector), ANN-002 (annotate rail with five families), AISEG-010 (auto region tool), AIP-004 (model tier picker), CMP-001 (split viewer layouts), CMP-004 (pane slide picker) and SHELL-008 (focus mode).
  Done when every scene of these screens in the PROTO-001 inventory opens at its route and from the prototype index on fake data, the mock's clicks between its scenes work, a Playwright smoke test opens every route, and the owner has compared the screens with the frozen mock. Visual baselines, axe and behaviour tests come with the DS, SHELL and feature tasks that harden these screens.
  Depends on PROTO-003, PROTO-011. Refs mock: navigator, mock: measure, mock: annotate, mock: compare, mock: focus, mock: peek.

- [x] PROTO-020 · Annotate task screens over fake data
  The new parts of annotate tasks drawn in the app and its Storybook before they are built, because the frozen mock has none of them. They are the origin marks on objects (`ai`, `ai-edited`, `ai-confirmed` and `human`) with author and history, the AI result toggle, the check state and its progress line, the checked card with "nothing to mark", the owner's sign-off with the open threads warning, the presets and check options in the new task stepper, the blind first switch, the streamed whole-slide run with finished tiles, progress, estimate and cancel, and the calm live update marks for colleagues' changes. They reuse the kit and the mock's annotate workspace, and the slide is the static mock image. Wired later by ANN-031 (annotate task on screen), ANN-032 (check state on AI objects), TASK-005 (new task stepper), TASK-014 (check and sign off a slide), COLLAB-016 (calm live updates), COLLAB-017 (blind first switch) and AINUC-013 (stream a run onto the slide). PILOT-005 (second usability round) tests the screens built from these.
  Done when every part has a Storybook story and opens at a route on fake data, a Playwright smoke test opens every route, and the owner has looked at the screens and their notes are folded in.
  Depends on PROTO-019. Refs [ADR 0237](adr/0237-annotate-tasks-on-one-shared-layer.md), [ADR 0238](adr/0238-check-options-and-presets-on-annotate-tasks.md), [ADR 0129](adr/0129-the-prototype-moves-into-react-as-the-design-source.md), mock: annotate.
- [x] PROTO-022 · The viewers match the frozen mock again
  The owner found on 2026-11-17 that the production viewer no longer looks like the frozen mock in `docs/design/ux-mock` (screens 19 to 29, the full viewer, case at low power, annotate workspace and viewer tools). The mock has a top bar with the task, slide picker and progress, one docked inspector on the right with Objects, Display, Comments and Opinion tabs, and a slim tool rail, with nothing floating over the slide. Production stacks separate floating cards over the slide: a Trackpad hint covering the tool rail, Areas, Result sets and Layers, Measurements, a selection hint bar and a Find nuclei bar. The owner wants the mock back unless an ADR gives a concrete reason for a change. List every place the live, full and annotate viewers differ from the mock, keep a difference only where an accepted ADR or measured result justifies it and name that ADR, and move the rest back to the mock's layout, with the floating cards becoming tabs or sections of the docked inspector and hints shown once inline.
  Done when a result file lists each difference with kept or restored and its reason, the viewer goldens and browser specs are updated to the mock layout, and screenshots of the live and annotate viewers beside the mock scenes are in the result file.
  Size: L.
- [x] PROTO-023 · The live viewer's top bar, tabs and hints match the frozen mock
  PROTO-022 (the viewers match the frozen mock again) docked the live viewer's rail and moved its floating cards into one Objects and Display inspector, and left the rest of the 16 differences in `docs/results/2026-11-17-viewer-mock-parity.md`. The top bar has no slide picker and no "Slide n of m" progress, the inspector has no Comments and Opinion tabs, the select hint bar the mock marks as mock only is still shown, the smart and auto tool chips sit on the slide, the inspector tab resets on reload, and "Hide while panning" does nothing.
  Close each remaining difference against the mock's scenes 19 to 29, keep the inspector tab in the address as ADR 0176 (case view state model) says, and make "Hide while panning" hide the overlays during a pan.
  Done when the parity result file lists no open difference, a browser test finds the picker, the progress, all four inspector tabs and the tab kept across a reload, and the viewer golden images still pass.
  Depends on PROTO-022. Size: M.
- [x] PROTO-024 · The live viewer steps between slides and opens progress, the report and comment targets
  PROTO-023 (the live viewer's top bar, tabs and hints match the frozen mock) left four mock parts unbuilt, named in row 20 of `docs/results/2026-11-17-viewer-mock-parity.md`: Q and E to step to the previous and next slide, the progress popover behind "Slide n of m", "Open report" in clinical projects, and "Go to" on a comment thread that moves the camera to it.
  Build the four as the mock's scenes 19 to 29 show them, with Q and E in the shortcut registry so they can be rebound.
  Done when a browser test steps with Q and E, opens the progress popover, opens the report from a clinical project and moves the camera with Go to on a thread.
  Depends on PROTO-023. Size: S.
- [x] PROTO-025 · Home, My work, the task wizards, upload, jobs and sign-in show real data and real images
  On 2026-11-17 the owner asked that the deployed app never show prototype stand-ins. These screens still draw pictures from `/mock-assets/` through `lookUrl` or `coverTile`, which production does not serve, or read the fake API: `screens/home/home-screen.tsx`, `screens/my-work/parts.tsx`, `screens/my-work/to-review-tab.tsx`, `screens/new-task/parts.tsx`, `screens/upload/parts.tsx`, `screens/upload/upload-page.tsx`, `screens/onboarding/auth-side.tsx`, `screens/jobs/job-window-screen.tsx`, `screens/jobs/run-model-window.tsx`, `screens/admin/connect-model.tsx` and `popout/popout-screen.tsx`. They are listed in `apps/web/test/no-prototype-in-production.test.ts` (no production screen gains prototype pictures, fake data or mock dates).
  Replace each picture with the real slide thumbnail from `GET /api/slides/{id}/thumbnail` through `SlideThumb`, a real overview from the engine, or no picture where none is real, and replace each fake data read with the real API or an honest empty state. Remove each fixed file from the guard's list.
  Done when none of these files is in the guard's list, their unit and browser tests pass, and the deployed Home, My work, wizard and upload screens show only real slide images.
  Size: M.
- [x] PROTO-026 · Project, sign-off, evaluation, disagreements and clinical report screens show real data
  On 2026-11-17 the owner asked that the deployed app never show prototype stand-ins. These screens import `@parfocal/api-client/fake`, `fake-task.ts` or `mock-toast`, draw `/mock-assets/` pictures, or print prototype dates: `screens/project/project-page.tsx`, `screens/sign-off/sign-off-screen.tsx`, `screens/evaluation/evaluation-screen.tsx`, `screens/evaluation/report-pages.tsx`, `screens/disagreements/queue-screen.tsx`, `screens/disagreements/adjudicator-view.tsx`, `screens/annotate-task/new-annotate-task.tsx` and `worklist-live/connect-worklist-live.ts`, listed in `apps/web/test/no-prototype-in-production.test.ts` (no production screen gains prototype pictures, fake data or mock dates). The clinical report screens (`screens/clinical-report/model.ts`, `cosign-screen.tsx`, `report-screen.tsx`) and `screens/search/search-screen.tsx` print fixed dates or names that need a check.
  Read every value from the real API, keep fakes only behind the fake API's own entry, use real dates and people, and show an honest empty state where the API has nothing. Remove each fixed file from the guard's list.
  Done when none of these files is in the guard's list, the clinical report and search screens print no fixed date or name, and their unit and browser tests pass.
  Size: M.
- [x] PROTO-027 · The prototype scene harness is not reachable in the deployed app
  PROTO-025 (main screens show real data and real images) found that `?scene=` still switches production screens into prototype scenes, for example `/projects/$projectId/upload?scene=X` renders the upload mock with its "Mock only" tag and "Jump to the end" button. About 108 route lines read a scene.
  Let scenes run only in the fake API build and Storybook, ignore the `scene` search value in the deployed app, and remove the mock-only controls from production paths. Extend `apps/web/test/no-prototype-in-production.test.ts` (no production screen gains prototype pictures, fake data or mock dates) so a production route that reads a scene fails it.
  Done when a browser test against the production build opens a screen with `?scene=` and sees the real screen, and the guard covers scenes.
  Depends on VIEW-074, PROTO-026. Size: M.
- [x] PROTO-028 · The live viewer's one banner shows what a reviewer must notice, one notice at a time
  The owner answered question 144 in `docs/decisions.md` (where the save, live changes and conflict notices go) with option A and asked for the best version of it. PROTO-023 (the live viewer's top bar, tabs and hints match the frozen mock) put all three in place, but lost edits are only a quiet word that the next save overwrites, the conflict notice claims to be a dialog without taking focus, the colleague marker is never announced, and two notices stack with no order.
  Keep option A. Show one notice at a time in the banner by priority (edit conflict, edits not saved, long offline, a colleague's changes) with a line naming what else waits, keep "not saved" until dismissed, keep a short network blip as a quiet word, announce through live regions without moving focus during drawing, and tell the two outlines apart by more than colour.
  Done when a unit test covers the priority and the two-at-once cases, a Storybook browser test covers the keyboard path through two conflicts and the live regions, the autosave, edit conflict and live layer browser specs pass, and a result file says what changed and why.
  Depends on PROTO-023. Size: S.
- [x] PROTO-029 · The slide stays under the pointer when the live viewer's banner opens or closes
  PROTO-028 (the live viewer's one banner shows one notice at a time) measured in `docs/results/2026-11-18-viewer-notice-banner.md` that the banner sits in the page flow, so the canvas loses 85 px of height when the conflict notice opens and a shape moves 42.5 px on screen. A colleague's changes, edits not saved and a long offline spell can each open the banner in the middle of an outline.
  Keep option A of question 144 in `docs/decisions.md` (the notices sit in the one banner under the top bar) and shift the camera by the height change, or hold the banner until the pointer is up, so that the tissue under the pointer does not move.
  Done when a browser test draws a shape, opens and closes the banner and finds the shape's screen position unchanged within 1 px.
  Depends on PROTO-028. Size: S.
- [x] PROTO-030 · Every dialog closes on an outside click and Settings opens over the current screen
  On 2026-11-18 the owner found that modals do not close on a click outside them, that Settings and some other panels navigate away from the screen you were on though they could open anywhere as an overlay, and that the Settings icon in the navigation looks broken.
  Make every dialog, sheet and small modal in `packages/ui` close on a click outside and on Escape, except where an unsaved form or a running step would be lost, which asks first. Open Settings, and any other panel that only shows settings or help, as an overlay over the current screen with its section kept in the address so a link and a reload still land on it, and closing returns to the same view with the camera unchanged. Redraw the Settings icon in the navigation so it reads cleanly at its size.
  Done when a Storybook browser test closes each dialog kind by an outside click and by Escape, a browser test opens Settings from the live viewer and from Home and closes it back to the same screen and camera, and a screenshot of the navigation compares by number against the new baseline.
  Depends on PROTO-029. Size: M.
- [x] PROTO-031 · Every Settings row draws, explains and previews what it really does
  On 2026-11-18 the owner found that the option drawings in Settings, Layout (Home, Tools, Side panel width, Panel while moving and Minimap) are unclear and badly drawn, that the Frequency choice of Confidence wording shows "Example: Tumor 72%" like Numbers does, that the Dead zone slider ends at 50% halfway along its track, that the navigation "Try it" preview does not follow the real settings, that the Display tab lacks settings it was meant to have, and that the "Hides while panning" choice of Panel while moving does nothing.
  Redraw each Layout option drawing so it shows the one thing that changes, at a size and contrast that reads. Make each Confidence wording choice show its own real example. Make each slider's track span its real range. Drive the Try it preview from the same camera code and settings as the viewer. Make Hides while panning hide the side panel during a pan and bring it back after. List the display settings the design and ADRs promise, add the missing ones to the Display tab, and record any that need an owner choice in `docs/decisions.md`.
  Done when unit tests cover the wording examples and slider ranges, a browser test changes speed, dead zone, invert and camera feel and sees the Try it preview follow, a browser test pans with Hides while panning on and sees the side panel hidden and back, and Storybook screenshots of the Layout and Display sections compare by number against new baselines.
  Depends on PROTO-029. Size: M.
- [x] PROTO-032 · Tool hint bars close, show once and can be found again in Help
  On 2026-11-18 the owner found that tool hint bars, such as the Rectangle bar and the Smart select bar, stay on the slide with no way to close them, and that the Smart select bar prints the raw engine message "The inference engine has not been started".
  Give every tool hint bar a close button and a key, show each one once per person until closed, keep the tool's state chips that change behaviour (such as hover preview) in the tool's own settings popover, and list every hint under one Help entry where it can be read and shown again. Replace raw engine messages with plain words and a next step, such as starting the model.
  Done when a unit test covers hint seen state, a browser test closes the Rectangle and Smart select hints, reloads and does not see them, then opens them from Help, and no raw engine message reaches the screen.
  Depends on PROTO-029. Size: S.
- [x] PROTO-033 · The review panel's buttons are visible, say what they do, and Guided works
  On 2026-11-18 the owner found that the review panel's quiet buttons ("Previous", "How guided review works", "Hide the cells grid") are nearly invisible, that "Map this view" and "Paint a map" do not say what they do, and that the Guided button does nothing, so every check happens in the full viewer.
  Give quiet buttons in the review panel enough contrast to read as buttons at a glance, rename or explain "Map this view" and "Paint a map" so a first-time user knows the result before clicking, and make the Guided button start guided review on the current slide's objects.
  Done when an axe and contrast check passes on the review panel stories, a browser test starts guided review from the Guided button and decides an object, and the new labels are in the locale files.
  Depends on PROTO-029. Size: S.
- [x] PROTO-034 · Cell review follows the Minimap setting with a movable smart minimap
  On 2026-11-18 the owner found that in cell review the Z key opens the full slide map and no minimap appears when it would help, though the Layout setting offers When useful, Always and Never.
  Show the smart minimap from NAV-006 (smart minimap state machine) and NAV-007 (minimap placement scoring) in cell review as it shows in the full viewer, following the Minimap setting, let the reviewer drag it to another corner and keep that place, and keep Z as the hold to see the whole slide.
  Done when a browser test in cell review sees the minimap appear after zooming in under When useful, always under Always and never under Never, drags it to another corner and finds it there after a reload.
  Depends on PROTO-029. Size: S.
- [x] PROTO-035 · Experts edit any imported or seeded cell, its outline and its type
  On 2026-11-18 the owner found that imported and seeded cells and their types cannot be changed.
  Let an expert select any cell from an imported result set or the seed, change its type from the class list or by key, move or reshape its outline, delete it, and change many at once by a lasso or by type. Store each change as an edit on the shared layer with the original kept, as ADR 0237 (annotate tasks on one shared layer) describes, so an AI result is never rewritten in place.
  Done when a browser test changes the type of one seeded cell by key and of several by lasso, reshapes one outline, deletes one, reloads and sees every change, and an API test shows the original result set unchanged.
  Depends on PROTO-029. Size: M.
- [x] PROTO-036 · One-click annotation has its model picker and works end to end
  On 2026-11-18 the owner found that the model select for one-click annotations, shown in the frozen mock, is missing, and that one-click annotations do not work at all.
  Add the mock's model picker to the smart select and one-click tools, listing the models the workspace can run with their size and where they run, load the chosen model in the browser or call the worker, and make a click on a nucleus draw an accepted outline on the real slide.
  Done when a browser test picks a model, clicks a nucleus on a fixture slide and accepts an outline that is saved, and the deployed app does the same on a seeded slide.
  Depends on PROTO-029. Size: M.
- [x] PROTO-037 · The Objects tab shows the mock's summary, filters, compact rows and one object card
  The engine viewer's Objects tab lists every review object as a 148 px card with its own three buttons, 8,634 px for 55 objects, and has no summary, no filter and no way to the first open object (rows 1 to 9 of the 2026-11-18 drift result). The mock's panel exists as `screens/viewer/objects-panel.tsx` and `screens/review/object-card.tsx` but is drawn only in prototype scenes.
  Draw the mock's Objects panel on the engine stage from the task's review objects: the "Objects on A1" card with the decision ring and counts, the "AI says" card, the filter chips, 58 px rows with ID, kind, score, size and the decision line, one "Cells, 50 sampled" row, measurements as rows, and "Go to T5, the first open object". Selecting a row flies to the object and docks one object card at the foot with the sentence "The AI says T5 is tumor, 52% sure." and three stacked answer buttons. Picking a cell in the cells panel does the same for the cell and shows its crop.
  Done when a browser test on the fake task RT-14 finds the summary counts, filters to Open and sees 7 rows, clicks T5, sees the camera move and the card, decides it with K and sees the row and the ring change, and the list for 55 objects is under 900 px tall before scrolling.
  Depends on PROTO-033. Size: M.
- [x] PROTO-038 · The viewer frame's small parts match the mock
  The frame from PROTO-022 holds, but seven details differ (rows 10 to 16): the tabs carry no counts, the panel is white where the mock is grey with white cards, the panel has a foot with "Hide while panning" and a pop-out button, the rail's foot holds "Hide the side panel" where the mock has "Compare slides", the viewer opens on Pan where the mock opens on Select, the magnification bar is 151x42 with "1.3×" where the mock is 216x38 with "1.25×", and hint bars wrap to three lines.
  Add the counts, use the mock's panel colours, leave "Hide while panning" to the Layout setting and drop the panel's foot, put Compare slides at the rail's foot, open review on Select, match the magnification bar's size and labels, and keep a hint bar to one line.
  Done when a browser test reads "Objects 55" and "Comments 3" on the tabs, finds Compare slides in the rail and Select pressed on open, and a `shot --against` of the inspector and the magnification bar compares by number against new baselines.
  Size: S.
- [x] PROTO-039 · The slide shows region tags, one chip for the sampled cells and a Whole slide button, and nothing else floats
  On the slide the mock draws each region's outline with a tag such as "T1 97%", one chip "50 sampled cells · 44 decided, 6 open" at low power, and a "Whole slide" button once the view is on an object. The app draws every cell of the result set over the whole slide, shows no chip, no tags on the fake slide and no button, and floats a "Hide PathoSAM + HoVer-NeXt" chip at the bottom left (rows 17 to 21).
  In a review task draw the regions with their tags and only the sampled cells, collapse the sample into the mock's chip while the cells are under about 7 px, add the "Whole slide" button, and move the result set switch into the Display tab. Outside a task a whole result set keeps drawing as VIEW-076 (every cell of a result set draws on the engine stage) built it.
  Done when a browser test on RT-14 sees five tags and one chip at whole slide zoom, clicks the chip and lands on the cells, clicks "Whole slide" and is back, finds no result set chip over the slide, and the viewer golden images pass.
  Size: M.
- [x] PROTO-040 · The minimap hides, sits and labels itself as the mock and ADR 0185 say
  The minimap shows at the top right of every viewer screen, also while the whole slide is on screen, with the head "Whole slide" and no foot (rows 22 to 25). The mock and ADR 0185 (smart minimap state machine and placement) hide it while most of the tissue is on screen, prefer the bottom right corner, and give it a head such as "Whole slide · 21% seen" and a foot such as "T2 of 5" and "10× · 1 of 5 decided". Guided review has a small inset "Click to move".
  Wire the stage's minimap to the NAV-006 (smart minimap state machine) states and the NAV-007 (minimap placement scoring) corners, and add the head and foot texts and the guided inset.
  Done when a browser test sees no minimap at whole slide zoom under When useful, sees it at the bottom right after zooming in, reads the head and foot texts in a task, and sees the inset in guided review.
  Depends on PROTO-034. Size: S.
- [x] PROTO-041 · The top bar's title, slide chip, decision ring and Submit match the mock
  The top bar's parts are in the mock's order, but the title is 513 px wide with the task number, case, result set count and decision count, the slide chip is "A1" without stain or thumbnail, the ring shows tissue seen where the mock shows decisions, the switch offers Annotate on review screens and checks Full viewer in guided review, Submit is always enabled, and the progress popover counts 48 of 48 while the Opinion tab counts 48 of 55 (rows 26 to 34).
  Shorten the title to the task name over project and due date, draw the chip as thumbnail and "A1 · H&E", show the decision ring with the time left and keep tissue seen inside the progress popover, disable Submit with the mock's reason while objects or required questions are open, fix the checked choice in guided review, make the popover count the same objects as the Opinion tab with its Added row, and add "Parfocal home" to the account menu.
  Done when a browser test on RT-14 reads "A1 · H&E", "87%" and a disabled Submit whose reason names 7 objects, decides the open objects and sees Submit enabled, and reads the same counts in the popover and the Opinion tab.
  Size: S.
- [x] PROTO-042 · The slides popover shows the case, loose slides and its three actions
  The slides popover lists two slides with a count and a pill. The mock's popover has a case head with "Open the case", the groups "Slides in this case" and "Loose slides in task RT-14", rows with thumbnail, stain, result set names, a build progress bar and status, the Q and E key caps, and the actions "Result sets of A1", "Compare" and "Add slides" (rows 35 to 38). The mock's version exists in `screens/review/review-top-popovers.tsx`.
  Draw that popover on the engine viewer from the task's and the case's slides, and wire its three actions to the Display tab, compare and the upload flow.
  Done when a browser test opens the popover on RT-14, reads the case head, both groups and the three actions, opens a loose slide from it, and steps with Q and E.
  Size: S.
- [x] PROTO-043 · Guided review has the mock's own panel
  Guided review in the app is the full viewer with one card in the Objects tab, the tool rail and four tabs (rows 39 to 48). The mock's guided screen has no rail, a taller top bar, a 469 px panel with the tabs Review, Comments and Display, a strip of dots for the objects with a "Cells 44 of 50" chip, the question as a heading, three 58 px answer buttons, "Add something the AI missed", "Previous" and "Skip for now", and the slide done card in the Review tab. It exists as `screens/review/guided-review.tsx` on prototype data.
  Draw that layout on the engine stage for `/tasks/$taskId/guided`, fed by the stage's review objects and decisions, with decision notes and the cells panel as ADR 0398 (one engine stage) lists them.
  Done when a browser test opens guided review on RT-14, finds no tool rail, reads the heading for T5, answers with K, sees the next open object and its dot change, skips one, goes back with Previous, finishes the slide and sees "Slide 8 is done" in the Review tab.
  Depends on PROTO-033. Size: M.
- [x] PROTO-044 · Guided review has its own stage controls
  On the slide the mock's guided review shows "Back to T5", a zoom group with minus, the magnification and plus, a "Whole slide" toggle, a pan hint chip and the first run tips beside what they explain, and no magnification bar (rows 49 to 51). The app shows the full viewer's magnification bar and puts tips 3 and 4 in the panel.
  Add the three controls at the bottom left of the guided stage, hide the magnification bar there, show the pan hint, and place each tip beside its target.
  Done when a browser test pans away, clicks "Back to T5" and is centred on T5 again, zooms with plus and minus and reads the new magnification, toggles "Whole slide", and a first run shows four tips each next to its control.
  Depends on PROTO-043. Size: S.
- [x] PROTO-045 · The viewer's Display tab has the mock's preset and groups
  The Display tab in a review task holds one switch (Fade, Mark unsure, Bands) and the buttons "Map this view" and "Paint a map". The mock's tab has a Preset select, "How objects draw" (Draw as, Width, Opacity, Color by, ID labels) and "What the AI shows" (Confidence, Heatmap, Score cutoff, Result sets) (rows 52 to 55). ADR 0268 (how display state reaches the overlay system) is the accepted path for these values. It was not read for this audit.
  Draw the mock's groups in the stage's Display tab, bind each control to the display state the overlays read, keep the two map buttons under "What the AI shows", and show the result sets in both workspaces. Record in `docs/decisions.md` any control whose behaviour ADR 0132 (display settings, presets and task locks, Proposed) leaves open.
  Done when a browser test switches Draw as to Dots and Fill, changes width and opacity, colours by decision, hides ID labels, moves the score cutoff and sees each change in the overlay's reported state, and the viewer golden images pass.
  Size: M.
- [x] PROTO-046 · Comments, decision notes and the Opinion checklist read as in the mock
  The Comments tab has no "Your decision notes" list, its button says "New comment" where the mock says "New comment on an ID", "Notes and comments" replaces the whole tab where the mock opens a thread beside its pin, and the Opinion tab's "Before you submit" list has one row per open cell where the mock has one row for all cells (rows 56 to 59).
  Add the notes list under the threads as ADR 0285 (a decision note stays on the decision) describes, open a thread as a popover at its pin with the list kept, rename the button, and fold the open cells into one checklist row that opens the cells panel.
  Done when a browser test writes a note on a Disagree, finds it under "Your decision notes", opens a thread from the list and sees the popover at the pin with the list still shown, and reads one cells row in "Before you submit".
  Size: S.
- [x] PROTO-047 · The annotate workspace opens on Display and its auto region bar offers accept and discard
  With a task open the annotate workspace opens on the Objects tab's review list where the mock opens on Display with the layer tree, and the auto region bar shows only class swatches where the mock shows the tier pill, the scale, "Discard Esc" and "Accept as tumor ↵" (rows 60 and 61).
  Open annotate on Display, and draw the tier pill, scale and the accept and discard buttons in the bar while proposals wait, as ADR 0255 (smart select gestures and proposals) puts them.
  Done when a browser test switches to Annotate and finds the Display tab selected with the Layers block, runs auto region on the fixture slide and accepts with Enter and discards with Esc from the bar.
  Depends on PROTO-036. Size: S.
- [x] PROTO-048 · The viewer's issue states show the mock's cards
  No results on a slide, a slide that cannot be read at high power, a withdrawn task, a signed off task and an AI run still reading each have a card or panel in the mock with one sentence and one or two actions (row 62). Their components exist in `screens/viewer/viewer-notices.tsx` and `screens/viewer/objects-panel.tsx`, and the engine viewer draws none of them.
  Draw each state on the engine viewer from the real task, slide and run status: the card on the slide with its actions, the read only banner through the one banner of PROTO-028 (the live viewer's one banner), disabled answer buttons with the reason, and the "Still reading this slide" panel with "Tell me when it is ready".
  Done when a browser test sets each of the five states through the fake API, reads its sentence, uses its first action, and finds the answer buttons disabled with the reason in the withdrawn and signed off states.
  Size: M.
- [x] PROTO-049 · The command palette passes its contrast check during a route change
  PROTO-033 (the review panel's buttons are visible) found that `apps/web/e2e/command-palette.spec.ts` fails an axe colour contrast check because the My work page text, 13 px #8d8d8d on #ececec, is still on screen while the palette changes route.
  Give that text a colour that passes WCAG AA on its background, and check the other quiet text tokens of the light theme the same way.
  Done when `command-palette.spec.ts` passes with axe on, and a unit test checks the contrast of every quiet text token against its surfaces in both themes.
  Size: S.
- [x] PROTO-050 · A second drift audit covers the bottom dock, compare, peek, the shortcuts sheet and dark theme
  The audit in `docs/results/2026-11-18-viewer-mock-drift.md` (the viewer's drift from the mock) did not compare the bottom dock, compare, the peek overlay, the shortcuts sheet and dark theme, and could not check region outlines on the fake slide.
  Compare those against the mock's scenes the same way, and add a backlog task for each group of differences.
  Done when a result file lists every difference in those parts with kept or fixed and its reason, and each open one has a task.
  Depends on PROTO-037, PROTO-043. Size: S.
- [x] PROTO-051 · The API says when a task is withdrawn and when a slide cannot be read at high power
  PROTO-048 (the viewer's issue states show the mock's cards) reads a withdrawn task from a 404, so the review objects never load and the answer buttons cannot show their reason, and reads an unreadable slide only from failed tiles at the two highest magnifications.
  Add a withdrawn status to review tasks that keeps the task and its objects readable, and a slide flag set at ingest or on the first failed high power read, and drive the two viewer cards from them in the real and fake API.
  Done when an API test withdraws a task and reads it back with its objects, a browser test sees the withdrawn card with disabled answer buttons and their reason, and the unreadable card shows from the flag through the fake API.
  Depends on PROTO-048. Size: S.
- [x] PROTO-052 · The whole slide peek shows the slide, the AI areas, the checks and where you are
  The peek on the engine viewer draws blue blocks for seen tissue on a grey box and nothing else, covers only the slide and says "100% of the tissue seen" while part of its map has no tint (rows 76 to 80 of the 2026-11-19 drift result). The mock's peek covers everything under the top bar and shows the slide's picture in its own proportions with the seen tint, the AI areas with their numbers, a mark on checked ones and a frame for the current view, under the subtitle "A1 · H&E · 5 tumor regions, 4 decided · 26% of tissue seen".
  Draw those layers in `viewer/viewed-peek.tsx` from the stage's thumbnail, review objects and camera, size the map to the slide, cover the rail and the panel, and make the percentage in the peek and in the progress popover the share the map shows.
  Done when a browser test on RT-14 taps Z, finds the slide picture, five numbered areas, a check on each decided one and the view frame, reads the subtitle with the regions and decided counts, clicks an area and lands on it, and the seen percentage equals the tinted share within one point.
  Size: M.
- [x] PROTO-053 · The bottom dock moves the magnification bar to the top right and nothing overlaps it
  With Tools set to Bottom dock the tools sit where the mock has them, but the magnification bar stays at the bottom centre above the dock, the cells panel covers it, the "Linked" pill of compare lies on the dock, and the dock is 4 px wider and 2 px taller than the mock's (rows 63 to 66). The "Whole slide" button sits 48 px above the bar's row in both layouts (row 67).
  In dock layout place the magnification bar 12 px under the top bar at the right edge of the slide as the mock does, lift the "Linked" pill above the dock, use 36 px tools, and put "Whole slide" level with the bar in the rail layout and at the bottom left in the dock layout.
  Done when a browser test sets Bottom dock, finds the magnification bar at the top right in the viewer and in annotate, opens the cells panel and still clicks "10×", opens compare and finds no overlap between the pill and the dock, and reads the "Whole slide" button's place in both layouts.
  Size: S.
- [x] PROTO-054 · Compare slides wears the viewer's top bar and the mock's panel
  Compare still draws the top bar that PROTO-041 (the top bar's title, slide chip, decision ring and Submit match the mock) replaced in the viewer, drops the "Objects on A1" card from the panel, wraps the three panel blocks in cards, says "panes" in the picker beside a "Swap sides" button, adds a switch to the "Linked" pill, and counts 4 comments where the viewer counts 3 (rows 68 to 70 and 73 to 75). Rotation, the crosshair and "Line up automatically" stay, as ADR 0271 (linked compare panes keep a per-pane offset) records them.
  Draw compare under the engine viewer's top bar, keep the summary card above "Slides on screen", use the mock's plain section labels, say "sides" everywhere, match the pill, and feed the Comments count from the same threads as the viewer.
  Done when a browser test opens compare from the rail on RT-14, reads "My work", the 138 px chip "A1 · H&E" and only Guided and Full viewer, finds "Objects on A1" above "Slides on screen", reads the same Comments count as in the viewer, and the compare specs still pass.
  Size: S.
- [x] PROTO-055 · The area around the slide uses the canvas colour in both themes
  Around the slide the app paints the chrome colour, white in light and 29, 29, 29 in dark, where the mock paints its canvas colour, 207, 207, 207 and 42, 42, 42. Compare panes are 23, 23, 23 in both themes, and the slide chip in the top bar is drawn as a button where the mock's is quieter (rows 85 to 87).
  Give the stage and the compare panes the canvas token of the theme, and the slide chip the mock's quiet tone and border.
  Done when a browser test reads the stage background in light and dark on the viewer, guided review and compare and finds the canvas token each time, and the viewer golden images pass.
  Size: S.
- [x] PROTO-056 · The last small ends of both drift audits are tied off
  Eight rows of the first audit are partly fixed and five small rows are new: the filter chips run past the panel, a reason shows as "boundary_off", an "Areas, largest first" card follows the object list and sits with a Measurements card and a "Show the cells grid" button in guided review, the minimap has no head and its foot texts overlap, "Send feedback" is an extra menu row, the Comments tab keeps an Open and Resolved switch, a seeded thread opens no popover, T6⁺ has no tag on the slide, zoom in shows "+" where the mock has "=", and the cell keys hint differs (rows 3, 4, 8, 24, 34, 57 and 58 of the first result and rows 81, 84 and 88 to 90 of this one).
  Wrap the chips, print reasons in words, move or remove the Areas card and the guided extras, add the minimap's head and stop its foot from overlapping, open any thread at its object when it has no pin, tag added objects, and match the two shortcut rows. Record in `docs/decisions.md` whether "Send feedback" and the Open and Resolved switch stay.
  Done when a browser test on RT-14 sees all six chips inside the panel, reads "boundary is off" on T2, finds no Areas card in guided review, reads the minimap's head and both foot texts without overlap, opens T2's seeded thread and sees its popover, and finds a T6⁺ tag on the slide.
  Size: S.
  Row 62 needs no new task, PROTO-048 already holds it.
- [x] PROTO-057 · The Display settings gain the mock's display ideas that make sense
  Decision 155 (which extra settings the Display tab gets): the owner asked for the display ideas the mock already has where they make sense, such as fill opacity, beyond the Motion row PROTO-031 added. The mock's display rows include fill opacity, heatmap opacity and colormap, confidence display and fade, and the common viewer rows text size and a colour-blind-safe class palette are candidates too.
  List every display row in `docs/design/ux-mock/index.html`, keep the ones that change how the slide or its overlays look for one person (not developer or renderer rows), and add each as a Settings, Display row that previews what it does, stored per device as PROTO-031 stores Motion. Record the rows left out and why in the log.
  Done when a browser test changes each new row, sees the viewer redraw with it (fill opacity read from the overlay layer, text size from the computed root font size, the class palette from a drawn cell colour) and finds it kept after a reload, and axe passes on the Display tab in both themes.
  Depends on PROTO-031.
  Size: M.
- [x] PROTO-058 · Help is wider, shows the running version and lists what changed for users
  On 2026-11-19 the owner found the Help dialog too narrow to read, its footer cramped, and its "What's new" list showing the raw changelog: internal lines such as "Claim PROTO-030 PROTO-031 for the parallel run" and "Add the task to seed only real inference results", and v0.21.0 as the newest while a later release runs.
  Widen the Help dialog to a readable measure with a footer that keeps its three actions on one line. Show the running app version (from the build) at the top of What's new. Build the notes from the changelog with only user facing entries: features and fixes with a plain sentence, no chores, claims, docs, backlog or test lines, and no task IDs. Keep every release reachable, the newest open.
  Done when a unit test filters a sample changelog to user facing lines, a browser test opens Help and reads the build's version and at least one user facing note with no task ID or "Claim" line, and the dialog is at least 640 px wide on a 1440 px screen with its footer on one line.
  Size: S.
- [x] PROTO-059 · The app has a favicon drawn from the Parfocal mark
  On 2026-11-19 the owner asked for a favicon. The browser tab showed a blank page icon because `apps/web` shipped none.
  Draw the loader's mark, the four corners and the centre dot, in white on a rounded accent square as `public/favicon.svg`, render 32 px and 180 px PNGs for browsers and iOS home screens that skip SVG, and link all three from `index.html`.
  Done when a unit test finds each link in `index.html` and each file in `public/`, and the built app serves all three.
  Depends on nothing.
  Size: S.
- [x] PROTO-060 · Stage notices share one top centre stack and never overlap
  On 2026-11-19 the owner found the slide failure alert and the GPU wait timer drawn over other viewer UI. Four things claim the stage's top centre with their own absolute positions: the tool context bar and the floating pill in `packages/ui/src/components/viewer-tools.tsx`, `GpuWaitNotice` in `apps/web/src/gpu/gpu-wait-notice.tsx` and the open failure alert in `slide-stage.tsx`, and the guided card sits at the same spot. Give the stage one top centre stack that lays these out one under another in a fixed order, so none covers another or the stage tools, the minimap or the magnification bar.
  Done when a viewer spec shows the context bar, the GPU wait notice and the failure alert at once with no two rectangles intersecting and none covering the stage tools, at 1280 by 800 and 1024 by 700, and the existing viewer specs and stories pass.
  Depends on OPS-038, PROTO-034. Size: S.
- [x] PROTO-061 · Notifications load with a skeleton and the mark is the favicon everywhere
  On 2026-11-19 the owner found three inconsistencies. The notifications popover opens as a thin line while its list loads. The header logo is a set of concentric circles, while PROTO-059 (favicon) drew the mark as four corners and a centre dot. And the whole page loader shows the mark with no name. Give the notifications popover a skeleton at its loaded size, use the favicon mark in the header logo and in the loader, and show the word Parfocal beside the mark in the whole page loader.
  Done when a spec opens notifications with the list held and finds the skeleton at the popover's loaded height, the header and the loader draw the same mark as `public/favicon.svg`, the whole page loader shows Parfocal, and the touched stories pass.
  Depends on PROTO-059. Size: S.
- [x] PROTO-062 · The sign-in page shows a real annotated slide
  The sign-in page used to show a slide picture beside the form and now shows none. Render a real public sample slide region with its seeded annotations as a still image, store it in R2 beside the models, and show it on the left of the sign-in page, with the same picture for every visitor and nothing from a tenant.
  Done when the image comes from a public sample with no PHI, is served from R2 with a long cache, the sign-in page shows it at desktop widths and hides it on narrow screens, and a spec checks it loads.
  Depends on TEST-051. Size: S.
- [x] PROTO-063 · Arrow keys move between cells in the sample cells strip
  In the Cells in your sample strip the hint says the arrow keys pick a cell, but they only nudge the camera. Decide with the Fable adviser whether arrows always step between cells while the strip has focus, or whether a setting chooses, and build it so the picked cell is outlined and the camera centres on it.
  Done when a spec presses the arrow keys in the strip and the picked cell moves one step each press and the camera centres on it, and the hint matches the keys.
  Depends on PROTO-034. Size: S.
- [x] PROTO-064 · An annotate task can be created from its stepper
  Row 1 and row 22 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): the last step's Send to experts button does nothing because its handler returns undefined, and the stepper ticks every slide and every person, including the viewer test accounts, with no name or due date.
  Done when a spec walks the stepper on the fake API and on the real API e2e, the task is created and opens, nothing is ticked by default except what the user picks, and the form asks for a name and offers a due date.
  Depends on PROTO-030. Size: S.
- [x] PROTO-065 · A new review task becomes ready on the deployed app
  Row 2 and row 19 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): a review task made in the form stays on Preparing this slide, its objects call answering 409 review-order-not-ready 50 minutes later, the screen has no way back, and its tabs read blank or Slide 5 is done.
  Done when the review order is built for a new task on the deployed app within a minute, the guided screen polls with a visible state, a back link and a retry, the tabs say the order is being prepared, and a real API e2e spec makes a task and reviews one object.
  Depends on OPS-038. Size: M.
- [x] PROTO-066 · Layer groups are saved and can be renamed, deleted and filled
  Rows 3, 4, 39, 40 and 41 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): Cmd+G and Add a layer make groups that are never written and are gone after a reload, a group row has no rename, delete, ungroup or move, an empty layer cannot be removed, drawing into a locked group drops the shape in Ungrouped silently, and Shift click and the colour input may not work. Delete group removes the group and its shapes and Ungroup keeps the shapes, both undoable.
  Done when a spec groups shapes, renames, recolours, moves a shape in, ungroups, deletes a group with its shapes, undoes, and finds the result after a reload on the fake and the real API.
  Depends on PROTO-035. Size: M.
- [x] PROTO-067 · AI objects in an annotate task can be confirmed, deleted and undone
  Row 5 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): after Add the run, every confirm answers 404 unknown-object because the object is not in the result set the call names, and delete and undo answer 404 on ai-changes.
  Done when a real API e2e spec adds a run to an annotate task, confirms, deletes and undoes AI objects, and the counters follow.
  Depends on PROTO-035. Size: S.
- [x] PROTO-068 · Draw layers stay inside the stage and the stage parts never overlap
  Rows 6, 12, 13 and 43 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): AI outlines paint over the top bar and tool rail because nothing clips the stage, the guided minimap hangs 11 px below the window and covers the type bar, the Whole slide button overlaps the magnification bar, and the cells grid, type bar and magnification bar overlap, while the minimap vanishes at small windows.
  Done when stage-top-stack and a new overlap spec measure every stage part with no two intersecting and none outside the stage at 1440 by 900, 1280 by 800 and 1024 by 700, in the full viewer, guided review and the cells grid.
  Depends on PROTO-060. Size: S.
- [x] PROTO-069 · Cells and outlines can be typed and an AI cell can be picked
  Rows 7, 8, 10 and 42 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): the seed project with the cell results has no classes so digits do nothing and cells read No type with no reason given, a digit does not re-class a selected outline, an AI cell cannot be picked or show its ID, type and score, and K and X carry two names in cell review.
  Done when the seed gives every project with cells its classes, an empty class list shows how to add classes, digits re-class the selection and persist, a click picks an AI cell and shows its ID, type and score, K and X have one name, with specs for each.
  Depends on TEST-051. Size: M.
- [x] PROTO-070 · Compare slides opens on the deployed app
  Row 9 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): Compare slides goes to scene=picking, drops the workspace and stays on Loading the slide.
  Done when a spec opens compare from the tool rail on the fake API and the real API e2e, picks a second slide and both draw.
  Depends on VIEW-075. Size: S.
- [x] PROTO-071 · Sizes read right when the pixel size is unknown or small
  Rows 14, 15, 16 and 17 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): areas read 0.00 mm with a size category when the slide has no pixel size, small regions read 0.0 mm, an empty range reads -Infinity mm to Infinity mm, and drawn shapes are listed as Measurements with No category.
  Done when sizes show in micrometres below 1 mm, a slide without a pixel size shows pixels and says why, empty ranges read None, drawn shapes list under their class, with unit tests.
  Depends on PROTO-047. Size: S.
- [x] PROTO-072 · People not assigned to a task see it read only
  Row 11 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): someone not assigned gets live answer buttons, each refused with 403 not-assigned while the card moves on, and row 31: raw codes such as not-assigned and unknown-object reach the screen.
  Done when a spec opens another reviewer's task and finds no answer controls and a read only note, and every refused action shows a plain sentence.
  Depends on PROTO-033. Size: S.
- [x] PROTO-073 · Guided steps and Smart select stay in sensible bounds
  Rows 24 and 26 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): guided steps zoom to 118x and 321x on slides scanned at 20x or 40x, and Smart select with Best keeps saying Best is not answering yet with no end.
  Done when guided steps stop at the slide's scan power, and Smart select ends its Best wait with the Good outline or a clear message within a set time, with specs.
  Depends on AISEG-024. Size: S.
- [x] PROTO-074 · Every place that shows a slide opens it in the full viewer
  The full viewer entry points section and rows 20, 21, 23 and 34 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): task rows, Team, disagreements, evaluation crops and finished jobs have no way into the viewer, slide rows are buttons so they cannot open in a new tab, a failed import counts as a model in the report, due dates differ between Team and the project, and Automatic imports opens Upload.
  Done when each listed place links to the viewer at the slide or object, slide rows are links, the report skips failed imports, due dates agree, Automatic imports opens its settings, with specs.
  Depends on PROTO-058. Size: M.
- [x] PROTO-075 · Smaller viewer and wording fixes from the audit
  Rows 18, 25, 27, 28, 29, 30, 32, 33, 35 and 38 of the deployed viewer audit of 2026-11-19 (`docs/results/2026-11-19-deployed-viewer-audit.md`): the Opinion tab outside review tasks, no notice for importing or failed result sets, two tissue progress controls, no finish control in the annotate top bar, a never opened task shown as continued, the comments route without a slide, 1 slides, wrapping Objects rows, the sign off route for a signed task, and the ignored tab parameter.
  Done when each row has a spec or unit test and reads right on the fake API.
  Depends on PROTO-060. Size: M.
- [x] PROTO-076 · Nothing in the viewer is cut off or scrolls the page
  On 2026-11-19 the owner found three cut parts on app.parfocal.eu: the minimap's click to move caption hangs below the slide and makes the page scroll, the Slides in this project popover cuts its Assigned chips and the Q and E keys at the right edge, and the Select tool hint bar cuts "Double-click an edge to add a point". Remove the minimap caption, fit the popover to its content within the window, and let hint bars wrap or shorten instead of clipping.
  Done when a spec at 1440 by 900, 1280 by 800 and 1024 by 700 finds the document not scrollable in the viewer, every chip and key in the slides popover inside it, and every hint chip's text unclipped (scrollWidth equals clientWidth).
  Depends on PROTO-060. Size: S.
- [x] PROTO-077 · See all in notifications opens every notification
  On 2026-11-19 the owner found that See all in the notifications popover does nothing. Make it open a notifications page or a full height panel with every notification, read and unread, paged, with mark all read.
  Done when a spec clicks See all and finds the full list, paging and mark all read on the fake API and the real API e2e.
  Depends on PROTO-061. Size: S.
- [x] PROTO-078 · Disagreements draw the slide and adjudication works for real
  On 2026-11-19 the owner found the disagreements screen draws only outlines on an empty canvas with no slide image, Preview the adjudicator view is a dashed prototype button, and the adjudicator view at scene=adjudicate says Nothing is queued for you with an empty stage. Production must not carry mock views. Draw the slide region under each object, make Send to an adjudicator create a real queue, give the adjudicator a real route that lists and decides the queued objects on the slide, remove the preview button and the scene switch, and store each adjudication beside the reviewers' decisions.
  Done when a real API e2e spec makes a disagreement, sends it to an adjudicator, signs in as the adjudicator, decides it on a drawn slide, and the task's evaluation and sign off show the adjudication, and no disagreements route reads a scene parameter.
  Depends on PROTO-065. Size: M.
- [x] PROTO-079 · The deployed app carries no prototype scenes or mock views
  The owner said on 2026-11-19 that the deployed app is to be treated as production for features and must not show mock views. Eleven screens still hold prototype-scenes files and routes such as /prototype, /flow-map, /kpi, /spikes, /issue-states and /developer ship in the build. List every scene and mock route a signed in person can reach on the deployed app, make each one a real feature on real data or keep it only behind the dev tools flag that the deployed build turns off, and make the build fail if a scene parameter is read outside dev tools.
  Done when a unit test lists every route and scene, a build check fails on a scene read outside dev tools, a spec on the deployed build config finds none of the mock routes, and the disagreements work stays with PROTO-078.
  Depends on PROTO-078. Size: M.
- [x] PROTO-080 · The cells strip lands at 40x
  Decision 161 (how far the sample cells strip zooms on its first flight to a cell), option B: the first flight to a cell lands at 40x, or the slide's highest power if lower, instead of zooming until the cell is twice its size.
  Done when a spec flies to a cell on a 40x and a 20x slide and reads 40x and 20x in the magnification bar, and the calm camera from PROTO-063 still leaves the zoom alone on later steps.
  Depends on PROTO-063. Size: S.
- [x] PROTO-081 · Admin shows what each role may do
  Decision 162 (whether annotator and read-only viewer are roles of their own), option A: Researcher and Reviewer stay, with admin rights, and the owner says the reviewer doctor is also the annotator. Show a table in Admin, People and roles, of what each role and admin rights may do, read from the permission matrix, naming annotating under Reviewer.
  Done when a spec opens People and roles and finds the table, and a unit test checks every permission in the matrix appears in it.
  Depends on PROTO-072. Size: S.
- [x] PROTO-082 · The task timing page reads recorded timing events
  From the mock views inventory (`docs/results/2026-11-20-mock-views-inventory.md`): `/kpi` falls back to a seeded sample and is dev tools only since PROTO-079. Read the recorded timing events from the API so the page works on the deployed app.
  Done when a real API e2e spec or an API test reaches the state on real data and a web spec shows it without a scene.
  Depends on PROTO-079. Size: S.
- [x] PROTO-083 · Guided review shows withdrawn, signed off, failed and empty states from the real task
  From the mock views inventory (`docs/results/2026-11-20-mock-views-inventory.md`): These states exist only as scenes. Check whether the real screen reaches each from the task state and build what is missing.
  Done when a real API e2e spec or an API test reaches the state on real data and a web spec shows it without a scene.
  Depends on PROTO-079. Size: S.
- [x] PROTO-084 · Upload warns about duplicates, unmatched files and full storage from the real API
  From the mock views inventory (`docs/results/2026-11-20-mock-views-inventory.md`): These warnings exist only as scenes. Check whether the real upload answers carry them and build what is missing.
  Done when a real API e2e spec or an API test reaches the state on real data and a web spec shows it without a scene.
  Depends on PROTO-079. Size: S.
- [x] PROTO-085 · Sign-in shows expired links and no access from the real auth answers
  From the mock views inventory (`docs/results/2026-11-20-mock-views-inventory.md`): These pages exist only as scenes. Check whether the real auth answers reach them and build what is missing.
  Done when a real API e2e spec or an API test reaches the state on real data and a web spec shows it without a scene.
  Depends on PROTO-079. Size: S.
- [x] PROTO-086 · One loader, centred, and a notifications skeleton at popover size
  On 2026-11-19 the owner found two whole page loaders in a row on app.parfocal.eu, a light one with the mark alone and then a dark one with the mark and Parfocal, the dark one's mark and name not centred as a group and the mark too large for the name, and the notifications skeleton filling the full height of the window instead of the popover's size with its limit of about five rows. Notification rows also read only New review task with an Open button, naming no task.
  Done when the static loader in index.html and the app's loader are one look in the user's theme with no visible switch between them, the mark and name are centred together with the mark sized to the name, the skeleton matches the loaded popover's box and row count, each notification row names its task or object, with specs measuring each.
  Depends on PROTO-061, PROTO-077. Size: S.
- [x] PROTO-087 · Pinch and wheel over the viewer's floating parts move the slide, not the page
  On 2026-11-19 the owner found that a trackpad pinch over a floating part of the viewer, such as the 12 sampled cells chip, zooms the whole page instead of the slide, and that chip's tooltip is the browser's native one. A pinch arrives as a ctrl wheel event that nothing stops. Every floating part over the stage hands wheel and pinch to the viewer, the viewer route never lets the browser zoom, and stage tooltips use the app's tooltip.
  Done when a spec sends ctrl wheel and plain wheel events over each floating part (chips, strips, cards, minimap, top stack, magnification bar) and the camera zooms or pans while the page zoom stays 1, and no stage control uses a native title for its tooltip.
  Depends on PROTO-068. Size: S.
- [x] PROTO-088 · An annotate task offers its exports in the app
  TEST-054 (Philips-3.tiff carries a worked annotation example) made the slide export take a task and write GeoJSON, FlatGeobuf and Parfocal JSON, but the deployed app has no button for it, so the thesis case of exporting annotations is not visible. Add an Export menu on the annotate task's top bar and the slide's More menu with the three formats and a line on what each holds.
  Done when a spec downloads each format from the annotate task on the fake API and a real API e2e spec downloads and re-imports one.
  Depends on TEST-054. Size: S.
- [x] PROTO-089 · Cases are made from a clear button and every case form fits the window
  On 2026-11-19 the owner found case creation is not a clear button on the project page, the new case form stretches to the full page height instead of the window, and every case modal and form looks broken. Cover the project page's case entry, `/projects/$id/cases/new`, the case slides editor, the slide move dialog, the case upload drawer, the clinical report and co-sign screens.
  Done when the project page has a primary New case button, every case form and modal fits a 1280 by 800 and a 1024 by 700 window with its own scroll and its actions in view, and a spec walks create case, add slides, move a slide, upload into the case, write the report and co-sign on the fake API with no element outside the window, the Slides tab fits 1280 and 1024 px wide with the longest seeded names, and a drag moves a slide between two cases and back to Loose slides.
  Also from the owner on 2026-11-20: the project's Slides tab overflows the page width because long result set names sit on one line, cutting off the row actions (Open, Edit slides), so names and result set chips wrap to a second line and the table always fits its width. Slides can be dragged between cases, from Loose slides into a case and back out, with a drop target on each case header, the move undoable and the same as the slide move dialog.
  Depends on PROTO-076. Size: M.
- [x] PROTO-090 · The PDF preview and Print work
  On 2026-11-19 the owner found the evaluation report's PDF preview at `/tasks/$id/evaluation?scene=pdf` broken (`apps/web/src/screens/evaluation/pdf-overlay.tsx`) and its Print button doing nothing. Make the preview render the real PDF pages readably with working page, zoom and thumbnail controls, make Print print the PDF, move the preview from the scene parameter to a plain `view=pdf` search parameter, and check every other PDF preview in the app (clinical report, shared report) the same way.
  Done when a spec opens each PDF preview, steps pages, zooms, sees readable text in the page canvas, and Print opens the browser's print for the PDF (checked through a stubbed print call), on the fake API and with a real PDF in the real API e2e.
  Depends on PROTO-079. Size: S.
- [x] PROTO-091 · Search finds cells and other objects by their ID
  On 2026-11-20 the owner found that finding objects such as cells in search does not work. `object_hits` in `apps/api/src/parfocal_api/search.py` answers a bare ID such as C1363, or the T2-C145 form the search box suggests, only when a slide is open, needs the full slide/C145 path otherwise, and never checks the object exists. A bare ID, a slide name with an ID separated by a space or a slash, and the suggested form find matching objects across the slides the person can see, checked against the result set chunks and the drawn layers through `result_membership.py`, and a hit opens the viewer centred on the object with it picked.
  Done when API tests find an AI cell, a drawn shape and a region by bare ID, by slide and ID and by the suggested form, and refuse one that does not exist, and a spec types each form into the search box and lands on the object in the viewer.
  Depends on PROTO-067, PROTO-069. Size: S.
- [x] PROTO-092 · Faults found in the v0.27.0 deployed check
  The agent check of app.parfocal.eu on 2026-11-20 after v0.27.0 found these faults. Compare keeps reading Opening under the slide counter and keeps scene=picking in the URL after both panes draw, and its side panel shows fixed sample text that does not match the picked slides. Reloading the task is out page shows a task that does not exist. The co-sign page of a draft report reads METASTATIC CARCINOMA (0/null) and leaves drafted by blank. The evaluation PDF prints the raw reason code boundary_off instead of Boundary is off. Guided screens ask my-display and get 403 on read only and freshly made tasks. The ML workspace Start here card reads Slide 2 of 1. Object search takes 4 to 8 seconds and the palette shows nothing meanwhile. The Slides tab name column shrinks to 75 px at 1024 and 12 px at 820.
  Done when each fault has a spec or test that fails before and passes after, on the fake API, and the API ones with a DB test.
  Depends on PROTO-090, VIEW-075. Size: M.
- [x] PROTO-093 · One viewer access rule makes review read only where it should be
  From the viewer map of 2026-11-20 (`docs/results/2026-11-20-viewer-state-machine.html`, steps 1 and 2 of its migration list). Read only stops at the objects card, so a person not assigned, or a signed off or withdrawn task, still gets the editable Opinion form, two Submit buttons and the full rail, and the server refuses the save. Add one access function for the viewer that returns edit, or read only with a reason, from role, assignment and task state, and make the Opinion form, both Submit buttons and the rail obey it.
  Done when a unit test checks the function against the permissions matrix and specs show each read only case with no editable control.
  Depends on PROTO-072. Size: S.
- [x] PROTO-094 · Annotate tasks are read only for people not assigned, and the API checks it
  From the viewer map of 2026-11-20, steps 3 and 4. The annotate layer write endpoints ask only for the review right, with no assignment check (`apps/api/src/parfocal_api/annotate_layer.py`), and the viewer offers every drawing tool to anyone. Add the assignment check to every annotate layer write, and use the PROTO-093 access rule to give annotate tasks a read only banner and rail for people not assigned and for withdrawn tasks.
  Done when a DB test refuses a write from a member who holds the review right and no assignment, and a spec shows the read only annotate view.
  Depends on PROTO-093. Size: S.
- [x] PROTO-095 · Every slide route runs the first read guard
  From the viewer map of 2026-11-20, step 5. The /live route skips the first read guard, so a task that hides the AI until the first read can open as a refused list. Run the guard inside EngineViewer so every route gets it.
  Done when a spec opens a blinded task through /live and sees the first read screen.
  Depends on PROTO-093. Size: S.
- [x] PROTO-096 · One link helper and one mode rule open every slide the same way
  Decision 164 option A, migration steps 6, 7 and 8 of `docs/results/2026-11-20-viewer-state-machine.html` (the viewer map). Build every slide link through one helper and delete the forced workspace in viewer-links, so one rule picks the mode from the task and the role. Settle decision 163 there: with no task, an owner or reviewer opens Annotate, a project viewer opens in a look only mode and is never offered Annotate.
  The owner added on 2026-11-20 that the viewer tabs must always make total sense for the task. The side panel tabs, rail tools, actions and keys are looked up from the mode and the access value in one table, each tab shows only when it serves that task (for example Opinion only where a slide opinion is asked, Cells only where the task types cells, Comments wherever people discuss the slide), opens on the tab the task needs first, and never shows a tab whose content would be empty or refused.
  Done when a unit test covers the mode rule and the tab table for every task kind and role, a spec checks the visible tabs and the first open tab for each task kind, and a spec opens one slide from the project row, search, My work, the jobs tray, upload and a report and lands in the same mode each time.
  Depends on PROTO-093. Size: M.
- [x] PROTO-097 · One slide route carries the mode in the address
  Migration steps 9 and 10. Redirect /live, /annotate and /annotate-task to the main slide route, move the guided and cells routes to a mode value on it keeping object, camera and tab in the address, and rename the workspace values so the address, the button and the code say the same word.
  Done when old addresses redirect with their parameters kept, specs and the real API e2e use the new route, and the same task kind always shows the same mode options.
  Depends on PROTO-096, PROTO-095. Size: M.
- [x] PROTO-098 · Compare and Focus are layouts of the one viewer, and live scenes are gone
  Migration steps 11, 12 and 13. Rebuild Compare as a layout of the engine stage with the rail and tabs of the current mode, remove the picking and picked scenes, make Focus a layout that works in every mode and delete the prototype FocusView branch, and take objects, travel, region, auto and models out of the live scene lists so prototype screens open only from the gallery.
  Done when specs use Compare and Focus in each mode with working rail tools and tabs, and the scene gate test allows no live scene on a slide route.
  Depends on PROTO-097. Size: M.
- [x] PROTO-099 · The viewer has one progress control, one Submit, one notice list and engine drawn adjudication
  Migration steps 14, 15, 16 and the last line. Keep one progress control and one Submit in the top bar and make the Opinion tab card the form only, draw the disagreement queue and adjudication cards with the engine stage in an object layout and give the adjudicator a link to open the slide in review, turn tool keys off wherever the rail is hidden, make the back link return to the page the person came from, and move the slide kind notices (no pixel size, remote source offline, result importing or failed, no result) into one ordered list shown in every mode and layout.
  Done when specs cover each item on the fake API and the viewer golden images pass.
  Depends on PROTO-098. Size: M.
- [x] PROTO-100 · A slide that came in a zip reads as its own format
  On 2026-11-20 the owner asked whether slides named like `CMU-1-Saved-1_16.zip` are expected. They are: MIRAX (a .mrxs file with its data folder) and DICOM (a folder of instances) are several files, so they arrive as one zip, and the format gallery seed labels each slide by its fixture file name. The row then reads as a zip, not as a slide. Show such slides by their stem with the format inside (for example MIRAX or DICOM) in the slide row, the viewer title and search, keep the zip only as the file line, and seed the gallery labels the same way, updating the seed tests, the seeded-formats smoke and the model result keys that use the label.
  Done when the project Slides tab, the viewer title and search show the two gallery zips by stem and format on the fake API and after the next reset, and the seed tests pass.
  Depends on TEST-055. Size: S.
- [x] PROTO-101 · Every link and page from the walkthrough reaches its screen
  From `docs/results/2026-11-20-deployed-walkthrough.md` (the deployed walkthrough of v0.28.1), broken items 1, 10, 12, 13, 14, 16, 17, 18, 19, 21 and 22. Notification Open links go to a missing /go route, /tasks/id/submitted hangs on an empty slide id, an annotate task opens with mode=guided and mode=cells falls back silently, a finished job opens an empty upload wizard, the PDF preview ignores Esc, home and My work ask for thumbnails and decisions that cannot exist, Compare with RT-1 gives no sign, every tab is named Parfocal, /kpi, /study, /projects/new and several tab values are dead ends, a stale chunk after a deploy hangs on Loading Parfocal, and plurals and pronouns slip.
  Done when each item has a spec on the fake API that fails before and passes after, and the API ones a DB test.
  Depends on PROTO-099. Size: M.
- [x] PROTO-102 · The viewer keeps work safe and states honest from the walkthrough
  From `docs/results/2026-11-20-deployed-walkthrough.md` (the deployed walkthrough of v0.28.1), broken items 3, 4, 8, 9, 15 and 20. Smart select calls the server embedding as soon as it is armed and on every click with no Good choice and no working Enter, Clear all deletes drawn shapes with no question, the Annotate Objects tab heads shapes with a raw class id and renumbers them after a reload, closing a tool hint writes a setting on slide open, a slide that cannot open keeps saying Opening with every tool on, and read only guided review still coaches the person to answer.
  Done when each item has a spec or unit test that fails before and passes after, and the deployed smoke passes with no setting write on open.
  Depends on PROTO-099. Size: M.
- [x] PROTO-103 · Reports, co-sign, sign off and adjudication work on the seed
  From `docs/results/2026-11-20-deployed-walkthrough.md` (the deployed walkthrough of v0.28.1), broken items 5, 6, 7 and 11. A clinical report with no tumor cannot pass Staging, a project owner cannot answer a co-sign request because sign out is refused, RT-2 reads signed off on Team but draft in its report, and no seeded task has a workable disagreement queue or adjudication, nor an adjudicator account.
  Done when DB tests and specs cover a negative node report, the owner co-signing, a signed off task with a signed report, and a seeded queue that an agent account can adjudicate after the next reset.
  Depends on TEST-053. Size: M.
- [x] VIEW-081 · Slides that arrive as a MIRAX or DICOM zip open in the viewer
  Added on 2026-11-20 as a second VIEW-076 by mistake. Its commits and log notes of that day carry the scope VIEW-076.
  From `docs/results/2026-11-20-deployed-walkthrough.md` (the deployed walkthrough of v0.28.1), broken item 2 and its zip section. CMU-1-Saved-1_16.zip (MIRAX) and CMU-1-JP2K-33005-v2.zip (DICOM) never open: the engine registry has no MIRAX or DICOM opener, the range read of original.zip is refused because the slide has no ranges file, and tile-index.json is missing. Decide between a native browser reader and a converted pyramid made at ingest by the conversion rule the formats ADRs set, record it in an ADR, build it so both gallery slides open and draw on the deployed app, and fold in PROTO-100 so they read by stem and format.
  Done when both slides open and draw in the browser tests and on the deployed app after the next reset, the seeded-formats smoke stops skipping them, and their cell crops are cut.
  Depends on PROTO-100. Size: L.
- [x] PROTO-104 · A search hit opens its page and moves the camera to the object
  The owner found on 2026-11-20 that picking an object from search does not move the viewer camera to the searched object, and the page of the hit does not open either. PROTO-091 (search finds cells and other objects by their ID) promised that a hit opens the viewer centred on the object with it picked, so the hit link, the route it lands on, or the viewer's reading of the object in the address is broken. Check both the search page and the ⌘K palette, for an AI cell, a drawn shape and a region, from home and from inside another slide, on the deployed app as well as the fake API.
  Done when a spec on the fake API and a check on the deployed app pick each kind of hit from the search page and the palette and land on its slide with the camera centred on the object and the object picked.
  Depends on PROTO-091. Size: S.
- [x] PROTO-105 · Text annotations stay readable on any tissue and in any theme
  The owner found on 2026-11-20 that a text annotation such as "Check this border with a second expert" is unreadable: pale letters with a pale glow over pink tissue and white fat. `apps/web/src/annotations/text-layer.tsx` draws the label in the theme text colour `text-fg` with a white `text-shadow`, so in a dark theme it is near white on white, and in any theme a thin glow is too weak over busy tissue. Draw the label with a contrast that holds on any slide colour, such as dark text on a solid or semi opaque light plate with a border, or the label colour from its class with a dark outline, independent of the app theme, and keep it the same in exports and screenshots. Check the engine and Viv stages and the compare pane.
  Done when a spec draws a text annotation over a white, a pink and a dark purple area in the light and the dark theme and measures a text to background contrast of at least 4.5 to 1 in each, and a golden image is updated.
  Depends on nothing. Size: S.
- [x] PROTO-108 · Developer mode opens as a drawer over the viewer from the palette and its page works on the deployed app
  The owner found on 2026-11-20 on app.parfocal.eu that developer mode on a slide shows only the small performance overlay (fps, frame, tiles, decode, annotations), never the developer drawer of LAB-001 (developer drawer with the controls of ADR 0189, developer drawer control list), and that `/developer` shows empty sections whose buttons do nothing. Add a "Developer mode" command to the Cmd+K palette for people with the developer permission. It opens the drawer over the right panel tabs of the viewer and stays open until closed, with Ctrl+Shift+D and `?lab` doing the same. Every control drives the open viewer, and `/developer` shows real data from the deployed app instead of the fake scene, or links to the drawer where it has none.
  Done when a spec opens the drawer from the palette on a task slide, changes the renderer and a culling control and sees the viewer change, closes it, a spec checks `/developer` shows content and its buttons act, and the lead checks both on app.parfocal.eu after deploy.
  Depends on nothing. Size: M.
- [x] PROTO-123 · Settings keep picture previews only for the Tools choice
  The owner found on 2026-11-20 that the Heatmap opacity preview in Settings is an empty box, and asked to keep the picture previews only for Tools (left rail or bottom dock). Today `settings-screen.tsx` gives picture options to Home, Theme, Density, Tools, Side panel width, Panel while moving and Minimap, and `display-preview.tsx` draws a live preview box beside opacity, heatmap, colormap, palette, confidence and text size rows. Keep the Tools pictures, turn every other choice into a plain segmented control with words, and remove the display preview boxes, so nothing in Settings draws an empty or broken picture.
  Done when a spec on the Settings page finds pictures only in the Tools row and no preview box beside any display row, every changed row still saves, and the unused preview code is deleted.
  Depends on nothing. Size: S.
- [x] PROTO-124 · A workspace locks after 240 minutes unless its admin sets less
  The owner asked on 2026-11-20 to set the default "Lock after" to the current maximum. `DEFAULT_IDLE_LOCK_MINUTES` in the API and `defaultIdleLockMinutes` in the web app move from 15 to 240, the top of the allowed range of 1 to 240. A workspace whose admin saved a policy keeps its own value.
  Done when the session and admin control DB tests expect 240 for a workspace with no saved policy.
  Depends on nothing. Size: S.
- [x] PROTO-109 · An annotate task offers its training dataset and its patches in the app
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 1. The routes of EVAL-014 (training dataset export) and EVAL-015 (patch and mask export) have no caller, so the end product of the path cannot be reached from the screen.
  Done when the Export menu of an annotate task lists "Training dataset (QuPath GeoJSON zip)" and "Patches with masks", each with one line on what it holds, the patch export asks for the level and tile size and shows its job, `nothing-signed-off` is explained in words, and a spec downloads both on the fake API and one on the real API.
  Depends on PROTO-088 (an annotate task offers its exports in the app). Size: S.
- [x] PROTO-110 · The upload done step offers to annotate the uploaded slides
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 2. After a batch upload the next step of the path is not shown.
  Done when the done step has "Annotate these slides" beside "Run a model", it opens the annotate task stepper with the batch chosen, and a spec covers it.
  Depends on PROTO-064 (an annotate task can be created from its stepper). Size: S.
- [x] PROTO-111 · A reviewer fixes an AI object from the live review card
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 3. `stage-guided-card.tsx` never opens the reasons and its fix buttons do nothing, so the redraw and retype of RSET-007 (the reviewed layer) are unreachable in the viewer people use.
  Done when Disagree opens the reasons in the live viewer, "Redraw the outline" and "Change the type" save through `saveReviewEdit`, the redrawn outline is drawn over the dimmed AI one, Undo clears the edit, a read only reviewer sees no fix buttons, and specs cover a region and a cell on the fake API and one on the real API.
  Depends on PROTO-099 (one progress control, one Submit and engine drawn adjudication). Size: M.
- [x] PROTO-112 · A reviewer edits the current AI outline with handles and the brush
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 4. The owner asked for moving vertices and erasing part, and a full redraw is too coarse for a small fix.
  Done when Enter or a double click on the current AI object in a review task shows the same handles as Annotate, the brush adds to or erases from it, each gesture saves one review edit, "Restore the AI original" clears it, and specs cover move, add, erase and restore.
  Depends on PROTO-111. Size: M.
- [x] PROTO-113 · Every review edit keeps its history
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 5. A save replaces the `review_edits` row and the audit entry has no geometry, so who changed what and from which shape cannot be shown or exported.
  Done when a migration that only adds creates an append only version table with the task, slide, reviewer, object, change kind, class and geometry after the change and the time, every save, clear, split and merge writes one row, `GET .../edits/{object_id}/history` returns them with the AI original first, the object card shows the list, and DB tests prove the rows cannot be updated or deleted by the app role. An ADR records the choice.
  Depends on nothing. Size: M.
- [x] PROTO-114 · The training dataset names the model and counts the edits
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 6. Provenance in the manifest stops at a result set ID.
  Done when each slide in the manifest carries the result set name, model name, model version and source, each feature carries the number of versions and whether its shape, its class or both differ from the AI object, the format version is raised, and the strict model and its tests are updated.
  Depends on nothing. Size: S.
- [x] PROTO-115 · A dataset page with filters and stored versions
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 7. A researcher needs "only agreed", "only edited", one class or some slides, and needs to say later exactly which data trained a model.
  Done when a task has a Dataset page that shows counts by origin and class for the signed off slides, filters by origin, class, slide and "include unchecked" change the counts, "Freeze a version" stores the manifest and the GeoJSON files as write once objects with a number, a note, the filters, who and when and a checksum, the list of versions downloads any of them again byte for byte, patches are made on demand from a frozen version, and API and browser tests cover it. An ADR records the storage and the cost per version.
  Depends on PROTO-109 and PROTO-114 and on decision 169 (what a dataset version is). Size: L.
- [x] PROTO-116 · Reviewers' outlines that differ reach the disagreement queue
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 8. Two different redraws of one object are not noticed today.
  Done when the disagreement rule adds an object whose reviewers' outlines overlap less than the task's threshold, the queue card says "outline differs" and draws each outline in its own colour over the AI one, and DB tests cover equal, close and far outlines for regions and cells.
  Depends on PROTO-113 and on decision 167 (who settles different outlines). Size: M.
- [x] PROTO-117 · The adjudicator settles the shape
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 9. The queue decision stores an answer and a class and no geometry.
  Done when the adjudicator and the owner in the queue can pick one reviewer's outline or draw a new one, it is stored on the decision with who and when, the consensus export uses it and covers cells, and specs cover pick, draw and undo.
  Depends on PROTO-116. Size: M.
- [x] PROTO-118 · A signed off review task becomes a final layer the dataset builder reads
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 10. `annotate_only` shuts review tasks out of the training export, so a doctor's corrections never reach a dataset.
  Done when signing off a review task, or a button on its Dataset page, builds the final layer by the rule of the chosen option (agreed objects as `ai-confirmed`, edited ones as `ai-edited` with their author, adjudicated ones with the adjudicator's outcome, rejected ones as deletions, added ones as `human`), the training dataset and the patch export accept the task, an object left open or unsure is left out and counted, and tests compare the export with the decisions and edits it came from. An ADR records where the final layer lives.
  Depends on PROTO-113 and PROTO-117 and on decision 166 (which task carries training data). Size: L.
- [x] PROTO-119 · Shapes drawn in a review task's Annotate mode belong to the task
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 11. They are saved to the slide wide layer today, so they are in no reviewer's layer and no dataset.
  Done when a shape drawn by an assigned reviewer in a review task is saved with the task, shows as an added object with its person mark in the reviewer's layer and the consensus, stays hidden from other reviewers while blinding holds, and specs cover it.
  Depends on decision 166 (which task carries training data). Size: M.
- [x] PROTO-120 · Split and merge on screen
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 12. OBJ-003 (split, merge and added objects) built the routes and nothing calls them, and Annotate has neither.
  Done when the Select tool splits a selected shape along a drawn line and merges two or more selected shapes, in a review task through the split and merge routes and in an annotate task as one atomic batch that keeps the source numbers, undo restores the original, and specs cover both kinds of task.
  Depends on PROTO-112 and PROTO-113. Size: L.
- [x] PROTO-121 · COCO as a format of the patch export
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 13. The owner named COCO and most detection and instance segmentation trainers read it.
  Done when the patch export can write `annotations.json` in COCO form beside the tiles, with categories from the class snapshot, one polygon per object clipped to its tile and the Parfocal object ID and origin in each annotation, and a test loads it with `pycocotools` and compares areas with the masks.
  Depends on PROTO-115 and on decision 168 (which training format comes next). Size: M.
- [x] PROTO-122 · One spec walks the whole path on the real API
  From `docs/results/2026-11-20-annotate-review-export-path.md` (the path from an uploaded slide to human reviewed training annotations), proposed task 14. The owner's sentence is one flow and nothing proves it end to end.
  Done when an end to end spec uploads a small slide, runs cell detection on a selection, has two reviewers decide and one redraw an outline, adjudicates one disagreement, signs off, freezes a dataset version and checks that the zip holds the redrawn outline with its author letter and the AI original's ID.
  Depends on PROTO-111 and PROTO-115 and PROTO-117 and PROTO-118. Size: M.
- [x] PROTO-128 · The AI cell outlines move with the camera without being redrawn
  The owner found on 2026-11-20 that the Philips-3.tiff slide of an annotate task on the deployed app lags tremendously. Its result set holds 4392 AI cell outlines with 60426 vertices, and `apps/web/src/annotations/ai-layer.tsx` projected every vertex to screen pixels and rewrote every polygon on each camera change, about 60 ms of main thread work per wheel step or pan frame. Keep the outlines in slide coordinates inside one group whose transform follows the camera, with a stroke that does not scale, so a camera move writes one attribute, and at deep zoom hide the full set and draw only the outlines near the view. The numbers are in [the cells slide lag result](results/2026-11-20-cells-slide-lag.md).
  Done when a spec zooms an annotate task slide and sees no polygon `points` rewritten while the outlines grow, and the deployed slide shows far fewer long tasks while zooming and panning.
  Depends on nothing. Size: S.
- [x] PROTO-129 · The overview map marker follows the camera on every slide
  The owner saw on 2026-11-20 on the Philips-3.tiff annotate task slide, focused with `object=T1+` at 37×, that the viewport marker of the overview map sat at the top left corner of the thumbnail while the view was on tissue further down and right. The agent test account could not reproduce it at 1440 by 900 and 1920 by 1080 on the engine route: the tiny crosshair marker sat on the camera centre after wheel zoom, and two specs in `apps/web/e2e/engine-viewer.spec.ts` now check the marker centre against the camera centre after a deep link and after an object focus. Still unknown are the owner's window size, renderer route (the owner's overlay said Viv), whether the map was pinned or moved, and the zoom path. Reproduce with those, then fix `apps/web/src/viewer/stage-minimap.tsx` or `MapViewport` in `packages/ui/src/components/smart-minimap.tsx`.
  Done when the owner's case is reproduced in a spec that fails before the fix and the marker centre stays within 2% of the camera centre after it.
  Closed on 2026-11-29 as not reproducible by decision 187 (what to do with the overview map marker that sat in the wrong corner), option B, and reopened if the owner sees it again. The owner's original message, in the lead session Fix the app's UX inconsistencies and make seeded results real on 2026-11-20 at 20:29 with no screenshot, was "on the same link map is also somehow get's locked to left top corner of square it should probably go to the down right?", on the link of a cells slide (slide 392822d9, since removed by a reseed), followed by "tell it to think about all of it so it doesn't overlap that bad". It may have meant where the map itself sits rather than its marker, which PROTO-131 (every floating part of the viewer stage has a home zone) settled by docking the map bottom right.
  Depends on nothing. Size: S.
- [x] PROTO-130 · Tile range requests on the deployed app answer fast enough for a smooth pan
  On the Philips-3.tiff slide the range requests for `original.tiff` took a p50 of 136 to 797 ms and a p95 of 347 to 1419 ms on 2026-11-20, and the owner's overlay showed a decode p95 of 870.4 ms, which the pool measures from dispatch to settle including the byte relay through the main thread. Find whether the time goes to the tile store, the edge, the range cache or the main thread queue, and check the tile size and the number of decode workers.
  Done when a result file splits the decode time into its parts on the deployed app and the largest part is cut or has its own task.
  Depends on PROTO-128. Size: M.
- [x] PROTO-131 · Every floating part of the viewer stage has a home zone and none overlaps another
  The owner found on 2026-11-20 that the overview map can float in the middle of the stage over tissue and that tooltips and coach bubbles pile on top of it and of each other. Give the overview map, the top stack (context bar, GPU wait, failure alert), the tool rail, the hint bar, tooltips and coach bubbles, the scale bar, the zoom controls, the object focus card, toasts and the compare pane each a fixed home zone, such as the map docked bottom right, hints bottom centre and toasts top right below the stack, keep them clear of each other and of the side panel, and keep a focused object from `object=` uncovered.
  Done when one spec opens an annotate task slide with `object=` at 1024 by 700, 1280 by 800 and 1440 by 900 and finds no two floating parts overlapping and the focused object uncovered, and the zone plan is written in a result file.
  Depends on nothing. Size: M.
- [x] PROTO-132 · A tile's byte requests run together, not one after another
  PROTO-130 (tile range requests answer fast enough for a smooth pan) found on 2026-11-20 that one tile can still need up to 4 byte requests through the range cache, and did not measure whether they run in sequence, which would cost a round trip each. See `docs/results/2026-11-20-tile-request-time.md`. Measure it on the deployed app and, if they are sequential, prefetch or batch them so a tile waits for at most one round trip.
  Done when a result file shows the requests per tile and their overlap before and after, and a unit test in the viewer engine covers the batching.
  Depends on PROTO-130. Size: S.
- [x] PROTO-133 · A reviewed slide submits, cells mode opens and a task's state reads true in the viewer
  From `docs/results/2026-11-20-deployed-walkthrough-v0.29.1.md` (the deployed walkthrough of v0.29.1), new issues 1, 2, 9, 10 and 15 and recheck 16. RT-1 (Showcase case review) shows Open report where Submit should be and stays at 0 of 3 submitted. RT-2 (Cell typing tour) says "no cell sample" beside 12 sampled cells and falls back to Review, and no agent account owns a cell typing task. RT-8 (Tumour annotation), never started, shows a "Signed off, this slide is locked" card. A task address with a slide outside the task stays on "Loading the review". A finished adjudication still reads as open.
  Done when specs cover submitting a reviewed slide, cells mode opening on a task with a cell sample, a never started task showing no lock, a slide outside the task showing a clear notice with a way back, and a finished adjudication reading as done, and the seed gives the first agent account a cell typing task after the next reset.
  Depends on nothing. Size: M.
- [x] PROTO-134 · Signing with single sign-on asks for the sign-in step every time
  From `docs/results/2026-11-20-deployed-walkthrough-v0.29.1.md` (the deployed walkthrough of v0.29.1), new issue 3. "Sign with single sign-on" signs at once with no sign-in step on task sign-off, report sign out and co-sign. A signature must re-prove the signer through the identity provider (a fresh authentication or step-up), as the signing ADRs describe, or say plainly when the app runs without one.
  Done when DB tests prove a sign-off, a sign out and a co-sign are refused without a fresh authentication inside the allowed window, and a spec on the fake API walks the sign-in step for each.
  Depends on nothing. Size: M.
- [x] PROTO-135 · Best in Smart select answers or says why it cannot
  From `docs/results/2026-11-20-deployed-walkthrough-v0.29.1.md` (the deployed walkthrough of v0.29.1), new issue 4. Two embedding calls after a click on Best got no reply in 10 seconds and the tool fell back to Good with no word on why. Find where the call waits (cold GPU, the region change of ADR 0407, gpu pools in any region, the embedding route or the client timeout), make Best show the GPU wait like other GPU calls and answer once warm, and log the wait in the OPS-038 (GPU wait log) format.
  Done when a result file has measured cold and warm Best times on the deployed app, Best shows the wait and then a proposal, and a spec on the fake API covers the slow answer and the refusal.
  Depends on nothing. Size: M.
- [x] PROTO-136 · Counts in the viewer and the reports are true
  From `docs/results/2026-11-20-deployed-walkthrough-v0.29.1.md` (the deployed walkthrough of v0.29.1), new issues 5, 7, 8, 11 and 12. "Cells 18,240" shows on every slide in Review. RT-1 (Every state review) shows 6 slides in one place and 7 in another and 4 or 5 left for the same reviewer. The evaluation comparison says a 1 slide task and a 7 slide task cover the same slides. A read only notice shows an empty name. The case ai-running says its objects are not there and then shows them.
  Done when each count comes from one source and a spec checks it on two different slides or tasks, and the empty name and the ai-running notice have specs.
  Depends on nothing. Size: M.
- [x] PROTO-137 · Every address and notice lands on the right screen
  From `docs/results/2026-11-20-deployed-walkthrough-v0.29.1.md` (the deployed walkthrough of v0.29.1), new issues 6, 13, 14, 16, 17, 18 and 19 and rechecks 4 and 26. The "Objects to adjudicate" notice opens a read only guided slide of the wrong slide. Unknown or misplaced slide addresses, unknown mode and tab values and natural addresses give misleading, blank or not found screens. The person asked to co-sign sees the sender's page. Search loses its words on reload. Opening a report address sends a write. Old project tab names change with no notice. A finished job says "click one for its steps" and shows none. `/sign-in` shows the form to a signed in person, and the project page, reports, co-sign, task wizards, New case and setup pages have no own browser tab name.
  Done when walkthrough-links specs cover each address and notice, and opening a report sends no write.
  Depends on nothing. Size: M.
- [x] PROTO-138 · The seed, the signed report and the wording read right
  From `docs/results/2026-11-20-deployed-walkthrough-v0.29.1.md` (the deployed walkthrough of v0.29.1), new issues 20, 21 and 22 and rechecks 1 and 9. The other two workspaces have an empty clinical project. The signed clinical report prints empty headings. Wording slips remain ("1 slides", "10 reviews not submitted", "1 disagreements not resolved", "Decide 1 objects", "What he gets back"). `/api/status` names no release. A hint setting is still written on every tool change instead of once. Home, the clinical project and My work ask for the thumbnail of Missing file.svs and get 404.
  Done when unit tests cover the plural and pronoun forms, a DB test checks the status names the release, the report hides empty headings, a spec counts one hint write per hint, and the seed fills or removes the empty clinical projects after the next reset.
  Depends on nothing. Size: M.
- [x] PROTO-139 · The production reseed finishes in under 15 minutes
  On 2026-11-20 the reset-production workflow spent over an hour in `parfocal_deploy.reset` on v0.32.2 (seed output from 22:17 to 23:17 UTC and still running when the lead cancelled it at 23:36), and earlier reseeds took 30 to 55 minutes. Each walkthrough uses up seeded examples, so a slow reseed holds up every deployed check. Measure where the seed spends its time against the Neon main branch (likely one round trip per row from the GitHub runner), and batch the writes or run the seed next to the database.
  Done when a result file gives the seed time by phase before and after, and a reseed on the deployed app finishes in under 15 minutes.
  Depends on nothing. Size: M.
- [x] PROTO-140 · A redraw against a kept AI outline reaches the queue, and the task sets its overlap
  PROTO-116 (reviewers' outlines that differ reach the disagreement queue) compares only two redraws. When one reviewer redraws and the other keeps the AI outline, nothing is flagged, because AI cell outlines live in chunk files the queue cannot read cheaply. Store the AI outline beside the first redraw of an object (or read it once per sign-off) so a redraw is compared with the kept AI outline too, and add a control for `outline_overlap` (1 to 99 percent, default 60, ADR 0412) to the review task settings.
  Done when DB tests cover a redraw against a kept AI region and cell below and above the threshold, and a spec changes the overlap in the task settings and sees the queue change.
  Depends on PROTO-116. Size: M.
- [x] PROTO-141 · A reset leaves no tenant objects behind in the slide bucket
  PROTO-139 (the production reseed finishes in under 15 minutes) found on 2026-11-21 that every reset logs "0 tenant objects" deleted, because the seven day bucket lock on `parfocal-dev-eu` refuses each delete of a `t/` key, so tenant objects from every reseed stay in the bucket and the key list the reset walks grows each time. Skip keys younger than the lock age in the reset, and make sure keys older than the lock are removed, by the reset or by a bucket lifecycle rule declared in OpenTofu. Measure how many objects and bytes have piled up first, and log the storage it costs.
  Done when a result file gives the piled up count and bytes, the reset deletes or skips every `t/` key without an error, and a test covers the age rule. Any bucket rule is an additive `tofu apply`.
  Depends on PROTO-139. Size: S.
- [x] PROTO-142 · A reviewer's notes, arrows and rulers stay with the task and nothing changes after sign-off
  PROTO-119 (shapes drawn in a review task's Annotate mode belong to the task) saves regions and cells with the task, but notes, arrows and rulers still save slide wide, where other reviewers can see them while blinding holds. Layer groups also save slide wide and can hold the ids of a reviewer's hidden shapes, the slide export from Annotate leaves task shapes out, shapes saved slide wide before PROTO-119 are not moved, and the API still lets an author change or delete a task shape after sign-off or withdrawal. Save every kind of mark with the task while blinding holds, refuse changes after sign-off in the API, and include task shapes in the slide export.
  Done when DB tests cover the refusal after sign-off and a note hidden from the other reviewer, and a spec draws a note, an arrow and a ruler in a review task and finds them only in the author's layer.
  Depends on PROTO-119. Size: M.
- [x] PROTO-143 · Agree with the rest holds at 200 cells and a failed submit says so
  From `docs/results/2026-11-21-deployed-walkthrough-v0.34.1.md` (the deployed walkthrough of v0.34.1), new issues 1 and 2. Agree with the rest on 200 cells saved 80 and answered 500 for 120 on v0.34.2, and the API answered 500 to other calls for about a minute. "Slide 1 submitted" showed although the submit call answered 500. Find the cause (likely one request or transaction per cell exhausting the database pool), make agreeing with the rest one batched call, and show a failed submit as failed with a retry.
  Done when a DB test agrees with the rest on 1,000 cells in one call within a time bound, a spec shows a failed submit as failed, and the deployed app agrees with the rest on the seeded 200 cell slide with no 500.
  Depends on nothing. Size: M.
- [x] PROTO-144 · Patches and the dataset carry class names and stay small
  From `docs/results/2026-11-21-deployed-walkthrough-v0.34.1.md` (the deployed walkthrough of v0.34.1), new issues 3, 8, 9 and 19. Patches with masks and COCO from a review task held no labels (0 annotations, no category, blank masks, 199 objects dropped as unclassed) because the manifest's class snapshot is empty, and the dataset page shows class IDs instead of names. A patch export of one object wrote 575 MB in 1,115 tiles in 240 s and polled with 409 answers, 110 console errors.
  Done when the class snapshot of a review task's final layer and dataset holds the project classes, a test exports patches with masks and COCO from a review task and finds labelled masks and annotations, the patch export of one object cuts only tiles that object touches, and the job poll stops on a finished or refused job.
  Depends on nothing. Size: M.
- [x] PROTO-145 · Whole slide cell detection starts, and a review shows only its own runs
  From `docs/results/2026-11-21-deployed-walkthrough-v0.34.1.md` (the deployed walkthrough of v0.34.1), new issues 4, 18 and 20. Find nuclei on the whole slide stayed queued for at least 17 minutes on "0 of 0 tiles" and never started. A queued run of another result set shows inside a review. One Best click asks the GPU twice.
  Done when a whole slide run on a seeded slide starts and finishes on the deployed app with its time and GPU cost logged, a test covers a run with no tiles planned, a review lists only its own result set's runs, and one Best click makes one GPU call.
  Depends on nothing. Size: M.
- [x] PROTO-146 · Every way into editing a reviewed object is visible and works
  From `docs/results/2026-11-21-deployed-walkthrough-v0.34.1.md` (the deployed walkthrough of v0.34.1), new issues 6, 7, 12 and 13. "Edit T1 myself in the viewer" from the disagreement queue opens the slide read only. In a 5 point certainty task key 1 saved "Probably not, wrong class Tumor", key 5 did nothing and Disagree offers no Redraw. Handles and brush have no visible way in. After a reload Guided has no way to the opinion questions.
  Done when specs cover editing from the queue, the number keys on 2, 3 and 5 point tasks, a visible Edit shape button opening handles and brush, and the opinion questions after a reload.
  Depends on nothing. Size: M.
- [x] PROTO-147 · An annotate task can be signed off and the seed has a real outline disagreement
  From `docs/results/2026-11-21-deployed-walkthrough-v0.34.1.md` (the deployed walkthrough of v0.34.1), new issues 10, 11 and 17. An annotate task shows no way to sign its slide off, so its dataset could not be reached. The seed has no object with two different outlines and its reviewers left most objects open, so the outline queue and the adjudicator outline pick could not be walked. A task with one reviewer speaks of both reviewers.
  Done when a spec signs off an annotate slide and reaches its dataset, the seed gives the first agent account an outline differs item to adjudicate after the next reset, and the one reviewer wording has a unit test.
  Depends on nothing. Size: M.
- [x] PROTO-148 · Names and wording after an upload and in the task wizard
  From `docs/results/2026-11-21-deployed-walkthrough-v0.34.1.md` (the deployed walkthrough of v0.34.1), new issues 14, 15 and 16. An uploaded slide is called "Slide" instead of its file name, a fresh sign-in lands in Machine Learning Lab rather than the last workspace, and the task wizard has wording slips.
  Done when unit tests cover the upload name and the wizard wording, and a spec signs in and lands in the last used workspace.
  Depends on nothing. Size: S.
- [x] PROTO-149 · The final layer follows the queue decision and the queue shows a single reviewer's edits
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.3.md` (the deployed walkthrough of v0.35.3), new issues 1, 5 and 10. An object the owner rejected in the disagreement queue went into the training data as edited, and a reviewer's retype beat the owner's Agree with the AI. The queue does not show a single reviewer's redraw or retype, and the sign-off window miscounts who resolved what and hides objects nobody decided.
  Done when a DB test builds a final layer after a queue reject and a queue agree over a reviewer's retype and finds the queue's decision in both, a spec shows a single reviewer's redraw and retype in the queue, and a unit test covers the sign-off counts with undecided objects.
  Depends on nothing. Size: M.
- [x] PROTO-150 · Upload and model run jobs tell one story and Run a model offers only served models
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.3.md` (the deployed walkthrough of v0.35.3), new issues 2, 6, 8, 11 and 16. The upload job sat queued for about ten minutes and then said Failed while the slide was usable, and the tray, the notification and the job page disagree. A finished model run shows no steps, no GPU time and sends no notice. Find nuclei starts with one click and says "0 of 0 tiles" while it waits. Run a model picks a slide whose file is missing, and its only model is not served, so it always fails.
  Done when tests show an upload job turns done when its slide is ready and every screen reads the same state, a finished run lists its steps and GPU seconds and sends a notice, the waiting run says it is starting, Run a model lists only served models and skips slides with no file, and the deployed app shows a fresh upload as done.
  Depends on nothing. Size: M.
- [x] PROTO-151 · Review and annotate panels keep their controls in reach
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.3.md` (the deployed walkthrough of v0.35.3), new issues 3, 7, 9, 12 and 13. With 200 cells the grid's count and its Agree with the rest button sit behind the top bar. The annotate sign-off card sits under 4,393 object rows. A key press while the adjudicator draws decides the object and drops the outline, and that screen has no Finish button. A task opens on a slide already submitted. Guided review is wider than a phone screen.
  Done when specs cover the grid header at 200 cells, the sign-off card above a long object list, keys ignored while drawing with a visible Finish, a task opening on its first open slide, and guided review at 375 px width.
  Depends on nothing. Size: M.
- [x] PROTO-152 · The evaluation report of a cell task counts its cells and names their types
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.3.md` (the deployed walkthrough of v0.35.3), new issue 4. The evaluation report of a cell task says the task has no cells and calls every cell "Unclassified cell".
  Done when a test builds the report of a seeded cell task and finds its cell count and type names.
  Depends on nothing. Size: S.
- [x] PROTO-153 · Round four slips, noise and the partly fixed items
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.3.md` (the deployed walkthrough of v0.35.3), new issues 14 and 15 and the partly fixed rechecks of round three issues 11, 19 and 20 and round two items 9 and 22. Console and network noise, small slips in numbers and words such as "about 0 min left" and "1 disagreements resolved", the seeded reviewers deciding only the first region, the leftover dataset page items, a Best click one second after picking Best sending two embedding calls, and the read only banner of a task never started.
  Done when unit tests cover each wording fix, a spec opens the main screens with no console errors, the seed's reviewers decide most objects, and a test shows one Best click right after picking Best sends one call.
  Depends on nothing. Size: M.
- [x] PROTO-154 · Sign-off export, the report appendix and a fresh sign-in for annotate sign-off
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.8.md` (the deployed walkthrough of v0.35.8), new issues 1, 2 and 5 and the partly fixed recheck of round four issue 4. "Download 3 files" in the sign-off window downloads nothing. The report appendix calls disagreed cells "Not sure". An annotate sign-off asks for no fresh sign-in, unlike a review sign-off under ADR 0410 (a signature needs a sign-in within 5 minutes). What the recheck left of the cell task report.
  Done when a spec downloads the three files from the sign-off window, a test builds the appendix with agreed, disagreed and unsure objects and finds each named right, and a test refuses an annotate sign-off without a fresh sign-in.
  Depends on nothing. Size: M.
- [x] PROTO-155 · A run's page speaks plainly and its estimate fits the slide
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.8.md` (the deployed walkthrough of v0.35.8), new issues 4 and 6 and the partly fixed recheck of round four issue 6. The run's step list shows raw keys and wrong figures such as "11 mm²" and "1 cells", and the estimate said about 17 minutes for a run of 100 seconds.
  Done when unit tests cover each step's label and figures and the estimate for a small and a large slide.
  Depends on nothing. Size: S.
- [x] PROTO-156 · The lock warns and hides the page, and opening a page writes nothing
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.8.md` (the deployed walkthrough of v0.35.8), new issues 9, 10 and 11. The idle lock gives no warning before it locks and only blurs the page. Two calls the app expects to fail still go out. Opening a Preferences section or a draft report writes to the server.
  Done when a spec sees the warning before the lock and no slide or patient text in the locked page, and specs open Preferences and a draft report with no write and without the two calls.
  Depends on nothing. Size: S.
- [x] PROTO-157 · Round five small slips
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.8.md` (the deployed walkthrough of v0.35.8), new issues 7, 8 and 12 and the partly fixed recheck of round four issue 15. A case has no link on the project page, the slide counter restarts after a submit, and the remaining number and word slips.
  Done when unit tests or specs cover each item.
  Depends on nothing. Size: S.
- [x] PROTO-158 · A result import notice, GPU seconds for Best and names for hand drawn outlines
  Left over from PROTO-157 (round five small slips), from `docs/results/2026-11-21-deployed-walkthrough-v0.35.8.md` issues 12 and 15. Importing a result set sends no notification, which needs a new notification kind. A Best embedding records no GPU seconds, so ai usage and Admin cannot show them. Hand drawn outlines list as M1 and M2 while one click and model objects use their class letter.
  Done when a test sends the import notice, a test finds an ai usage row with GPU seconds after a Best embedding, and a unit test names a hand drawn outline by its class like other objects, or the owner is asked in `docs/decisions.md` if the naming is a real product choice.
  Depends on nothing. Size: M.
- [x] PROTO-159 · Round six slips after the v0.35.12 walk
  From `docs/results/2026-11-21-deployed-walkthrough-v0.35.12.md` (the deployed walkthrough of v0.35.12), new issues 1 to 7. The decisions CSV of the sign-off window says "unclassified" for every cell while the report and dataset name the types. The top bar Upload button on a project's upload page opens the first project and drops the picked files. A slide outside an annotate task opens with no notice and two 404 calls, and one outside a review task makes three 404 calls. Guided review opens a 15 µm region at 297× as a blur and the first coach bubble covers the object. /objects answers 409 with console errors while a new task prepares. Picking Best and then clicking makes two GPU calls on the deployed app. The run notice says "pathosam-hovernext v1.2", the job counts 16 units against 11 tiles, the import job reads running after its notice, and the walk's project says "100% reviewed".
  Done when unit tests or specs cover each item and the next deployed walk finds none of them.
  Depends on nothing. Size: M.
- [x] PROTO-160 · A review task takes drawn and one click objects
  Decision 171, answer A, and [ADR 0430](adr/0430-a-review-task-takes-drawn-and-one-click-objects.md) (a review task takes objects drawn by hand or with one click tools). The task wizard lists a slide's hand drawn and Smart select objects as a source beside its AI result sets instead of greying the slide out with "no". The review stage, the disagreement queue, the final layer and the dataset treat them like AI objects, and each keeps who drew it and with which tool.
  Done when an API test creates a review task from a slide's drawn objects and a DB test builds its final layer after a review, a spec picks drawn objects in the wizard on the fake API and a reviewer agrees, disagrees and fixes one, and the deployed app reviews a drawn outline end to end.
  Depends on nothing. Size: L.
- [x] PROTO-161 · The disagreement queue keeps a reviewer's new type
  Decision 173, answer A, and [ADR 0431](adr/0431-the-queue-can-keep-a-reviewers-new-type.md) (the disagreement queue can keep a reviewer's new type). On an object a reviewer retyped, the queue offers a third answer, "Keep with the reviewer's type", which keeps the settled outline with the reviewer's class and counts the object as edited.
  Done when a DB test builds a final layer after the new answer and finds the reviewer's class, the frozen dataset and the consensus export carry it, a spec shows the answer only on a retyped object on the fake API, and the deployed queue keeps a seeded retype.
  Depends on nothing. Size: M.
- [x] PROTO-162 · A drawn outline takes its kind letter and a person mark
  Decision 174, answer A, under [ADR 0071](adr/0071-object-id-grammar.md) (object IDs are a kind letter and a per-slide number). An outline drawn by hand or with one click tools takes the letter of its kind and the person mark, such as T7⁺ for a region and C3022⁺ for a nucleus outline, in the Objects tab, the review card, exports and search. M stays for rulers.
  Done when unit tests name a drawn region and a drawn nucleus outline with the person mark and a ruler with M, an export test writes the ASCII form `T7+`, and the deployed Objects tab lists a drawn Tumor outline as T⁺ and not M.
  Depends on nothing. Size: S.

- [x] PROTO-163 · Drawn objects read as drawn in the queue, sign-off and export
  The deployed walk of 2026-11-22 found AI wording on a review of drawn outlines. The wizard keeps the AI result set's default task name after the source switches to drawn outlines. The queue's Decide panel says "the reviewer vs AI" and "Agree keeps the AI's call" and shows an AI class with score 0.0, and the default five point question starts with "The AI's claim". The export labels drawn objects "ai-confirmed" and "ai-edited", and the sign-off page shows sensitivity, precision and Dice for a task with no AI result. Name the drawer and the tool instead of the AI, give drawn objects their own export origin, and hide model scores when the task has no AI result.
  Done when a spec on the fake API reviews drawn outlines and finds no AI wording in the wizard, queue and sign-off, an export test writes the drawn origin, and the deployed app shows the same.
  Depends on PROTO-160. Size: M.

- [x] PROTO-164 · Every opinion form and screen reads as drawn on a drawn task
  PROTO-163 (drawn objects read as drawn in the queue, sign-off and export) rewords only the template's default opinion form, and it was checked only where the deployed walk looked. The owner asked on 2026-11-23 for the drawn wording everywhere. Any opinion form shows "the drawn outlines" instead of "the AI result" on a drawn task, worded when it is shown or per task, never by rewriting stored form text that AI tasks share or anything a signed evaluation checksums. Every other string a drawn task can reach, including emails, notifications, the reviewer's screens and the adjudicator, reads as drawn.
  Done when a spec shows a custom opinion form in drawn wording on a drawn task and unchanged on an AI task, the sweep lists what it changed and what it left alone on purpose, and the deployed app shows a drawn adjudication in drawn wording.
  Depends on PROTO-163. Size: M.
- [x] PROTO-166 · A preparing review answers a waiting state, and job counts and states read true
  Left from PROTO-159 (round six slips after the v0.35.12 walk). While a new task prepares its review order, `/objects` answers 409 and the page polls it, which logs console errors on every poll. Answer 200 with a preparing state and an estimate instead, and let the page show it. A whole slide run said 16 units against 11 tiles, an import job still read running after its done notice, and a task said 100% reviewed while counting slides, not objects. Make each count and state match what happened, with the unit named.
  Done when an API test gets the preparing state with no 409, a browser spec finds no console error while a task prepares, and unit tests cover the run units, the import job state after its notice and the reviewed percentage wording.
  Depends on PROTO-159. Size: S.
- [x] PROTO-165 · The Dataset page lists a task's patch exports with their downloads
  On 2026-11-23 the lead found that the seeded COCO export of "Every outcome review" from TEST-058 (the seeded COCO patch export downloads a real zip) is cut and stored, but no screen shows it. The Dataset page shows only an export started from its own dialog in the current session, the jobs window has no patch download, and `/api/me/jobs` lists only the caller's own jobs. So an export started by a colleague, or before a page reload, cannot be found. Add a list route for a task's patch exports (who started it, the version, format, state and size) and show them on the Dataset page with a download for each finished one.
  Done when an API test lists the seeded export for the agent account, a browser spec on the fake API downloads a listed export after a reload, and on the deployed app the agent account downloads the seeded COCO export of "Every outcome review" from the Dataset page.
  Depends on TEST-058. Size: S.

- [x] PROTO-167 · Round seven slips from the deployed walk of v0.46.0
  From docs/results/2026-11-23-deployed-walk-v0.46.0.md. After the GPU answered Best at 26 s, the Smart select chip read only "Outlining" for 35 s with no wait or progress, so say what it is doing or make the step faster. RT-11's evaluation JSON lists its 30 cells under one class "unclassified" while its decisions and objects CSVs name Immune and Stroma, so the evaluation must use the cell classes too. Privacy and session reads "1 other devices are signed in", so make the count plural only when it is not one.
  Done when each slip has a test, and a deployed check shows the Outlining step, the evaluation classes of a cell task and the singular device line.
  Depends on nothing. Size: S.
- [ ] PROTO-168 · A queued whole slide run starts within its promised time
  The deployed walk of v0.46.0 started a 2 tile PathoSAM + HoVer-NeXt run on synthetic-zlib.ome.tiff at 22:09:37 UTC with the dialog promising About 2 min and 0 runs ahead. /api/me/jobs read queued with 0 units until about 22:28, then the run finished both tiles in about 30 s. Modal main showed parfocal-gpu-pool with 1 task the whole time, and the v0.47.0 deploy ran from about 22:11 to 22:27, so the wait may come from the deploy replacing the dispatcher or the pool. Find the cause from the run's timestamps and the Modal logs, make a queued run start when the pool is free (including after a deploy), and make the dialog's estimate and the job's state say why it waits.
  Done when a test reproduces the cause, and a deployed run of a small slide starts within the dialog's estimate, recorded with its cost.
  Depends on nothing. Size: M.
- [x] PROTO-169 · Skeletons take the shape of the page they stand for
  The owner found on 2026-11-25 that the Clinical report page loads with a skeleton of label and field rows, like a form, while the page itself is a header, a sign-out banner and a white report sheet, and that some forms show skeletons that do not match their shape either. DS-015 (skeletons and placeholders that hold space) and SHELL-022 (skeletons that fit each page) meant to prevent this. Give the report page a skeleton of its header, banner and sheet, then sweep every page and form that shows a skeleton and fix each one whose blocks do not line up with what replaces them.
  Done when a browser spec compares skeleton and loaded layout boxes on the report page and the forms the sweep fixed, and the log lists every skeleton the sweep checked.
  Depends on nothing. Size: M.

- [x] PROTO-170 · The page header takes less height
  The owner found on 2026-11-25 that the page header takes too much of the screen, and confirmed it is the page header and not the global top bar. On the Clinical report page the header block (breadcrumb, title, subtitle and the locked line) fills about 220 of 1011 screen pixels below the global top bar before the content starts. Make the shared page header compact, for example by joining the breadcrumb and title and folding the locked line into the subtitle, on every page that uses it, and leave the global top bar as it is.
  Done when a browser spec measures the content start on the report page and two other pages below a target recorded in the log, and Storybook shows the header in its new height.
  Depends on nothing. Size: M.

- [x] PROTO-171 · The downloaded report PDF matches the on-screen report
  The owner found on 2026-11-25 that Download PDF on the signed Showcase case report gives a different document from the one on screen. The screen shows a surgical pathology report with the laboratory heading, accession and reported date, specimen, final diagnosis and the synoptic block with its ICCR, CAP and TNM standards. The PDF shows a plain "Clinical report" list of specimen, category, suggested pN, nodes examined, extranodal extension "na", final diagnosis and deposits "Not stated", with raw values and no heading or signature. Render the PDF from the same report model and layout as the preview, so it carries the same sections, labels and values, as REPORT-009 (idea: PDF rendering) describes, without taking on all of that idea.
  Done when a test renders the PDF of a signed report and finds the preview's headings, labels and values in its text and no raw codes such as "na", and the deployed Showcase case downloads a PDF that matches its preview.
  Depends on nothing. Size: M.
- [x] PROTO-172 · Report PDFs from the templates are laid out like a designed report
  The owner found on 2026-11-25 that the reports in the templates are broken too. The sample evaluation report Cell_typing_study_sample.pdf, opened in the PDF preview, prints as unstyled HTML: a default serif font, heavy boxed tables, "Project:" and "Checksum: sha256:sample" lines in body text, and pages whose thumbnails show the content crowded into the top corner of an empty sheet. The sample comes from apps/api/src/parfocal_api/report_template.py and the preview is apps/web/src/screens/evaluation/pdf-overlay.tsx. Give every report a template can produce, sample or real, the app's report layout and type: a heading block, a metadata table, styled tables and A4 margins that fill the page, from the same model as the on-screen report. Do it together with PROTO-171 (the downloaded report PDF matches the on-screen report) if they share the renderer.
  Done when a test renders each template's sample PDF and checks its fonts, margins and table styling against the on-screen report, the PDF preview spec still passes, and the deployed templates page shows a laid out sample report.
  Depends on nothing. Size: M.

- [x] PROTO-173 · J and Shift+J step through review objects reliably
  The owner found on 2026-11-25 that J (next object) and Shift+J (previous object) do not work properly while reviewing. The keys are bound in apps/web/src/screens/review/object-keys.ts through the review device intents, which skip a press inside a layer such as a popover or toast and map the key through mapInput, so a focused field, an open edit mode, the Move points tools or a stale binding may swallow or misroute them. Reproduce on the deployed review queue, name the cause in the log, and make J always move to the next object and Shift+J to the previous one in list order, wrapping or stopping at the ends as the hint says, in every review mode where the hint lists them.
  Done when a browser spec on the fake API presses J and Shift+J through a list of objects, including after a decision, while an outline edit mode is open and after a toast, and lands on the expected object each time, and the deployed queue does the same.
  Depends on nothing. Size: S.

- [x] PROTO-174 · Outline edits in review are a draft saved once, with points added and removed
  The owner found on 2026-11-25 that Move points in review saves on every drag, which spams the API, and that the server's self-intersection check rejects the in-between shapes an outline must pass through while points move one by one ("The shape is not valid: Self-intersection[...]"). The owner also wants to add and remove points, and asked Fable for the best design. Fable's advice of 2026-11-25, which this task follows: Move points edits a draft ring in the browser and sends one request on Done, Enter or stepping to another object, and Esc discards it, so no debounce is needed. Crossings are allowed while editing, a client check draws the crossing edges in red with "Outline crosses itself", Done is off while a crossing exists, and stepping away asks to fix or discard. Nothing repairs a shape on its own, because a repaired bowtie becomes two shapes, which is a Split, and the server keeps its validity check as the backstop with no API change. Done goes through saveFix, so the reviewer reaches the reasons step and gets the undo toast, and the decision on the object is not touched. Points are added by dragging a ghost midpoint on a hovered edge and removed with Alt+click or Backspace and Delete on a selected point, never below 3, with the pure helpers of apps/web/src/annotations/reshape.ts from ANN-035 (Figma style point editing) ported to rings. Backspace must remove a point while editing instead of deleting the object, as AiLayer does today. Cmd+Z and Shift+Cmd+Z step through the draft. Fix two bugs Fable found on the way: put in apps/web/src/viewer/stage-review-fixes.ts has no error handler, so a rejected outline still shows as saved, and outlines over 32 points are simplified on entering edit, so the first move rewrites the whole AI outline. The files are apps/web/src/annotations/ai-layer.tsx, ai-edit.ts and reshape.ts, and apps/web/src/viewer/stage-shape-edit.tsx, stage-review-objects.tsx and stage-review-fixes.ts.
  Done when a browser spec on the fake API drags points through a crossing and back with no request until Done, sends exactly one outline on Done, adds and removes a point, undoes a step, sees Done off and the red edges on a crossing outline, sees a rejected outline reported instead of saved, and keeps an outline of more than 32 points unchanged where it was not moved, and the deployed review does the same.
  Depends on nothing. Size: M.

- [x] PROTO-175 · Add what the AI missed fits the task and can be turned off
  The owner found on 2026-11-25 that guided review offers "add something the AI missed" on a tumor outline task, where it makes little sense in its current form, and that nothing turns it off. In apps/web/src/screens/review/guided-review.tsx the button only shows a prototype toast ("Draw around what the AI missed. It becomes T..+ (prototype)") and draws nothing. Make it a task setting the task owner chooses in the task wizard, worded per object kind (a missed region on outline tasks, a missed cell on cell tasks), hidden when the setting is off, and when on, let the reviewer really draw the missed object, saved as a drawn object with the person mark.
  Done when a browser spec on the fake API hides the button on a task with the setting off, and on a task with it on draws a missed region that is saved and listed after a reload, and the deployed review shows no prototype toast anywhere.
  Depends on nothing. Size: M.

- [x] PROTO-176 · Guided review reaches the final form as soon as every object is checked, and goes back from it
  The owner found on 2026-11-25 that moving to the final opinion form in guided review is unreliable. It lags behind every object being checked, and once it shows there is no way back to fix an object. In apps/web/src/screens/review/guided-review.tsx the form opens only through advance when auto advance is on and finds no open object, or through Submit, and goTo hides it again. Open the form right after the last open object is decided whether auto advance is on or not, without waiting for saves to return, keep a way back from the form to the object list and to any object (a back button, the list and J or Shift+J), and return to the form with its answers kept.
  Done when a browser spec on the fake API decides the last object with auto advance on and off and sees the form at once, goes back from the form to change one object, comes back and finds the form answers kept, and the deployed guided review does the same.
  Depends on nothing. Size: S.

- [x] PROTO-177 · The disagreement queue's Decide panel fits its column
  The owner found on 2026-11-25 that the Decide panel in the disagreement queue (apps/web/src/screens/disagreements/queue-screen.tsx) overflows its column. With "T2 on CMU-1-Small-Region.svs" in the heading, the "the reviewer vs AI" chip and the five decision buttons from Certainly not to Certainly run past the panel's right edge and are cut off. Let the heading wrap or truncate the slide name with its full name on hover, keep the buttons inside the panel at every supported width, and check the rest of the queue for the same overflow.
  Done when a browser spec on the fake API with a long slide name finds the chip and every decision button inside the panel at the narrow and wide viewport sizes, and the deployed queue shows the same.
  Depends on nothing. Size: S.

- [x] PROTO-178 · The adjudication slide view opens bigger and its magnification bar fits
  The owner found on 2026-11-25 that the slide view in the disagreement queue (apps/web/src/screens/disagreements/disagreement-stage.tsx inside queue-screen.tsx) is too small for adjudication, and that its magnification bar (packages/ui/src/components/magnification-bar.tsx) does not fit it. The scale bar's "10 µm" overlaps the 20× stop, the "86× digital · 0.1" reading is cut off and the brightness control is clipped at the right edge. Let the adjudicator open the slide bigger, as an expanded view that keeps the reviewers' outlines and the Decide panel within reach, or as the full viewer with the disagreement's outlines and a way back to the same row. Make the magnification bar collapse or drop stops in order at narrow widths so nothing overlaps or clips, in the queue and in every other place it is used.
  Done when a browser spec on the fake API opens the bigger view from a queue row, sees the reviewers' outlines there, decides and returns to the next row, and measures the magnification bar with no overlapping or clipped parts at the queue's width and at 360 px, and the deployed queue shows the same.
  Depends on nothing. Size: M.

- [x] PROTO-179 · An empty project and every other table outside Admin show an empty state
  The owner found on 2026-11-25 that a new project with 0 slides shows only the header row of its Slides table (apps/web/src/screens/project/slides-tab.tsx), with nothing below it. Show an empty state there that says the project has no slides yet and offers Upload, the drop target and a link to a remote source, and one per filter, such as "No slides need review" on Needs review. Then sweep every other table and list outside Admin (review tasks, cases, result sets, objects, dataset exports, my work and the rest) and give each its own empty state. ADMIN-014 (Admin tables show an empty state) covers the Admin tables.
  Done when a browser spec on the fake API shows the empty state on a new project's Slides tab with a working Upload, on one filter with no match and on the Review tasks tab, the log lists every table the sweep checked, and the deployed app shows the same on a new project.
  Depends on nothing. Size: M.

- [x] PROTO-180 · The Smart select and Auto region bars stay one compact row with the mock's model picker
  The owner found on 2026-11-25 that the Smart select bar (apps/web/src/annotations/smart-layer.tsx) grows to three rows when it shows a long status chip such as "You stopped waiting for Best, Good outlined this view. Click again to ask Best again", next to "Outline found", "nuclei · 0.5 µm" and "1 found". Keep the bar to one compact row of proposals, Good or Best, hover preview, the found count and Discard and Accept, with a short state word in place of a sentence. Show any longer message or error once as a toast that closes on its own, and keep its full text in the toast, not in the bar. The owner found the same on 2026-11-25 in the Auto region bar, which wraps Accept as other onto a second row next to Good and Best, "Tile 5 of 12 · 47 found", "nuclei · 0.5 µm" and "64 found", and asked why the bars use a Good and Best switch instead of the mock's model selector. Replace Good and Best in both bars with the model picker dropdown from packages/ui/src/components/model-picker.tsx, which the Run a model window already uses, showing each model's name, description, speed and cost, with the chosen model kept per person. Fold tile progress and found counts into one short reading in the bar.
  Done when a browser spec on the fake API stops a Best request and measures the bar at one row with the message shown in a toast, measures the Auto region bar at one row while it runs over tiles, picks a model from the dropdown in both bars and sees its description, and an error from the model shows as a toast with the bar unchanged in size, and the deployed Smart select shows the same.
  Depends on nothing. Size: S.

- [x] PROTO-181 · Smart select queues clicks made while the model works
  The owner asked on 2026-11-25 for the click queue the POC had: while a Smart select request runs, each new positive or negative click is kept in order, drawn at once as a numbered dashed marker, and sent when the model is free, so a reviewer can place many points without waiting. In the app (apps/web/src/annotations/smart-layer.tsx) clicks made while a request runs are dropped. The POC does it in /Users/yuriifedas/WebstormProjects/poc/src/segment/controller.ts (point puts a marker in queued and runs it through a serial enqueue, undoPoint removes the last queued marker first), src/annotations/overlay.ts (drawQueuedMarker, a dashed ring with its order number) and src/ui/toolbar.ts (the status shows "N queued"). Write it fresh for the app: queue clicks and boxes in order, draw them numbered, show the queued count in the Smart select bar's state word, let Undo and Backspace remove the last queued point before the sent ones, let Discard and Esc clear the queue, and send the queued points together in one request when that gives the same result as one at a time, so a burst of clicks costs one model call.
  Done when a browser spec on the fake API with a slow model places five points during one request, sees five numbered markers and "5 queued", undoes one, and gets the outline from the other four with the request count it expects, and the deployed Smart select does the same.
  Depends on nothing. Size: M.

- [x] PROTO-182 · Found cells show their type color and are typed automatically
  The owner found on 2026-11-25 that cells outlined with Smart select in Annotate all draw in the same light blue, with no class color and no cell type shown, and asked where the automatic typing went. The app has it: apps/web/src/aiseg/accept-typing.ts sends accepted Smart select outlines through typeAccepted in apps/web/src/annotations/use-proposals.ts to the typer runner from OPS-025 (the viewer typing tool on a GPU typer runner), but nothing on screen shows that it ran, what it answered or that it failed. Find why the outlines in the owner's view carry no type, which may be Accept as other, a typer that did not answer or a layer that draws every outline in the selection color. Draw each cell in its class color, show its type and the typer's confidence on hover and selection, show a short state while the typer works, report a failure in a toast, and let the reviewer change a type with the class keys 1 to 4. The owner also asked on 2026-11-25 for an option to pick automatic typing on the fly: a switch in the Smart select bar, kept per person, that types each cell as soon as it is found or accepted when on and leaves cells for the reviewer to type by key when off, with the typer model to use picked there too when more than one is available.
  Done when a browser spec on the fake API turns automatic typing off and finds new cells untyped, turns it on mid session and finds the next cells typed at once, and accepts three Smart select cells, sees them typed by a fake typer and drawn in three class colors with their type on hover, sees a typer failure as a toast, changes one type with a key, and the deployed Annotate types and colors cells found on a real slide, recorded with the typer's time and cost.
  Depends on nothing. Size: M.

- [x] PROTO-183 · Tool tooltips on the viewer rail are readable
  The owner found on 2026-11-25 that the tooltip of a tool on the viewer's left rail is unreadable. On Select · M the description "Drag on empty tissue for a marquee. ⇧ adds to the selection. Double-click an edge to add a point" is pale grey on a light grey card over a dark app, so it barely shows. The text comes from apps/web/src/screens/viewer-tools/rails.ts. Give rail tooltips the app's dark popover surface with body text that passes WCAG AA contrast (4.5 to 1), keep the tool name and key on top and the description under it, and check every other tooltip in the app with the same component.
  Done when a unit or browser test measures the tooltip text contrast at 4.5 to 1 or more in dark and light themes, a Storybook story shows the rail tooltip, and the deployed viewer shows a readable Select tooltip.
  Depends on nothing. Size: S.

- [ ] PROTO-184 · Drawn objects live in a Figma style layers tree
  The owner found on 2026-11-25 that the cells drawn in Annotate show as one long flat list whose rows cannot be clicked, and that the list shows a disclosure arrow but does not behave like layers. ANN-015 (layers tab), ANN-016 (grouping rules) and PROTO-066 (layer groups are saved and can be renamed, deleted and filled) built the pieces in apps/web/src/annotations/layers-panel.tsx, layers.ts, grouping-rules.ts and saved-groups.ts, where objects move to a layer only through buttons. Merge the object list and the layers into one tree that works like the layers panel in Figma or Photoshop: click a row to select and fly to its object, Shift and Cmd click to select many, expand and collapse groups, drag rows to reorder them or move them into and out of groups, Cmd+G to group the selection and Shift+Cmd+G to ungroup, rename by double click, show and hide and lock per row and per group, and keep a long list fast with virtual scrolling and groups collapsed by class. Consult Fable on the design before building, and record Fable's advice and the choices made in the log or an ADR if it sets a rule for later tasks: how drawn and AI objects and the class grouping fit one tree, what a group means for export and review, and how the tree behaves with thousands of cells.
  Done when a browser spec on the fake API clicks a row and sees its object selected on the slide, drags two cells into a new group made with Cmd+G, collapses and renames it, reloads and finds the tree kept, scrolls a list of 5000 cells without a long frame, and the deployed Annotate does the same.
  Depends on nothing. Size: L.

- [x] PROTO-185 · The region picked for Auto region stays on screen, animated, while it is processed
  The owner found on 2026-11-25 that the region drawn for Auto region (apps/web/src/annotations/auto-layer.tsx) disappears as soon as it is drawn and nothing shows where the model is working until results arrive. Keep the drawn region on the slide while it is processed with a calm animated outline, such as marching ants or a slow pulse, and light up each tile as it is done, so the reviewer sees what is being processed and how far it got. Stop the animation when results arrive, on Discard and on failure, where the outline turns to the error color with the message in a toast, and respect reduced motion with a still dashed outline. Use the same treatment for a Smart select box while its request runs.
  Done when a browser spec on the fake API with a slow model draws a region, finds the animated outline and the done tiles while it runs and no outline after the results, a reduced motion run shows the still outline, and the deployed Auto region shows the same.
  Depends on nothing. Size: S.

- [x] PROTO-186 · The whole slide map is sharp at its size
  The owner found on 2026-11-25 that the Whole slide map (Z, apps/web/src/viewer/viewed-peek.tsx) looks blurry. It reuses the small minimap picture from useMinimapImage in apps/web/src/viewer/stage-minimap.tsx, the slide thumbnail or else the overview, and stretches it to a near full screen dialog. Give the map a picture sized to the dialog times the device pixel ratio, read from the pyramid level that fits or rendered through the viewer's own tiles, shown over the small thumbnail while it loads, and cached per slide. Keep the small minimap on the thumbnail. The seen, AI area, checked and you are here overlays must still line up with the sharper picture.
  Done when a browser spec on the fake API opens the map and finds its picture at least as many pixels wide as the dialog times the device pixel ratio with the overlays aligned to a known region, and the deployed map of a CAMELYON16 slide is sharp, compared by number against the old one with shot --against.
  Depends on nothing. Size: S.

- [x] PROTO-187 · The Comments tab header fits the side panel
  The owner found on 2026-11-25 that in the viewer's Comments tab (packages/ui/src/components/comments-tab.tsx) the Open and Resolved switch runs past the right edge of the side panel, so "Resolved 1" is cut off, because "Threads on CMU-1-JP2K-33005-v2.zip" wraps onto two lines beside it. Put the switch on its own row under the title or shorten the title to the slide name truncated with the full name on hover, so the switch always fits, and check the thread rows of the same tab, where the type chip and the "Pin" title repeat the same word, for the same overflow and for a clearer title.
  Done when a browser spec on the fake API with a long slide name finds the whole switch inside the panel at the narrowest panel width, a Storybook story shows the tab with a long name, and the deployed Comments tab shows the same.
  Depends on nothing. Size: S.

- [x] PROTO-188 · Comment boxes drop the Enter posts hint
  The owner asked on 2026-11-25 to remove the line "Enter posts, Shift+Enter adds a line" under the comment box. It is shown in apps/web/src/annotations/pin-layer.tsx (the box of a new pinned thread) and packages/ui/src/components/thread-popover.tsx (a reply in a thread popover). Remove the hint from both and from any other comment box that shows it, keep Enter posting and Shift+Enter adding a line, and drop the unused strings from the locale files.
  Done when a browser spec on the fake API opens a new pin and a thread reply and finds no hint line, and still posts with Enter and adds a line with Shift+Enter.
  Depends on nothing. Size: S.

- [x] PROTO-189 · Comment on objects, selections, regions and layers, and reach what a comment mentions
  The owner found on 2026-11-25 that with a cell or object selected on the slide there is no way to comment on it there, and that regions and selections cannot be commented on at all. Today an object comment is written only in a side panel ("Comments on this object" in review, guided review and the cells panel), and the comment tool (C, apps/web/src/annotations/pin-layer.tsx) drops only point pins. The threads table already accepts object, roi and shape anchors (apps/api/src/parfocal_api/tables/threads.py). With one or more cells, objects or drawn shapes selected, C, the context bar and the right click menu open a comment box beside the selection on the slide, anchored to the object ID for a result object, to the shape for a drawn one, and to the selection's outline for several. With nothing selected, a click with the comment tool pins a point as now and a drag draws a box anchored as a region. Every such thread shows its anchor on the slide, lists in the Comments tab with its kind and flies to its anchor, and appears in that object's side panel thread too. Rename "New comment on an ID" in the Comments tab to say what it does. The owner also found on 2026-11-25 that a pin dropped on a drawn cell opens a thread headed by the cell's card ("T170⁺ · Unknown class", area and perimeter), yet the thread is saved as a point pin and listed in the Comments tab as "Pin" twice, so it is unclear what is commented on. A click with the comment tool on an object or shape anchors to that object or shape, the box says before posting what it will attach to ("Comment on T170⁺") with a way to pin the point instead, and the Comments tab lists the thread by its object ID and kind, never "Pin Pin". The owner added on 2026-11-25 that the same must work for layers and groups and that everything a comment mentions must be reachable. A row of the layers panel, or of the tree PROTO-184 (drawn objects live in a Figma style layers tree) builds, opens a comment on that layer or group from its right click menu and with C, anchored by a new layer anchor kind added to the threads table by an additive migration, and the thread shows on the row. Object IDs, layer and group names, region and selection anchors and slide names written in a comment, picked from an @ or # suggestion list while typing or typed as an ID such as T2·C145, become links that fly to the thing and select it, and the Comments tab and notifications use the same links.
  Done when a browser spec on the fake API comments on a selected cell, on a selection of three cells, on a layer from its row and on a dragged region from the slide, follows a mentioned object ID and a mentioned layer from a comment to their place on the slide, drops the comment tool on a drawn cell and finds the thread listed under that cell's ID, finds each thread in the Comments tab with the right kind, flies back to each, finds the cell's thread in its side panel, and the deployed viewer does the same.
  Depends on nothing. Size: L.

- [x] PROTO-190 · The viewer's slide switcher fits its popover
  The owner found on 2026-11-25 that the "Slides in this project" popover under the slide name in the viewer's top bar (apps/web/src/viewer/live-slides-popover.tsx, with the review variant in apps/web/src/screens/review/review-top-popovers.tsx) is cut off on the right. The selected row's result set count is clipped, a control after the count is hidden past the edge, and the footer's Compare and upload buttons run out of the popover. Size the popover to its content within the window, let slide names truncate with the full name on hover, keep each row's count and controls inside, and wrap or shorten the footer so all its buttons show.
  Done when a browser spec on the fake API opens the switcher with a long slide name and finds every row control and footer button inside the popover at the narrow and wide viewport sizes, and the deployed viewer shows the same.
  Depends on nothing. Size: S.

- [x] PROTO-191 · Adding a result set from the viewer is designed with Fable and matches the import
  The owner found on 2026-11-25 that Add a result set in the viewer's Result sets panel (apps/web/src/results/add-result-set.tsx, from RSET-006, add a result set from the viewer) looks broken: it opens a bare card with "Choose a GeoJSON file. You see it on the slide in cyan before anything is saved" over the browser's own unstyled "Choose File No file chosen" input. It also accepts GeoJSON only, while the import reads GeoJSON, CSV, masks and heatmaps (RSET-003, readers for GeoJSON, CSV and masks, RSET-011, cells from imported files, RSET-014, imported heatmaps on the slide, and RSET-015, masks import as result sets) with its checks and fixes (RSET-005) and the "What files work?" help (RSET-010). Consult Fable on what to do with all of it before building, and record Fable's advice and the choices made in the log: whether the viewer reuses the upload flow's import with its checks, class mapping and pairing (apps/web/src/screens/upload/viewer-flow.tsx), which formats it takes, how the preview on the slide looks and how it is accepted or cancelled, and where Add a result set lives. Then build that design with a styled drop zone and file picker in the app's look, every supported format, the import's checks and fixes, the preview and a clear Save and Cancel.
  Done when Fable's advice is in the log, a browser spec on the fake API drops a GeoJSON and a CSV of cells onto the viewer, previews each on the slide, sees a failed check explained, saves one and cancels the other, and the deployed viewer adds a result set the same way.
  Depends on nothing. Size: M.

- [x] PROTO-192 · The cell review's floating decision bar can be hidden and keeps clear of the cell
  The owner found on 2026-11-25 that in cell review the floating bar of K Agree, 1 Tumor, 2 Stroma, 3 Immune, 4 Other and X Disagree (apps/web/src/screens/review/type-bar.tsx) covers much of the tissue around the cell under review, which a doctor needs to see to judge it. Let the reviewer hide and show the bar with a key and a small handle, remember the choice per person, keep the keys working while it is hidden with a one line hint of them, and place the bar where it does not cover the cell and a margin around it, moving to the other side when the cell is near it.
  Done when a browser spec on the fake API hides the bar with its key, decides a cell by key while hidden, reloads and finds it still hidden, and measures the shown bar clear of the current cell's box plus margin on cells near each screen edge, and the deployed cell review does the same.
  Depends on nothing. Size: S.

- [x] PROTO-193 · The What is wrong reasons show the state that was saved
  The owner found on 2026-11-25 that in cell review the "What is wrong" chips under "You disagree with the AI on C1595" (apps/web/src/screens/review/object-card.tsx) send a request on each click but do not update or show an old state, and the screenshot shows "Not a cell" and "It is an immune cell" both ticked, which contradict each other. Make a chip show its new state at once, keep it after the save returns or roll it back with a toast when the save fails, read the saved reasons when the object is shown again, and decide with the reason list whether contradicting reasons such as not a cell and a cell type may be ticked together, making them exclusive if not.
  Done when a browser spec on the fake API ticks and unticks reasons on a cell, steps away and back and finds the saved set, sees a failed save rolled back with a toast, cannot tick Not a cell together with a cell type if they are exclusive, and the deployed cell review does the same.
  Depends on nothing. Size: S.

- [x] PROTO-194 · Object opacity fades the outlines too
  The owner found on 2026-11-25 that the Opacity slider under How objects draw in the Display tab (packages/ui/src/components/display-panel.tsx) does not make the outlines less visible, so at 10% the white outline of a cell still hides the tissue at its edge. Apply opacity to the outline stroke, the fill and the dots alike in every draw mode, keep the current object's highlight visible enough to find at low opacity, and keep the setting per person.
  Done when a browser spec on the fake API sets opacity to 10% and reads the outline, fill and dot alpha of drawn objects at 10% with the current object still marked, a golden image of a cell at 10% and 100% changes as expected, and the deployed review shows the same.
  Depends on nothing. Size: S.

- [x] PROTO-195 · Find why a whole slide run on the test account returned nothing
  The owner found on 2026-11-25 that a whole slide run of PathoSAM + HoVer-NeXt v1.2 ("Run here on the lab server") on Slide 1 (H&E) of the project test (P02) in the workspace test, started by the account Test and added on 25 Nov, finished as a result set with 0 regions and no cells. Find the cause from the job's record, its timestamps, the run's units and the Modal logs of that call: the run may have covered no tissue, the detector may have answered empty, the result may have been stored as cells while the row counts regions, or the slide's scale may be missing. Fix the cause, make the row count what the model makes (cells, not regions, for a nuclei model), and make an empty run say why it is empty instead of finishing silently.
  Done when the cause is named in the log with evidence, a test reproduces it, a deployed rerun on that slide or a small real tissue slide returns cells, recorded with its time and cost, and an empty run shows its reason on the row.
  Depends on nothing. Size: M.

- [x] PROTO-196 · A whole slide run stores its cells on a slide that already has cells
  The deployed check of 2026-11-25 (docs/results/2026-11-25-deployed-gpu-pool-and-empty-run-checks.md) ran PathoSAM + HoVer-NeXt on CMU-1-Small-Region.svs in P03, where job f4471924 found 2,428 objects in 11 tiles and then failed at the ids-given step as run-cells-unstorable, while the same image in P01 stored all 2,428. The likely cause is that the P03 slide holds 1,418 seeded cells but has no C row in slide_counters, so new cell numbers start at 1 and clash with the kept ones, and the exact error is logged nowhere. Make new cell numbers start above the highest stored number on the slide, seed slide_counters with the seeded cells, log the storing error with its job, and stop the gpu-busy wait reason showing during a cold start when no GPU is busy.
  Done when an API test runs the store step on a slide with seeded cells and no counter row and keeps every cell with numbers above the old ones, the seed writes the counter, the error is logged, and a deployed rerun on CMU-1-Small-Region.svs in P03 stores its cells, recorded with its time and cost.
  Depends on PROTO-195. Size: S.

- [ ] PROTO-197 · Object opacity follows the person into every view
  The walkthrough of 2026-11-26 (docs/results/2026-11-26-walkthrough-of-the-2026-11-25-fixes.md, finding 3) set object opacity to 10% in a review task's Display tab and found a drawn rectangle in the plain viewer of the same slide still at full opacity. PROTO-194 (object opacity fades the outlines too) keeps the setting per task display. Make one object opacity per person apply in the plain viewer, review, guided review and Annotate, with a task's own display only overriding it when the task owner set one.
  Done when a browser spec on the fake API sets 10% in a review task, opens the plain viewer and Annotate of the same slide and reads the drawn and AI outlines at 10%, and the deployed app does the same.
  Depends on PROTO-194. Size: S.

- [ ] PROTO-198 · Comment on annotate task AI objects and cells in the plain viewer, with stable region names
  PROTO-189 (comment on objects, selections, regions and layers) left three gaps: AI objects in an annotate task and a cell clicked in the plain viewer cannot be commented on, and #Region names in a comment are numbered from the threads the reader can see, so in a blind task the same text can point at another region for the researcher. Extend the object anchors to those two places and store a mentioned region, selection or slide as a saved token in the comment body, as @ mentions are, so every reader reaches the same thing. Notification links are unit tested only, so add a browser check for them.
  Done when a browser spec on the fake API comments on an annotate task AI object and on a plain viewer cell and finds each thread under the object's ID, a blind reader and the researcher follow the same #Region mention to the same region, a notification link opens its object, and the deployed viewer does the same.
  Depends on PROTO-189. Size: M.

- [ ] PROTO-199 · The top bar's slide progress ring leaves the slide picker free on narrow windows
  PROTO-190 (the viewer's slide switcher fits its popover) found that at 640 px wide the slide progress ring in the viewer's top bar covers the slide picker, so the switcher cannot be opened there. Let the top bar give the picker room first at narrow widths, folding the ring into the picker or hiding it below a width.
  Done when a browser spec opens the slide switcher at 640 and 768 px and every top bar control stays clickable, and the deployed viewer does the same.
  Depends on PROTO-190. Size: S.

- [x] PROTO-200 · Auto region finishes under reduced motion and a second drag does not fail at once
  The second walkthrough of the 2026-11-25 fixes found on CMU-1.tiff with Good that a 280 px Auto region drag under reduced motion stayed working and ended Not done with no proposals by 300 s, while the same drag without reduced motion gave 30 proposals. A second 200 px drag in both runs ended at once with a failed outline, and under reduced motion the bar said Too large. Find why the reduced motion path never takes the results and why the second request fails, and fix both.
  Done when a browser spec on the fake API with a slow model draws two regions one after the other with and without reduced motion and gets proposals for each, and the deployed Auto region does the same.
  Depends on PROTO-185. Size: S.

- [ ] PROTO-201 · A sample review opened from its link with no mode makes its first cell current
  The second walkthrough opened the sample review RT-1 on CMU-1.tiff from its link in the Review tasks tab, which carries no mode. No cell was current, J did not step to one and Show the cells changed nothing in the panel, while with mode=guided the first cell is current at once. A review task opened without a mode should land in its task's default mode, so every link to a review behaves the same.
  Done when a browser spec opens the sample review from the Review tasks link, finds the first cell current and steps with J, and the deployed sample review does the same.
  Depends on ONB-012. Size: S.

- [x] PROTO-202 · The jobs tray refreshes a job it already shows
  The second walkthrough read the jobs tray every 10 s during the sample run and saw Running, Waiting for a GPU unchanged for 18 minutes, while /api/me/jobs said the job finished 116 s after it started. Check with the tray open whether it stops polling a job it already shows, and make it follow the job to done or failed.
  Done when a browser spec on the fake API opens the tray on a queued job, moves the job to running and then done, and finds each state in the tray within its poll time, and the deployed tray does the same on a sample run.
  Depends on JOBS-003. Size: S.
- [x] PROTO-203 · Hiding the cell review type bar hides it fully until the reviewer brings it back from the side panel
  The owner asked on 2026-11-26, after PROTO-192 (the cell review's floating decision bar can be hidden), that hiding the type bar of K Agree, 1 Tumor, 2 Stroma, 3 Immune, 4 Other and X Disagree in apps/web/src/screens/review/type-bar.tsx hides it fully, with no handle or hint strip left on the slide. A button in the right side panel shows it again. The choice holds for the rest of that slide's review, so a bar the reviewer hid stays hidden on every next cell of the slide, and the keys keep working while it is hidden. Replace PROTO-192's per person memory with this per slide review state, and keep Shift+B as the toggle.
  Done when a browser spec on the fake API hides the bar, finds nothing of it on the slide, decides three cells by key with it still hidden, brings it back from the side panel button, and finds it shown again on a new slide review, and the deployed cell review does the same.
  Depends on PROTO-192. Size: S.
- [x] PROTO-204 · Cells drawn as dots in a review task show their outline once zoomed in
  The owner found on 2026-11-28 in a cell review task that AI cells stay small class-coloured dots even at 160x, and that the current cell shows a dot inside its white outline. The task's display setting Draw as is dots, which the built-in Cell typing study template presets (apps/api/src/parfocal_api/study_templates.py, draw_as=DrawAs.DOTS), and packages/viewer-engine/src/overlay/draw-style.ts turns every cell into a centre dot under that setting at every zoom. With Draw as dots, draw a cell's real outline once the cell is at least smallestJudgedPx (12 px, apps/web/src/viewer/calm-camera.ts) on screen and a dot below that, and never draw a dot for the current cell, only its ring, as the prototype in slide-still.tsx did. Rebuild the overlays only when the threshold is crossed, with a boolean camera snapshot like useSampleCollapsed in stage-slide-marks.tsx. Keep it in the review objects layer (stage-review-objects.tsx) and do not page the task set's cell chunks in a review task. Fable judged this on 2026-11-28 as a design gap plus a real defect for the dot under the ring. The owner's 2026-11-28 screenshot of an annotate task on app.parfocal.eu also shows a result set's cells as yellow score dots at 32x: in an annotate task, apps/web/src/viewer/stage-result-cells.tsx draws a set that is not the task's own set from the cell summary only (outlines={!inTask || taskSet}), so those cells need their outlines at the same threshold too.
  Done when a browser spec on the fake API opens the dots task from packages/api-client/src/fake/scenario-task.ts, zooms in and finds review-object-outlines drawing outlines with no dot part and no dot for the current cell, zooms out and finds dots again, the viewer golden images pass, and the deployed cell review shows outlines at full zoom.
  Depends on nothing. Size: S.
- [x] PROTO-205 · Guided review keeps the reviewer's zoom on the next object
  The owner asked on 2026-11-28 that when they zoom in on a cell to see it better, the next cell opens at that zoom instead of zooming back out. Guided advance in apps/web/src/viewer/stage-review-objects.tsx frames every object with flyToArea on a square of at least 768 slide pixels (reviewMinSide in stage-geometry.ts) capped by guidedZoomLimit, so it always resets to about 40x. Add a per person display setting keep_zoom, on by default, shown as Keep my zoom on the next object beside Zoom around the object in packages/ui/src/components/display-panel.tsx and stored in apps/api/src/parfocal_api/display_settings.py. When on, move to the next object at the current zoom with engine.flyTo, reusing stepTo and calmStep from apps/web/src/viewer/calm-camera.ts as the cells grid does. Fall back to today's framing when the object would show under 12 px or over half the view, on the first object of a slide, and after Whole slide. The centre action in stage-guided-view.tsx reframes and its zoom becomes the kept one. Zoom around the object and Move on by itself are read only by the old screens/review/guided-review.tsx, so wire Zoom around the object as the fallback framing or record it as a follow-up. Fable judged on 2026-11-28 that the setting makes sense and should be on by default.
  Done when a browser spec on the fake API zooms in on a cell in guided review, answers, and finds the camera centred on the next cell at the same zoom, a first cell and an oversized object reframe, turning the switch off restores today's framing, an API test covers the field's default, and the deployed cell review keeps the zoom.
  Depends on nothing. Size: M.
- [x] PROTO-206 · A Smart select click on the shape already found refines it instead of finding it again
  The owner asked on 2026-11-28 for the POC behaviour where clicking the same shape keeps working on that one cell instead of finding it again. In apps/web/src/aiseg/smart-session.ts startsNewObject treats every plain positive click as a new object, so a click inside the live outline retires the draft and the model finds the same cell a second time. A plain click inside the live draft's outline adds a positive point to that draft, with the previous mask fed back as today for Shift click. A plain click inside a cell accepted earlier in the same Smart select session reopens it as the draft with its prompts and mask, so the next points refine it and no second object is made. Right click and Alt click keep adding negative points and Shift click keeps adding positive ones, as smart-select.ts maps them, and the clicks queue as PROTO-181 (Smart select queues clicks made while the model works) built. The bar shows a short hint of the three gestures, because the owner did not know that negative points exist. The POC's rules are in /Users/yuriifedas/WebstormProjects/poc/docs/14-annotation-ux-and-loading.md and src/segment/controller.ts.
  Done when a browser spec on the fake API finds a cell, clicks inside its outline and still has one object whose request carried two positive points and the mask, right clicks inside to cut part away, clicks inside an accepted cell and edits it with no new object counted, and finds the hint in the bar, and the deployed Smart select does the same on a real slide.
  Depends on nothing. Size: M.
- [x] PROTO-207 · With Typing on, the Smart select bar hides the class picker
  The owner said on 2026-11-28 that with Typing on the class chips 1 to 4 in the Smart select bar make no sense, because the type of each found cell comes from the typer. When Typing is on, the bar hides the class chips and shows which typer types the cells, and the keys 1 to 4 still change the type of a selected cell as PROTO-182 (found cells show their type color and are typed automatically) built. When Typing is off, the chips come back and the picked class is the type of the next cell. Run it after PROTO-182, which works on the same bar.
  Done when a browser spec on the fake API finds no class chips with Typing on and finds them again with it off, changes a typed cell's type with key 2 while the chips are hidden, and the deployed Smart select bar does the same.
  Depends on PROTO-182. Size: S.
- [x] PROTO-208 · The annotate Display tab scrolls once, its input help can be hidden and its cell list is tall
  The owner found on 2026-11-28 in the Display tab of a cell annotation task on app.parfocal.eu that the tab has three scroll areas inside each other. The layers tree of cells (T21 to T31 under their class, with GROUP BY and NEW SHAPES GO TO) sits in a short box with its own scroll (max-h-[46vh] overflow-auto in apps/web/src/annotations/layers-panel.tsx), inside the dock card of StageDisplay, inside the panel's scroll. The Trackpad card of select, pan, add and remove gestures (apps/web/src/devices/device-legend.tsx, the DockCard of order 9 in apps/web/src/viewer/slide-stage.tsx) is always open and takes much of the height, and controls deep in the nested boxes are hard to reach. Give the tab one scroll. Let the input help collapse to its title row and be hidden, with the choice kept per person, and a way to bring it back. Let the cell list take the free height of the tab, with taller rows whose ID, size and class read clearly without truncation such as "29.3 µm..." at the panel's width.
  The owner also found on 2026-11-28 that a class group holding the selected cell cannot be collapsed: the caret flips back open at once. The reveal effect in apps/web/src/annotations/layers-tree.tsx (the useEffect on only, doc and open) reruns on every change of the open groups, sees the selected cell hidden and opens its group again. Make the tree behave as Figma's layers panel does. Collapsing a group always collapses it, also when it holds the selection, and the selection stays. A collapsed group that holds the selection shows a soft highlight on its row, and expanding it shows the selected row still highlighted. The tree opens a group and scrolls to a shape only when the selection changes to that shape, from the slide, the keyboard or search, never when groups open or close. Alt click on a caret collapses or expands every group at that level.
  Done when a browser spec on the fake API at 1440 by 900 opens the annotate Display tab with 30 cells and finds one scrolling element, selects a cell inside Immune and collapses Immune with the cell still selected and the Immune row highlighted, expands it and finds the cell row highlighted, picks another cell on the slide inside the collapsed Stroma and finds Stroma opened and scrolled to it, Alt clicks a caret and finds every class group collapsed, the cell list taller than half the tab with no truncated size text, collapses and hides the input help, reloads and finds it still hidden, and brings it back, and the deployed Display tab does the same.
  Depends on nothing. Size: S.
- [x] PROTO-209 · A comment thread loads behind a message skeleton, not the app loader
  The owner asked on 2026-11-28 that loading comment text shows a skeleton instead of the app loader. The thread popover (packages/ui/src/components/thread-popover.tsx) shows Loader with "Loading the messages" while a thread's messages load. Show skeleton messages in the shape of CommentThread instead (an avatar circle, a name line and two or three text lines per message, about three messages), built from packages/ui/src/components/skeleton.tsx as PROTO-169 (skeletons take the shape of their page) did elsewhere, keep the reading for screen readers as a status, and check every other place that loads comment or note text the same way.
  Done when a Storybook story and a browser spec on the fake API with a slow thread find message skeletons and no app loader while it loads, then the messages in the same box with no jump in its height above 8 px, and the deployed thread popover does the same.
  Depends on nothing. Size: S.
- [x] PROTO-210 · Cmd+Z takes back the last Smart select click, as the POC did
  The owner asked on 2026-11-28 to undo one annotation click with Cmd+Z as in the POC. Backspace already takes back the last click of the live Smart select shape and reruns the model on what is left (removeLast in apps/web/src/aiseg/smart-session.ts, the Backspace listener in apps/web/src/annotations/smart-layer.tsx). Cmd+Z goes through apps/web/src/viewer/use-undo-keys.ts, which reaches removeLast only while SmartQueueControl.count() is above 0, and count() holds only queued clicks, so with a live shape and nothing queued Cmd+Z skips the last click and undoes the previous saved annotation. Make Cmd+Z, Ctrl+Z and the toolbar Undo take back queued clicks first, then the live shape's points and box one by one with the model rerun, and only then undo saved edits. Redo puts a taken back click again where it can, and the status line says what was undone.
  Done when a browser spec on the fake API places three points on one shape with no queue, presses Meta+Z twice and finds one point left with the shape from it and the earlier saved annotation untouched, presses it again to clear the live shape, presses it once more and undoes the saved annotation, and the deployed Smart select does the same.
  Depends on nothing. Size: S.
- [x] PROTO-211 · The PathoSAM + HoVer-NeXt run says honestly what it makes and how long it takes
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. The catalogue (apps/api/src/parfocal_api/model_catalogue.py) says pathosam-hovernext makes regions and cells, but a run makes only cells, and its nominal 17 minutes a slide contradicts the 2.56 hours an L4 needs for test_001 projected from 8 tiles (docs/results/2026-11-16-nucleus-job-throughput-on-l4.md). Set its makes to cells, and compute time and cost per slide from the slide's tissue area at the recorded rate, labelled projected until three real runs exist.
  Done when an API test finds cells only and a projected time and cost for a fixture slide, and the deployed Run a model window shows them, with no GPU run.
  Depends on nothing. Size: S.
- [x] PROTO-212 · Run a model chooses what to make, cell outlines, cell types or tumor regions
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. Replace the model first list with outputs: Tumor regions and heatmap, Cell outlines and Cell types, each with its default model named and a change model list only when a second served model exists. Ticking Cell types ticks Cell outlines, and Cell outlines alone sends typer null, which the API and workers/ml/src/parfocal_ml/nuclei_run_worker.py accept, with a note that it saves an estimated 4 to 9 percent. Each output shows what was measured and on which data, or not measured. Tumor and cells are two jobs and two result sets.
  Done when a browser spec on the fake API starts an outlines only run with typer null and a typed run, and a deployed 11 tile run of each stores untyped and typed cells with its cost recorded.
  Depends on PROTO-211. Size: M.
- [x] PROTO-213 · Tumor regions run from Run a model through the tumor map job
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. camelyon-tumor runs today only as a viewer tumor map (apps/api/src/parfocal_api/tumor_maps.py, workers/ml/src/parfocal_ml/tumor_map_worker.py), and PROTO-150 (Run a model offers only served models) hid it from Run a model. Route its Run a model runs to the existing tumor map job, so the run lists steps and GPU seconds like a nucleus run, and label it lymph node only with its measured FROC 0.722 and Dice 0.899 on three CAMELYON16 slides (docs/results/2026-11-16-tumor-map-evaluation-on-three-test-slides.md).
  Done when an API test starts a tumor map from the run endpoint, and a deployed run on test_065 finishes with its time and cost recorded in a result file, which closes the TODO of docs/results/2026-11-24-deployed-tumor-map-on-test-065.md.
  Depends on PROTO-212. Size: M.
- [x] PROTO-214 · A cell run can cover only tumor areas or a drawn area
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. A whole slide nucleus run costs about 2 dollars on an L4 by projection, so the budget allows about ten a month. Let Run a model limit cells to the tumor areas of a tumor run or to an area the person drew, and plan only the tiles inside it.
  Done when a worker test plans tiles only inside the given areas, and a deployed run on test_065 records its tiles and cost.
  Depends on PROTO-213. Size: M.
- [ ] PROTO-215 · One full whole slide nucleus run measured on an L4
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. No full whole slide nucleus run was ever measured. Run PathoSAM + HoVer-NeXt on all of test_001 on an L4 and record real time, GPU seconds and cost, which replace the projection of PROTO-211.
  The owner said yes on 2026-11-28 in decision 185 (one measured run in December) and asked that good results go into the seed so the run is not wasted: if the cells look right, store them as a fixture result set that the showcase seed imports for test_001 instead of rerunning the model.
  Done when a result file holds the measured time and cost for test_001, and, when the cells look right, the showcase seed imports them and a seed test finds them on test_001.
  Depends on PROTO-211. Size: S.
- [x] PROTO-216 · InstanSeg as a fast server cell detector
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. InstanSeg scored PQ 0.439 on CryoNuSeg on the Mac (docs/results/2026-11-16-newer-nucleus-models-on-the-mac.md) and is much faster than PathoSAM, so it is the change model choice for Cell outlines when speed matters. Its rdf.yaml says Apache-2.0, but ADR 0202 (the v1 model line-up) marks its weights TODO, so re-read the licence first.
  Done when a worker test matches the Mac scores, one 11 tile L4 run records its seconds, and Run a model offers it under Cell outlines.
  Depends on PROTO-212. Size: M.
- [ ] PROTO-217 · Research check on tissue type and scan quality models
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. The repo has no model for tissue type regions (stroma, necrosis and so on) or for a scan quality map. Read the licences of candidates with published heads, such as GrandQC and the TIAToolbox BCSS breast model, and score them on the Mac on held out data, with no cloud run.
  Done when a result file and an ADR record the scores and licences and a recommendation. Needs the owner's answer in decisions.md on non-commercial weights.
  Depends on nothing. Size: M.
- [ ] PROTO-218 · Research check on a second cell typer
  From Fable's 2026-11-28 model line-up for the owner's request that every best model be available in Run a model and chosen by output. HoVer-NeXt with PanNuke weights is 83.0 percent right on PanNuke fold 3 and lung is not validated. Score HoVer-NeXt Lizard weights and CellViT++ on a set held out for them, on the Mac, and read their licences (CC BY-NC-SA and the Commons Clause).
  Done when a result file records the scores and licences and a recommendation. Needs the owner's answer in decisions.md on non-commercial weights.
  Depends on nothing. Size: M.
- [x] PROTO-219 · Every report PDF shows what its on-screen report shows
  The owner found on 2026-11-28, on task RT-4 (Half done review, Evaluation v1, signed 28 Nov 2026), that the evaluation report PDF is again different from the screen. The screen (apps/web/src/screens/shared-report/shared-report-screen.tsx with packages/ui/src/lib/report-editor-model.ts) shows an org header with the logo tile, "ČVUT · Biomedical Engineering" and "Parfocal · research output", the report kind, task and model, and the signed version on the right, then a six cell facts grid (Project with its code, Task, Model, Slides with objects, Reviewers and adjudicators, Template), Results as three metric cards with large monospace numbers, the "Regions on each slide" table, and "Why reviewers disagreed" as horizontal bars with counts. The PDF (evaluation_exports.pdf_of with the Typst source from report_template.py) shows a running header, "Signed off 28/11/2026" in another date format, a Project, Task and Checksum block without Model, Slides, Reviewers or Template, Results as a Measure and Value table, letterspaced section headings and the reasons as a table. PROTO-171 made only the clinical report PDF follow its screen model. Draw the evaluation PDF from the same report model as the screen, with the same header, facts grid, metric cards, tables, disagreement bars, date format and labels, keeping the checksum as a footer line, and do the same for the template sample PDFs that share the layout.
  The owner widened it on 2026-11-28, in their words "recheck all reports and pdfs generated this is bizare that tehy don't match at all like that everywhere". Every path that renders a report PDF is in scope: the clinical case report (downloadCaseReportPdf, clinical_document.pdf_of, against report-screen.tsx and cosign-screen.tsx), the task evaluation report (exportTaskEvaluation /pdf, evaluation_exports.pdf_of with report_template.py, against shared-report-screen.tsx and report-editor-model.ts), the evaluation PDF preview (previewTaskEvaluation in report_preview.py and pdf-overlay.tsx), the study template samples (previewStudyTemplate, downloadStudyTemplatePreview, previewSavedStudyTemplate and downloadSavedStudyTemplatePreview against the template editor's report), the sign-off window's ticked PDF export from PROTO-154, and any other report a grep for typst and pdf finds. Each PDF is drawn from the same report model as its screen with one shared layout: the same header, facts, cards, tables, bars, date format and section order.
  Done when a test per PDF path finds the screen's sections, labels and values in the PDF in order with nothing extra, one result file records for each path what differed and its pixel comparison against a screenshot of the screen before and after, and an agent checks on app.parfocal.eu with the seeded Showcase data, RT-4 included, that every deployed download matches its preview, recorded in that result file.
  Depends on nothing. Size: L.
- [x] PROTO-220 · An adjudicator sent a queue row can decide it where the queue says she decides
  The walk of v0.66.0 (docs/results/2026-11-28-walk-v0.66.0.md, finding 3) found that in "Disagreement queue example" row T5 of "Case queue 2" was sent to an adjudicator on 2026-11-23 and its adjudicator_user_id is the signed in Agent Tester, yet for her the Decide panel in the queue and in the Expand view holds no button or input and reads "Agent Tester decides T5. Her decision shows here next to the reviewers' answers." The adjudicator is told she decides but cannot decide there. Find whether she is meant to decide from her own adjudication task. If so, the panel links to that task with one click. If not, the panel gives her the decision controls.
  Done when a browser spec on the fake API signs in as the row's adjudicator, reaches the decision from the queue row in one click and decides, and the deployed T5 row of Case queue 2 does the same.
  Depends on nothing. Size: S.
- [ ] PROTO-221 · A slide with no stated scale gets one read from its pyramid or objective before the typer and Smart select assume 0.25
  The walk of v0.66.0 (docs/results/2026-11-28-walk-v0.66.0.md, finding 2) found that on CMU-1.tiff, which states no microns per pixel, the typer's foreground share of two accepted outlines was 0.033 and 0.044 against 0.545 and 0.845 on test_065, and both cells were typed stroma. PROTO-182 made the typer assume 0.25 micrometres per pixel as Smart select does in prompt-pass.ts, while the same scan as CMU-1.svs states about 0.499. Before assuming, read a scale the file implies, such as an objective power or magnification tag, a resolution tag, or a twin slide with the same pixels, and say which source was used. Measure the foreground share on CMU-1.tiff before and after.
  Done when a test finds a scale for a fixture that states only an objective or a resolution tag, the typer and Smart select use it and say where it came from, and the deployed CMU-1.tiff typer call shows a foreground share in the range test_065 shows, recorded in a result file.
  Depends on PROTO-182. Size: S.
- [x] PROTO-222 · A Shift click near the first Smart select click adds a point instead of reading Outside
  The walk of v0.70.0 (docs/results/2026-11-28-walk-v0.70.0.md, finding 3) found that at 76x on Philips-3.tiff, Shift clicks 3 px from the first Smart select click, and one at 20% of the outline's width from its centre, were refused with the status Outside (data-phase outside), so the live shape never held three points. Find which rule calls these clicks outside (the tissue mask, the prompt box, or the refine area from PROTO-206) and let a Shift click inside or near the live outline add a positive point.
  Done when a browser spec on the fake API adds three Shift click points close to the first click and finds three points on one object, and the deployed Philips-3.tiff does the same.
  Depends on PROTO-206. Size: S.
- [ ] PROTO-223 · Zoom around the object frames guided review when the kept zoom cannot
  PROTO-205 (guided review keeps the reviewer's zoom on the next object) falls back to today's framing when an object would show under 12 px or over half the view, on the first object and after Whole slide. The Zoom around the object setting in packages/ui/src/components/display-panel.tsx is still read only by the old screens/review/guided-review.tsx, so it changes nothing in the guided review the app uses (stage-review-objects.tsx). Wire it as that fallback framing, or remove it from the display panel if no framing choice is left for it.
  Done when a browser spec on the fake API turns Zoom around the object off and on and finds the fallback framing follow it, and the deployed guided review does the same.
  Depends on PROTO-205. Size: S.
- [x] PROTO-224 · A Tumor regions run stores tumor region outlines, not only the heatmap
  The walk of v0.72.0 (docs/results/2026-11-28-walk-v0.72.0.md) found that a Tumor regions run from Run a model on test_065 finished 331 of 331 tiles and its result set held 0 regions and no classes, only the heatmap, because the tumor map job writes no regions. Run a model names the output Tumor regions and heatmap. Turn the heatmap into tumor region outlines with the threshold and smoothing the tumor map evaluation used (docs/results/2026-11-16-tumor-map-evaluation-on-three-test-slides.md, FROC 0.722 and Dice 0.899), stored as regions of a Tumor class in the run's result set, so PROTO-214 (a cell run covers only tumor areas) has areas to use.
  Done when a worker test turns a fixture heatmap into the expected regions, and the deployed test_065 run stores tumor regions that overlap the slide's known tumor, recorded in a result file.
  Depends on PROTO-213. Size: M.

- [ ] PROTO-225 · A finished cell run shows its kept cells and real cost, and Auto region uses the chosen quality
  The walk of v0.74.1 (docs/results/2026-11-28-walk-v0.74.1.md) found that no route or screen shows a finished run's kept and dropped cells or its real cost, which the walk read only with a SELECT on job_steps.result. gpu_seconds reads 0 while the model stage runs, the stored cell count is 239 below kept_cells, likely from merging cells found twice where tiles overlap, and auto-layer reads data-quality fast while the model choice is Good. Show kept cells, dropped cells, GPU seconds and cost in the finished job dialog, count GPU seconds during the model stage, say why the stored count differs, and make Auto region follow the chosen quality.
  Done when an API test returns kept cells and cost for a finished area run, a Playwright spec on the fake API shows them in the job dialog and an Auto region drag under Good reads data-quality good, and a deployed area run on test_065 shows its numbers on screen.
  Depends on PROTO-214, PROTO-200. Size: M.

- [x] PROTO-226 · Run a model says in a few words which model suits what, and its model list fits
  The owner's look at the app on 2026-11-29 found that What to make in Run a model (apps/web/src/screens/jobs/run-outputs-zone.tsx and run-model-parts.ts, with the Measured lines from apps/api/src/parfocal_api/model_outputs.py) overloads each output with measured numbers, datasets, timings and prices. Replace the Measured lines and the per model time and cost with one short plain line on what each model is good or weak at, such as best quality and typed or fast but untyped, and keep the measured numbers in the model's details or the results docs, not on the form. The open change model list also overflows: the Cells tag and the time text such as Time and cost follow the tissue run past the list's right edge and over the check mark. Make every row fit the list at the form's width.
  Done when a browser spec on the fake API opens Run a model, finds no Measured line, finds one short line per model, and opens the cell model list with every row inside the list's box, and the deployed Run a model shows the same.
  Depends on PROTO-212. Size: S.

- [x] PROTO-227 · Add a region the AI missed turns off again in guided review
  The owner's look at the app on 2026-11-29 found that Add a region the AI missed in guided review turns on and can never be turned off. The button (apps/web/src/screens/review/object-card.tsx, passed through stage-guided-card.tsx and stage-review-objects.tsx) calls onAddMissed, which in apps/web/src/viewer/engine-viewer.tsx only arms the polygon tool, or the marker tool for cells, and nothing disarms it. Make the button a toggle that shows when it is on (pressed look and aria-pressed), and turns the drawing tool off and goes back to reviewing when pressed again, on Escape, and after the missed region is saved. The same holds for the cell wording.
  Done when a browser spec on the fake API turns Add a region the AI missed on and off by the button and by Escape, finds the review's own tool back each time, and saves one missed region after which the mode is off, and the deployed guided review does the same.
  Depends on PROTO-175. Size: S.

- [x] PROTO-228 · Cell images show in a sample cell review, and a missing one never shows a broken image
  The owner's look at the app on 2026-11-29 found that in the sample project's Try a review on CMU-1.tiff, the cell image above each decision (CellCrop in apps/web/src/viewer/stage-objects-panel.tsx) shows as a broken image with its alt text Cell C6, and the console lists about 40 errors of 404 for GET /api/slides/{slide}/cell-crops/{number}. The cause, read on the deployed database the same day: ONB-012 (the sample is a short review with cells) seeds its 40 cells on CMU-1.tiff in apps/api/src/parfocal_api/sample_results.json, the only sample slide with no pixel size (mpp_x null). The slide's cell-crops job ran and finished done with the result state unreadable, because the cutter in workers/ingest/src/parfocal_ingest/cell_crops.py cuts a 24 micrometre crop (CROP_MICRONS) and PatchService raises UncalibratedError when a slide has no microns per pixel, so not one crop is stored. The same slide also opens the sample review with the banner that lengths and areas get no size. Move the sample's cells to a slide with a pixel size, such as CMU-1-JP2K-33005.svs (the same CMU-1 tissue at 0.499 micrometres a pixel), and reseed. Let the cutter still cut crops on a slide with no pixel size, as a fixed box of level 0 pixels, so an uploaded uncalibrated slide gets cell images too. A cell outside the cut picks (at most 12 a class) has no crop either, so show a quiet placeholder instead of a broken image when a crop answers 404, and do not ask for it again on every render.
  Done when a worker test cuts crops on an uncalibrated fixture slide, an API test seeds the sample project and finds its cell slide calibrated, a browser spec on the fake API answers 404 for a crop and finds the placeholder and no broken image, and the deployed sample cell review on a new workspace shows real cell images with no 404 in the console.
  Depends on nothing. Size: S.

- [x] PROTO-229 · The guided zoom readout shows a zoom on a slide with no pixel size
  The owner's look at the app on 2026-11-29 found the zoom control between minus and plus in guided review empty on the sample's CMU-1.tiff. useViewState in apps/web/src/viewer/stage-guided-view.tsx shows effectiveMagnification, which is null when the slide has no pixel size, and then the readout is an empty string. Show a readout on such a slide too, such as the screen to slide pixel ratio (1:4 or 100%) with a title that says the slide has no pixel size, and use the same rule wherever else the viewer shows a magnification. PROTO-228 (cell images in the sample cell review) moves the sample's cells off this slide, but uploaded slides with no pixel size still need it.
  Done when a unit test gives the readout a value with and without a pixel size, a browser spec on the fake API opens guided review on an uncalibrated slide and finds a readout that changes on plus and minus, and the deployed CMU-1.tiff shows it.
  Depends on nothing. Size: S.

- [x] PROTO-230 · Submit shows a spinner and the submitted step does not load the slide again
  The owner's look at the app on 2026-11-29 asked for a spinner on Submit while a slide's review is sent, and found that after a submit the whole slide loads once more. The Submit button in apps/web/src/viewer/live-top-bar.tsx only changes its text to Submitting, and useSlideSubmit in apps/web/src/viewer/stage-opinion.tsx navigates on success to the route /tasks/$taskId/submitted (apps/web/src/routes/tasks.$taskId.submitted.tsx), whose SlideSubmitted screen opens the review session again, renders nothing until it is ready, and leaves the viewer, so the slide is fetched and drawn from scratch. Add a spinner to Submit while it sends, and show the Slide submitted dialog over the viewer that is already open, with no route change that remounts or refetches the slide, opening the next slide from there.
  Done when a browser spec on the fake API delays the submit and finds the spinner and a disabled Submit, then counts no second request for the submitted slide's tiles or objects after the submit, and the deployed guided review does the same.
  Depends on nothing. Size: S.

- [x] PROTO-231 · The slide opinion form is light and clear about what it asks and what is required
  The owner's look at the app on 2026-11-29 found that the opinion form under Review after the last object (slide-done-card.tsx in packages/ui/src/components, its questions from apps/api/src/parfocal_api/opinion_questions.py) feels heavy and does not make clear what is going on, which fields are required, or what every option means. Seen on the sample's CMU-1.tiff: the 1 to 5 scale names only its ends, off to the side ("1 unusable · 5 sign as is"), so 2, 3 and 4 mean nothing; question 1's 5 and question 3 (Would you sign this without changes?) ask the same thing; only question 1 says Required, in small grey text at the far right; Main error type looks already answered with None; and the numbered headings and four boxed groups make it read like a long form. Say in one line at the top what the form is for and that Submit sends it, mark every required question plainly beside its label and list what is still missing near Submit, label every scale step or use named choices, drop or merge the overlapping question, show no choice as picked until the reviewer picks it, and make the whole form lighter (fewer boxes and lines, a calmer heading). Keep the question keys, so the stored answers and the evaluation paper read the same.
  Done when the Storybook story of the form shows every option labelled and every required question marked, a browser spec on the fake API finds Submit off with the missing required answers listed and no choice picked at first, and the deployed review shows the new form.
  Depends on nothing. Size: M.

- [x] PROTO-232 · A finished review task says plainly where its report and its data files are
  The owner's look at the app on 2026-11-29 found that a finished review task in the project's Review tasks list (apps/web/src/screens/project/tasks-tab.tsx, the row of RT-1 Try a review, Signed off, 4 of 4) does not make clear where to get the report or the data files. The row offers only Slides, Evaluation and Disagreements, and both outputs sit inside Evaluation (apps/web/src/screens/evaluation/evaluation-screen.tsx): the report behind Preview the PDF, and the data files behind a folded Download zone with a Format select that mixes the PDF report with decisions CSV, objects CSV, annotations GeoJSON and annotations JSON (download-export.ts). On a finished task, give the row two plain actions, Report (opens or downloads the PDF) and Data files (lists each file with one line on what it holds and downloads it, or all of them at once), and in Evaluation split Report from Data files with the same names, so the PDF is not one choice among the data formats. Keep Evaluation and Disagreements for looking at the results.
  Done when a browser spec on the fake API finds Report and Data files on a signed off task's row and downloads the PDF and each data file from there and from Evaluation, and the deployed sample task shows the same.
  Depends on nothing. Size: M.

- [x] PROTO-233 · A model result set run in the app downloads as files
  The owner's look at the app on 2026-11-29 asked that results of models run in the app can be downloaded. The project's Slides tab lists a result set such as PathoSAM + HoVer-NeXt v1.2 with 2,428 cells on CMU-1-Small-Region.svs, with Show, Compare and Delete and no download, and the API has no download route per result set: the routes in apps/api/src/parfocal_api/result_sets.py serve cell summary, cell chunks, regions and heatmap for the viewer, and exportSlideObjects in annotation_exports.py exports a slide's objects, not one result set. Add Download to the result set row and to the result set in the viewer, giving the cells (outline, class and confidence), regions and the heatmap in open formats: GeoJSON for outlines as QuPath reads it, a CSV of cells with centre, class and confidence, and the heatmap as a PNG or GeoTIFF with its scale, with the model name, version, slide and run date in each file. A big cell set streams rather than building in memory.
  Done when an API test downloads each format for a seeded cell set and a region set and reads them back with the expected counts, a browser spec on the fake API downloads from the result set row and from the viewer, and the deployed 2,428 cell set on CMU-1-Small-Region.svs downloads and opens in QuPath or a GeoJSON reader, recorded in a result file.
  Depends on nothing. Size: M.

- [x] PROTO-234 · Show opens the chosen result set and Compare opens the compare layout
  Found by Fable's 2026-11-29 consult on the viewer outside tasks: on a result set row of the project's Slides tab, Show and Compare call the same view function as Open (apps/web/src/screens/project/slides-tab.tsx, view at line 695), which passes no result set and no compare layout, so all three buttons do the same thing. Make Show open the slide with that result set selected and Compare open the compare layout with it in one pane, through apps/web/src/shell/slide-link.ts and apps/web/src/viewer/result-set-state.ts.
  Done when a browser spec on the fake API clicks Show and finds that result set selected, clicks Compare and finds two panes with it in one, and the deployed Slides tab does the same.
  Depends on nothing. Size: S.

- [x] PROTO-235 · Drawings saved on a slide outside a task are audited
  Found by Fable's 2026-11-29 consult on the viewer outside tasks: a slide opened outside a task saves drawings and rulers as slide annotations with no task (annotationTransport in apps/web/src/annotations/use-saved-annotations.ts), and apps/api/src/parfocal_api/annotations.py writes version rows but no audit entry for them, while task work and model runs are audited. Audit create, change and delete of these annotations with the same audit names style as the rest.
  Done when a database test creates, changes and deletes a slide annotation outside a task and finds one audit row for each.
  Depends on nothing. Size: S.

- [x] PROTO-236 · A slide opened outside a task opens in Look
  ADR 0449 (a slide outside a task opens in Look, and governed work stays in tasks), from decision 188 option C. pickedModeOf in apps/web/src/viewer/viewer-mode.ts opens Annotate when there is no task and no chosen mode. Open Look instead, with measure, comment and Run a model in its rail, and keep Annotate one deliberate switch away. Change the specs and stills that expect Annotate on a bare slide link.
  Done when the viewer-mode unit test expects Look for no task and no chosen mode, a browser spec on the fake API opens a slide from the Slides tab and finds Look with its rail, and the deployed app does the same.
  Depends on nothing. Size: S.

- [x] PROTO-237 · Look offers Start a task with this slide
  ADR 0449 (a slide outside a task opens in Look, and governed work stays in tasks). Add Start a task with this slide to the viewer top bar in Look outside a task (apps/web/src/viewer/live-top-bar.tsx, engine-viewer.tsx), opening the new task form (apps/web/src/screens/project/new-forms-model.ts) with this slide and the result set on screen filled in, for review or annotate.
  Done when a browser spec on the fake API clicks it and finds the new task form with the slide and result set filled in, and the deployed app does the same.
  Depends on PROTO-236. Size: S.

- [x] PROTO-238 · An AI object picked outside a task says editing happens in a task
  ADR 0449 (a slide outside a task opens in Look, and governed work stays in tasks). Picking an AI cell or region outside a task shows its facts and one plain sentence that editing and decisions happen in a task, with the Start a task with this slide button from PROTO-237, and no disabled edit control (apps/web/src/viewer/stage-objects-panel.tsx, stage-inspector.tsx).
  Done when a browser spec on the fake API picks an AI cell with no task and finds the sentence and the button and no disabled edit control, and the deployed app does the same.
  Depends on PROTO-237. Size: S.

- [x] PROTO-239 · The taskless drawing layer is named Slide notes, not training data
  ADR 0449 (a slide outside a task opens in Look, and governed work stays in tasks). In Annotate outside a task, label the layer Slide notes, shared with the project, not training data in the layers panel (apps/web/src/annotations/layers-panel.tsx) and the tips (apps/web/src/viewer/stage-tips.tsx), and make the slide export menu (apps/web/src/viewer/slide-export-menu.tsx) say the file is not a signed off dataset.
  Done when a browser spec on the fake API opens Annotate without a task and reads the label, and the export menu shows the sentence, and the deployed app does the same.
  Depends on PROTO-236. Size: S.

- [x] PROTO-240 · Fix what the deployed walk of v0.75.0 found
  The walk of 2026-11-30 (docs/results/2026-11-30-deployed-walk-of-v0-75-0.md) passed all eleven tasks of the 2026-11-29 look at the app and left six gaps. The opinion form still asks Would you sign this without changes? beside the scale's sign as is step, so merge or drop the question (PROTO-231, the light opinion form). The admin Audit log names created, changed and deleted slide note rows all "Annotation event" with no slide or shape, so name the action and the slide (PROTO-235, audited slide notes). Download all 4 files on a signed off task gave 3 downloads and no annotations.json in headless Chrome, so check it in headed Chrome and fix it, for example with one zip, if a file is lost (PROTO-232, report and data files). The Slide submitted dialog briefly shows the next slide as "OS-1.bif ·" with 0 regions and 0 cells before its data arrives, so show a skeleton instead (PROTO-230, Submit without a reload). Run a model shows the no tumor areas warning twice on a slide with no tumor map, and it says the sample's test_065 has no finished tumor map although the sample imports a tumor result for it, so show the warning once and count an imported tumor result as a tumor map (PROTO-226, Run a model).
  Done when unit or browser specs on the fake API cover each fix, and the deployed app shows each one.
  Depends on nothing. Size: M.

- [x] PROTO-241 · The Slides step of a new task picks single slides
  The owner asked on 2026-11-30 to pick only particular slides of a project when creating a review task. Fable found the cause: the Slides step draws one checkbox per case group and one shared Loose slides checkbox (apps/web/src/screens/new-task/steps.tsx), every group starts ticked (model.ts), and Add slides lists only slides outside the defaults and disables those without the chosen result set (modals.tsx, use-task-data.ts), so a review task cannot take two of five slides. The API already takes any slide_ids list. Replace groups plus extraSlides in model.ts with one set of picked slide ids and derive each group's state from it, draw expandable groups with per-slide rows, a partial state, a search box, Select all and Clear, make Add slides list every unpicked project slide, update prefill.ts, read old kept drafts, and stop a slide in a group and in extraSlides counting twice in pickedSlides. Keep the default of every slide with results, by decision 189 (what the Slides step picks at first).
  Done when a browser spec on the fake API clears all, ticks two of five loose slides, sends, and finds slide_ids holding exactly those two, and the deployed app creates a two-slide review task from a project with more.
  Depends on nothing. Size: M.

- [x] PROTO-242 · The Slides tab selects slides and starts a review task or a model run with them
  The owner's request of 2026-11-30, second part. The project Slides tab (apps/web/src/screens/project/slides-tab.tsx) has no selection. Add row checkboxes and a selection bar with Start a review task and Run a model. Add slides[] to newTaskSearch in apps/web/src/search/route-searches.ts and let prefill.ts take a list. Run a model already takes slides[] (run-model-window.tsx). One slide's results already download from its result set row (PROTO-233), so a zip of several slides' results waits until the owner asks for it.
  Done when a browser spec on the fake API selects three rows, opens the new task form with exactly those three picked and opens Run a model with the same three, and the deployed app does both.
  Depends on PROTO-241. Size: M.

- [x] PROTO-243 · The project page shows New review task and Run a model only to people who may start them
  Found while building PROTO-242 and logged on 2026-11-30. The project page header (apps/web/src/screens/project/project-page.tsx) and the Tasks tab (tasks-tab.tsx) show New review task and Run a model to everyone, a project viewer included, while the Slides tab selection bar and Look's Start a task with this slide already ask useCanStartTask (apps/web/src/viewer/start-task-with-slide.tsx). Gate every such entry point the same way, and keep a viewer's page free of dead buttons.
  Done when a browser spec on the fake API finds no New review task or Run a model control for a project viewer on the project page, its Tasks tab and its Slides tab, and finds them for an owner, and the deployed app does the same for a viewer account.
  Depends on nothing. Size: S.

- [x] PROTO-244 · A slide title with the remote badge keeps a readable width on the Slides tab at 1024 px
  Found while fixing main CI under TEST-062 on 2026-11-30. At 1024 px the Slides tab title of a slide that carries the remote badge, such as tumor_090, can shrink to almost nothing beside the row checkbox column. The title should keep a readable minimum and truncate with its full name on hover, the badge should not push it out, and case-forms-fit.spec.ts must still fit.
  Done when a browser spec on the fake API measures the tumor_090 title at 1024 by 700 at no less than a set minimum with the row still inside the tab, case-forms-fit.spec.ts and touch-targets.spec.ts still pass, and the deployed app shows the title at 1024 px.
  Depends on nothing. Size: S.

- [x] PROTO-245 · The sample's tumor heatmap carries its level
  The deployed walk of v0.76.1 (docs/results/2026-11-30-deployed-walk-of-v0-76-1.md, gap 1) found that the sample's tumor heatmap PNG on test_065 has an empty parfocal:level text chunk and its /heatmap answers level null, while a real tumor run writes level 6. The seeded heatmap grid from PROTO-240 stores no level. Give the seeded grid the level a real run would write, and make the PNG export refuse or name a missing level rather than write an empty chunk.
  Done when an API db test seeds the sample and reads a non-null level from /heatmap and the PNG text chunk, a test covers a grid without a level, and the deployed sample's Heatmap PNG carries the level.
  Depends on nothing. Size: S.

- [x] PROTO-246 · The magnification bar shows on a slide with no pixel size
  PROTO-229 (the guided zoom readout on a slide with no pixel size) left the magnification bar hidden on slides with no stated scale, such as CMU-1.tiff, which also hides its brightness control there. Show the bar on such slides with its relative zoom steps and the brightness control, without objective labels it cannot know, and say why the magnification is not known.
  Done when a browser spec on the fake API opens a slide with no pixel size and finds the magnification bar with working zoom steps and brightness and no objective numbers, the bar on a calibrated slide is unchanged, and the deployed app shows it on CMU-1.tiff.
  Depends on nothing. Size: S.

- [x] PROTO-247 · Compare draws the outlines of a cells only result set
  PROTO-234 (Show and Compare on a result set row) opens compare with the chosen set left and another ready set right, and a cells only set in the right pane shows its name but no outlines (apps/web/src/viewer/compare-panes.tsx). Draw its cells in either pane as the single view draws them, by outline or dot as the person's display setting says.
  Done when a browser spec on the fake API compares a region set with a cells only set in both orders and finds drawn cells in the cells pane, and the deployed app draws them on CMU-1-JP2K-33005.svs.
  Depends on nothing. Size: S.

- [x] PROTO-248 · Dragging a slide row shows a small preview, through Pragmatic drag and drop
  On 2026-11-30 the owner found that dragging a slide row on the project's Slides tab drags a picture of half the page with it. PROTO-089 (case forms fit the window, slides drag between cases) hand-rolled native drag events on the table row, so Chrome snapshots the row's box with the header and sidebar around it, and it skipped ADR 0149 (Pragmatic drag and drop for the first in-app drag). Install Pragmatic drag and drop, move the slide row and case header drop targets onto it, and draw a small chip with the slide's thumbnail and name as the drag preview.
  Done when the slide drag spec still moves a slide into a case and back to Loose slides, a unit or browser check finds the custom preview instead of the row snapshot, and the deployed Slides tab drags only the chip.
  Depends on PROTO-089. Size: S.

- [x] PROTO-253 · The report editor drags blocks through Pragmatic drag and drop
  On 2026-12-01 the owner asked to move the report editor's drags onto Pragmatic drag and drop, as PROTO-248 (slide drag preview) did for slide rows, if it makes them more resilient. The block catalogue in packages/ui report-editor.tsx and the page blocks in report-editor-pages.tsx hand-roll native drag events: the insert marker flickers as the pointer crosses a block's children, and a drag dropped outside or cancelled leaves the marker shown. Move the catalogue, the page blocks and the page end onto Pragmatic drag and drop with the same before or after rule, so the admin template editor and the evaluation arrange editor drag the same way.
  Done when a browser spec drags a catalogue block onto a page, reorders a block before and after another, and drops a drag off the page leaving the blocks and no marker, the keyboard moves still work, and the deployed template editor drags a block.
  Depends on PROTO-248. Size: S.

- [x] PROTO-255 · The disagreement queue sends rows to an adjudicator from a Send several mode, not from row checkboxes
  On 2026-12-02, in study task 10, the owner found the queue's row checkboxes confusing: they read as done marks, and nothing says they pick rows to send to an adjudicator. Of three variants the owner chose A. Rows carry no checkbox by default. The Decide panel offers Ask an adjudicator beside the decision buttons for the current row, opening the existing send dialog. A Send several button above the list shows checkboxes on the rows that can still be sent, with a sticky bar that says how many are picked and offers Send to an adjudicator and Cancel. Leaving the mode clears the picks.
  Done when a browser spec on the fake API finds no checkbox in the queue at first, sends the current row from the Decide panel, and in Send several mode picks two rows and sends them, and the queue's existing specs and the app tour's queue-send step still pass.
  Depends on ADJ-002. Size: S.

- [x] PROTO-258 · The Team page lists people, not tasks
  On 2026-12-02 the owner asked why Team exists beside the project's Review tasks tab and My work's Assigned by me, which list the same tasks, and took option A of decision 192 (what the Team page is for). Team becomes about people: one row per person in the workspace with their open slides across every review task, how far behind they are against due dates, Nudge and Reassign from that row, and a way to open the tasks behind the number. The Done tab goes, because Assigned by me and the project tab list signed off tasks. The Timing tab from PROTO-256 (the Task timing and Dataset pages have entry points in the app) stays.
  Done when a browser spec on the fake API finds one row per reviewer with their open slide count across tasks, nudges and reassigns from a person's row, opens the Timing tab, and the app tour's Team steps still pass.
  Depends on PROTO-256. Size: M.

- [ ] PROTO-259 · Every button that starts an action shows a spinner until it finishes
  On 2026-12-02 the owner asked that Submit and every other button in the app show a spinning loader while its action runs, and that every place be checked. The shared Button in packages/ui has no busy state today, and only Submit got one (PROTO-230, Submit shows a spinner). Button gets a busy prop that shows a spinner in place of its icon, keeps its width, sets aria-busy and blocks a second press. Every button in apps/web that waits on a request, such as Submit, Save, Send, Delete, Invite, Upload and Export, passes its mutation's pending state to it.
  Done when a unit test shows a busy Button with a spinner, aria-busy and a blocked second click, a Storybook story shows it, a script or test lists every Button whose handler calls a mutation and finds none without busy, and a browser spec on the fake API with a delayed response sees the spinner on Submit, a dialog Save and a Delete.
  Depends on PROTO-230. Size: M.

- [ ] PROTO-260 · Decisions and cell retyping show at once and save in the background
  On 2026-12-02 the owner found that pressing agree, disagree, unsure or a cell type waits for the server before the object changes, which feels very slow on the deployed app. The press updates the object, the counts and the progress ring at once from the query cache, moves to the next object without waiting, and saves in the background in order. A failed save rolls the object back, keeps a retry, and says so in the save status, the way annotation autosave already does (ANN-021, autosave with optimistic updates and retry). Undo still works on an unsaved change.
  Done when a browser spec on the fake API with a two second delay on the decision call sees the object, the counts and the next object change before the response arrives, a forced failure rolls back and shows a retry, a cell retype behaves the same, and a unit test covers the rollback in the cache.
  Depends on ANN-021. Size: M.

- [x] PROTO-257 · The Dataset page reads as numbered steps with a live preview
  On 2026-12-02 the owner found the Dataset page unclear: what it is for and in which order to use it. It becomes a page of numbered steps, final layer for a review task, choose what goes in, freeze a version and use a version, with a plain lead line, a step strip that ticks what is done, filters with origin colour dots beside a live preview led by the object count and a stacked bar of where the objects came from, and versions and patch exports as rows with Download and Cut patches buttons.
  Done when the dataset page and quiet screens specs on the fake API pass and the owner sees the new layout.
  Depends on PROTO-256. Size: S.

- [x] PROTO-256 · The Task timing and Dataset pages have entry points in the app
  On 2026-12-02 an audit of every route found the Task timing page (`/kpi`) reachable only by its URL and the app tour, and the owner did not know the Dataset page (`/tasks/<task>/dataset`) existed, because only the sign-off dialog and the viewer's export menu open it. Of four variants each the owner chose a Timing tab on the Team page that shows the Task timing figures, and a Dataset link on each task row of the project Tasks tab next to the row's existing links. The `/kpi` address keeps working and the app tour's timing step goes to the new tab.
  Done when a browser spec on the fake API opens the Team page, picks the Timing tab and finds the timing table, and opens the Dataset page from a task row's Dataset link, and the app tour and existing Team and Tasks tab specs still pass.
  Depends on EXP-006, PROTO-115. Size: S.

- [x] PROTO-254 · Every comment box offers people after @ and marks a matched mention
  On 2026-12-02 the owner typed @Yuri in a pin thread's reply box and no list of people showed. Only the object comment box and the decision note had the mention picker. The pin thread popover, the new pinned thread and the region or object composer in the annotate workspace had only the # reference picker. Give every comment box the same picker as Slack does, people matching the typed letters with arrows, Enter or Tab to pick and Escape to dismiss, and draw a picked or typed @Name of a project member in the accent colour inside the box before it is sent.
  Done when unit tests cover the shared picking hook and the mention spans of a draft, and a browser spec on the fake API types @ in a pin thread reply, picks a person from the list and finds the mention marked in the box.
  Depends on COLLAB-006. Size: S.

- [x] PROTO-249 · Wheel and trackpad zoom in compare panes is gentle and follows the pointer
  On 2026-11-30 the owner found compare zooms far too fast and strong. SlideStill (apps/web/src/screens/review/slide-still.tsx) multiplies the scale by 1.15 on every wheel event whatever its size, so a trackpad's stream of small events races, and it zooms around the pane centre. Use the engine's wheel model (wheelIntent and the wheel classifier in packages/viewer-engine/src/input/wheel.ts) so a mouse notch and a pinch zoom by the same amount as the single viewer, a two finger trackpad scroll pans, and the point under the pointer stays put, also in a rotated pane.
  Done when unit tests show a trackpad burst zooms no more than the single viewer and the point under the pointer stays fixed at 0° and 90°, and a browser spec on the fake API wheels a compare pane by one notch and finds one engine step of zoom.
  Depends on nothing. Size: S.

- [x] PROTO-250 · Every compare pane rotates by a typed angle, alone or locked together
  On 2026-11-30 the owner asked to rotate any compare pane, not only the right one, to lock rotation so panes turn together or one at a time, and to type the angle in degrees instead of only 15° steps. The left pane is the live engine viewer and has no rotation today (apps/web/src/viewer/compare-panes.tsx forces it to 0°). Give each pane the rotate control with an editable degree field, add a rotation lock beside Linked that turns all panes by the same amount when on, and keep the saved alignment per slide pair working.
  Done when unit tests cover typed angles (wrapping, decimals, bad input), locked and unlocked turns, and a browser spec on the fake API types 37 into the left pane, finds both panes turned when locked and only one when not.
  Depends on nothing. Size: M.

- [x] PROTO-251 · A compare pane chooses which result set it shows, also on the same slide
  On 2026-11-30 the owner asked to compare different result sets of one slide in the compare view. PROTO-234 (Show and Compare on a result set row) only passes one set to the left and one to the right, and the panes have no way to change it. Give each pane header a result set choice (none or any ready set of that slide), draw it as PROTO-247 (compare draws a cells only set) does, and keep the choice in the address so a reload keeps it.
  Done when a browser spec on the fake API puts the same slide in both panes with two different sets, finds each pane drawing its own set, and a reload keeps both.
  Depends on PROTO-247. Size: M.

- [x] PROTO-252 · Compare opens with a setup that asks what to compare with what
  On 2026-11-30 the owner asked that Compare starts by choosing what to compare to what. Pressing Compare on a slide or a result set row opens a small setup with the left side already filled with what was pressed and the right side to choose, as a slide and result set (the same slide's other sets first, then the case's other slides), or a slide to pick in the viewer. The setup starts on today's guess, so pressing Compare at once lands where it did before.
  Done when a browser spec on the fake API presses Compare on a result set row, keeps or changes the right side in the setup, and lands in compare with the chosen sets drawn, and Cancel leaves the Slides tab as it was.
  Depends on PROTO-251. Size: M.

- [x] EXP-018 · The moderator prepares a participant project from the console for the code the page shows
  The deployed walk of v0.46.0 found that the participant page makes a random code, while EXP-016 seeds a project for a code given on the command line, so no project matches and Start task stays disabled with no reason while the page calls /api/projects//review-tasks. The local seed command also needs a Neon key, and the one in ~/.config/parfocal is scoped to a deleted project. Let the moderator type or accept the code in the console and press Prepare the participant, which seeds the project on the server, in the Modal seed function as OPS-039 does, and needs admin rights, so nobody needs local database keys. The participant page finds its project by code, and Start task says why it is off when there is none.
  Done when an API test seeds and removes a participant project through the new route, a Playwright spec on the fake API prepares a participant and starts task 1, and a deployed dry run as one code goes from Prepare to the thank-you page, recorded in a result file.
  Depends on EXP-015, EXP-017. Size: M.
- [x] EXP-019 · Round 5 measures dead clicks and time to first action exactly as round 4 did
  PILOT-012 and EXP-015 found that round 5 counts dead clicks under its own rule and defines time to first action as task start to the first press, key or wheel, while nobody checked how round 4 got its 15% dead clicks (42 of 277) and 4.8 s median. Round 4's recorder in /Users/yuriifedas/WebstormProjects/poc/study counts a dead click as a click inside the app on nothing clickable (proto.js calls studyHook deadclick when the target has no data-act, data-go, data-tool, data-cell or open popover), and its dashboard (public/index.html and results.js) computes the time to first action. Read both, write the exact round 4 definitions into docs/project/study-round-5.md with file and line, and change the round 5 recorder and scripts/study so both numbers are computed the same way on the real app, with a clickable rule that matches round 4's intent (a click on nothing that reacts). Keep the old round 5 values as extra columns if they differ. Then the round 4 against round 5 table can drop its not comparable labels, or keep them only where a real difference remains, stated in one sentence each.
  Done when the protocol cites round 4's definitions, unit tests show both metrics on a fixed trace match a hand count by round 4's rule, and the comparison table labels say exactly what still differs.
  Depends on EXP-015, PILOT-012. Size: M.
- [x] EXP-020 · A prepared participant joins a remote moderated session by one link
  Decision 176 (whether the next usability round is moderated or remote), answered on 2026-11-25 as "b, but moderated so system has to be prepared". The round runs remotely in the participant's own browser while the moderator watches over a video call and hears them think aloud, so the system must be ready before the call. From the console, the moderator prepares a participant as EXP-018 (the moderator prepares a participant project from the console) does and gets one link that expires after one use or a day. The link signs the participant into a study only seat on the prepared project with no account to create, no password and no access outside the study, and opens the study page at task 1. The moderator's console shows the participant's progress live. PILOT-005 (moderated usability study, second round) runs this way.
  Done when an API test prepares a participant, redeems the link once and is refused a second time and after expiry, a browser spec on the fake API opens the link in a fresh context and reaches task 1 with no sign-in, the console shows that participant's progress, and a deployed dry run with one code goes from the link to the thank-you page, recorded in a result file.
  Depends on EXP-018. Size: M.

- [x] EXP-021 · A moderator new to the study workspace joins it as an admin
  Decision 178 (who may remove a prepared study participant), option B, answered on 2026-11-25. EXP-018 (the moderator prepares a participant project from the console) seeds the participant project with the moderator's own account as its seat, and a moderator new to the study workspace joins it as a researcher without admin rights, so they cannot remove the project there. Make that new seat join with admin rights, so the moderator prepares and removes participants from the study workspace itself, and drop the command line remove the dry run prints.
  Done when an API test prepares a participant as a moderator new to the study workspace, finds the seat an admin, and removes the project from that workspace, and the deployed dry run removes it from the console.
  Depends on EXP-018. Size: S.

- [ ] EXP-022 · Study recordings are backed up to R2 and deleted after the defence
  Decision 180 (how long study recordings are kept), option A with a backup, answered on 2026-11-25 as "a, back up them somewhere, r2 maybe". EXP-015 (study sessions and traces reach the server) keeps each participant's raw traces and answers in the database. Back them up as an export to a `study/` prefix of the R2 bucket `parfocal-prod` after each session and nightly, with no PHI and no names, and add a delete step that, on a date set in config, removes the raw traces from the database and from R2 and keeps only the anonymous tables and notes that went into the thesis. The defence date is TODO until the owner sets it. Log the bucket writes as production touches with their cost.
  Done when a test writes a backup of a fake session and reads it back, a test of the delete step on a past date leaves only the anonymous tables, and the first real backup to R2 is listed in the log with its size and cost.
  Depends on EXP-015. Size: S.

- [ ] EXP-023 · A remote study participant holds a study only role
  EXP-020 (a prepared participant joins a remote moderated session by one link) seats each remote participant as a researcher in the study workspace, so the participant could create a project there, and its ADR leaves a narrower role as a TODO. Add a study participant role that reaches only that participant's own prepared project and the study page, with no project creation, no other project and no console, and seat join link participants with it.
  Done when an API test seats a participant by a join link and is refused creating a project, listing other projects and the console, a browser spec on the fake API finds no New project or Admin for that seat, and the deployed join dry run still reaches the thank-you page.
  Depends on EXP-020. Size: S.

---

## Later epics (not in v1, kept for planning)

- DICOMweb reader and DICOM WSI ingest (doc 20 §3.4).
- MRXS, iSyntax (libisyntax to WASM), CZI and VSI readers.
- SFTP or SMB scanner shares and watching a link for new slides as import sources. Watched buckets are REMOTE-004.
- LIS integration over HL7 v2 and FHIR with a real LIS, now an idea with the rest of the hospital direction.
- Offline cases with a service worker cache.
- CRDT multiplayer annotation.
- IVDR, FDA and EU AI Act regulatory evidence packages.
- Full localisation (Czech first).
- Foundation-model features beyond tumor maps (tissue classification, search by similar region).
