# Decision records

One file per decision, numbered in order. Copy [0000-template.md](0000-template.md) to start a new one. Accepted records are never rewritten. A change of course gets a new record that supersedes the old one.

Status is one of `Proposed`, `Accepted`, `Rejected` or `Superseded by NNNN`.

| # | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-docs-as-project-memory.md) | Keep project memory in `docs/` and share one agent guide | Accepted | 2026-10-06 |
| [0002](0002-planning-baseline.md) | Adopt the planning-session decisions as the baseline | Accepted | 2026-10-06 |
| [0003](0003-pilot-platform-architecture.md) | Pilot platform architecture on Cloudflare, Modal and Neon | Accepted | 2026-10-06 |
| [0004](0004-cloud-dev-resources.md) | Use free cloud resources in development instead of local emulators (replaces rule 5 of 0003) | Accepted | 2026-10-06 |
| [0005](0005-external-sends-only-in-production.md) | Send email, telemetry and analytics only from production (replaces four rows of 0004) | Accepted | 2026-10-06 |
| [0006](0006-monorepo-tooling.md) | Monorepo tooling: pnpm, Turborepo, TypeScript 7, Biome and type-aware Oxlint | Accepted | 2026-10-06 |
| [0007](0007-python-tooling.md) | Python 3.14 with uv, Ruff, basedpyright and pytest | Accepted | 2026-10-06 |
| [0008](0008-typescript-internal-packages.md) | TypeScript packages share source instead of project references | Accepted | 2026-10-06 |
| [0009](0009-quality-gates.md) | Quality gates: lefthook, betterleaks, type-aware Oxlint rules and solution-style tsconfigs | Accepted | 2026-10-06 |
| [0010](0010-ci-runners-and-suites.md) | GitHub Actions with hosted runners and a nightly self-hosted Mac GPU runner | Superseded by 0011 | 2026-10-06 |
| [0011](0011-hosted-ci-only.md) | Hosted CI runners only, no GPU-heavy test suites | Accepted | 2026-10-06 |
| [0012](0012-ux-round-2-prototype-revisions.md) | Prototype round 2: staging-first findings, quiet top bar, upload window and clearer compare | Accepted | 2026-10-07 |
| [0013](0013-cell-findings-shortcuts-and-ai-on-upload.md) | Prototype round 3: cell findings from zones of unsure cells, a neutral unsure colour, a shortcut editor and AI steps on upload | Accepted | 2026-10-07 |
| [0014](0014-conventional-commits-and-releases.md) | Conventional Commits with backlog scopes, and releases cut locally with git-cliff | Accepted | 2026-10-08 |
| [0015](0015-vite-build-tool.md) | Vite 8 as the build tool and dev server | Accepted | 2026-10-08 |
| [0016](0016-react-19-spa-compiler-strictmode.md) | React 19 SPA with React Compiler, and StrictMode around the viewer | Accepted | 2026-10-08 |
| [0017](0017-orval-api-client.md) | Orval generates the typed API client from FastAPI's OpenAPI 3.1 | Accepted | 2026-10-08 |
| [0018](0018-postgres-sqlalchemy-rls.md) | Postgres 17 with PostGIS, SQLAlchemy 2.1 on asyncpg, Alembic and row-level security per transaction | Accepted | 2026-10-08 |
| [0019](0019-soft-delete-policy.md) | Soft delete only for user-deletable clinical records, hard delete only by retention jobs | Accepted | 2026-10-08 |
| [0020](0020-authorization-rls-scopes-and-rbac.md) | Authorization: tenant row-level security, restrictive guest scopes and role permissions in code | Accepted | 2026-10-08 |
| [0021](0021-chosen-home-worklist-status-board-and-account-menu.md) | Prototype round 4: launchpad home, worklist by day with a preview on demand, status board, account menu, upload from a link and a fixed settings window | Accepted | 2026-10-08 |
| [0022](0022-sign-out-report-standards-and-pdf-preview.md) | Sign-out report built to CAP synoptic rules with ICCR datasets and TNM 8, with a PDF preview, print and share | Accepted | 2026-10-08 |
| [0023](0023-gap-review-backend-first.md) | Gap review: one case state model, cases from the LIS first, roles narrowed by folders, team control, and backend before UI | Superseded by 0053 | 2026-10-10 |
| [0024](0024-workspaces-are-tenants.md) | Each workspace is a tenant, organisations group them, and platform operators manage both | Accepted | 2026-10-13 |
| [0025](0025-zitadel-bff-login.md) | Zitadel Cloud behind a FastAPI backend-for-frontend with sessions in Postgres | Accepted | 2026-10-13 |
| [0026](0026-roles-and-permission-matrix.md) | Six roles and the UX kit's permission matrix in code, declared on every route | Superseded by 0061 | 2026-10-13 |
| [0027](0027-audit-log-hash-chain-in-postgres.md) | Audit log as an append-only Postgres table with a hash chain per workspace and people named by erasable pseudonyms | Accepted | 2026-10-14 |
| [0028](0028-data-classes-on-columns.md) | Five data classes declared on every column, with a generated data map | Accepted | 2026-10-14 |
| [0029](0029-service-accounts-with-own-api-tokens.md) | Service accounts per workspace with our own hashed API tokens and narrow scopes | Accepted | 2026-10-14 |
| [0030](0030-invitations-bound-to-verified-email.md) | Invitations bound to a verified email, accepted by a signed-in person, with operators inviting first administrators | Accepted | 2026-10-14 |
| [0031](0031-idle-lock-from-explicit-activity.md) | Idle lock driven by explicit activity, unlocked by signing in again, with limits set per workspace | Accepted | 2026-10-14 |
| [0032](0032-signing-rights-on-the-membership.md) | Signing rights on the membership, decided by one function, changed only by a lead | Superseded by 0056 | 2026-10-14 |
| [0033](0033-envelope-encryption-with-tenant-data-keys.md) | Envelope encryption with versioned tenant data keys under a rotating master keyring | Accepted | 2026-10-14 |
| [0034](0034-blind-indexes-for-encrypted-patient-identifiers.md) | Exact-match blind indexes for encrypted patient identifiers, with name search by whole words | Accepted | 2026-10-14 |
| [0035](0035-fhir-r4-through-fhir-resources-r4b.md) | FHIR R4 on the wire through fhir.resources' R4B models, with codes checked by us and no FHIR server | Accepted | 2026-10-14 |
| [0036](0036-case-data-model.md) | Case data model: patient, case, specimen, block and slide, with the kit's ten states and FHIR's codes | Superseded by 0063 | 2026-10-14 |
| [0037](0037-accession-number-templates.md) | Accession numbers from a per-workspace template with a counter per prefix and year | Superseded by 0058 | 2026-10-14 |
| [0038](0038-case-state-machine.md) | Case state machine: named events with allowed actors, derived moves by the system, cancel and restore by leads | Superseded by 0057 | 2026-10-14 |
| [0039](0039-email-through-resend-with-phi-rules.md) | Send email through Resend, with bounce handling and a rule that email never carries PHI | Accepted | 2026-10-14 |
| [0040](0040-observability-and-phi-scrubbing.md) | Observability with OpenTelemetry, Grafana Cloud and Sentry, and one PHI scrubbing rule set | Accepted | 2026-10-14 |
| [0041](0041-identity-and-authorization-rechecked.md) | Identity and authorization rechecked in October 2026: Zitadel Cloud and row-level security with roles in code both confirmed | Accepted | 2026-10-14 |
| [0046](0046-roles-narrowed-by-folders.md) | Folder-scoped permissions apply inside a person's folders, unfiled cases stay open, and leads may work in every folder | Superseded by 0059 | 2026-10-14 |
| [0042](0042-model-licensing-policy.md) | Model licensing policy: Parfocal is commercial, and the registry blocks any model whose weights or training data licences are not confirmed | Rejected | 2026-10-14 |
| [0045](0045-forms-and-validation.md) | Forms with TanStack Form and Zod 4, and report forms driven by template data | Accepted | 2026-10-14 |
| [0044](0044-background-jobs-and-workflows.md) | Background jobs and workflows on Postgres tables with leases, confirming the default of ADR 0003 | Accepted | 2026-10-14 |
| [0047](0047-emergency-access-with-a-reason.md) | Emergency access: a written reason opens one case for a lab-set time, administrators included | Superseded by 0066 | 2026-10-14 |
| [0051](0051-availability-status-and-back-up.md) | Availability status per workspace, with an away person's new cases going to their back-up | Superseded by 0055 | 2026-10-15 |
| [0052](0052-task-board-from-backlog-and-claim-files.md) | A task board read from the backlog, with one claim file per task | Accepted | 2026-10-15 |
| [0043](0043-server-slide-reading.md) | Server slide reading with OpenSlide first, tiffslide for OME-TIFF and tifffile for validation | Accepted | 2026-10-15 |
| [0048](0048-routing.md) | Routing with TanStack Router and Zod search params | Accepted | 2026-10-15 |
| [0049](0049-server-state-and-data-fetching.md) | Server state in TanStack Query v5 on the generated client, with event-driven invalidation | Accepted | 2026-10-15 |
| [0050](0050-deploy-pipeline-and-previews.md) | Deploy pipeline and per-pull-request previews on Cloudflare, Modal and Neon | Accepted | 2026-10-15 |
| [0053](0053-ai-results-review-direction.md) | Parfocal becomes an AI results review app, the hospital sign-out workflow is kept as ideas, and the built hospital code is reverted or reworked | Accepted | 2026-10-17 |
| [0054](0054-hospital-code-inventory-and-revert-order.md) | The built hospital code is reverted first, then the roles change, then cases move into projects, with migrations edited in place | Accepted | 2026-10-17 |
| [0055](0055-away-until-with-a-note.md) | Availability is available or away, with an optional end and note, and no back-up | Accepted | 2026-10-17 |
| [0056](0056-no-signing-rights.md) | Signing rights, supervision and stored signatures are removed | Accepted | 2026-10-17 |
| [0057](0057-no-case-state-machine.md) | Cases have no state machine, and the slide pipeline per task takes its place | Accepted | 2026-10-17 |
| [0058](0058-typed-case-ids.md) | Case IDs are typed or come from file names, and accession templates and counters are removed | Accepted | 2026-10-17 |
| [0059](0059-no-folders.md) | Folders are removed, and access is by role across the workspace until project roles land | Accepted | 2026-10-17 |
| [0060](0060-no-sign-out-permissions-or-guest-scope.md) | The sign-out permissions, the outside consultant and the guest scope are removed | Accepted | 2026-10-17 |
| [0061](0061-researcher-reviewer-and-admin-roles.md) | Workspace roles are researcher, reviewer and admin, with owner, reviewer and viewer per project | Superseded by 0096 | 2026-10-17 |
| [0062](0062-project-model.md) | Projects hold optional cases, slides and result sets, need a membership to open, and own their patients | Accepted | 2026-10-17 |
| [0063](0063-cases-and-slides-in-projects.md) | Cases and slides live in projects, a case is optional, and the hospital case columns are gone | Superseded by 0450 | 2026-10-17 |
| [0064](0064-project-api.md) | The project API: numbered per workspace, membership to read, owners to change, archive instead of delete | Accepted | 2026-10-17 |
| [0065](0065-project-role-enforcement.md) | Project roles narrow the workspace grant, only workspace members reach workspace routes, and owners stay researchers | Accepted | 2026-10-17 |
| [0066](0066-emergency-access-per-clinical-project.md) | Emergency access opens one clinical project for a set time, for researchers and admins outside it | Superseded by 0450 | 2026-10-17 |
| [0067](0067-class-taxonomy-and-colour-check.md) | Each project has up to nine classes on keys 1 to 9, checked by CIEDE2000 under three colour-vision deficiencies, with remembered import mappings | Accepted | 2026-10-17 |
| [0068](0068-structured-logging-on-the-standard-library.md) | JSON logs from the standard library, with request context in a context variable and one access line per request | Accepted | 2026-10-18 |
| [0069](0069-slide-pipeline.md) | The slide pipeline is derived from stored facts, and people move only submit, reopen and sign-off | Accepted | 2026-10-18 |
| [0070](0070-result-file-parsers.md) | Result files are read with msgspec, shapely, the csv module, tifffile and OpenCV into one object form, with Parfocal JSON v1 as the native format | Accepted | 2026-10-18 |
| [0071](0071-object-id-grammar.md) | Object IDs are a kind letter and a per-slide number, paths are percent-encoded with `~` for loose slides, and IDs carry across result sets by IoU 0.5 or 4 µm | Accepted | 2026-10-18 |
| [0072](0072-decisions-reasons-and-opinion-forms.md) | A decision is one current answer per reviewer, task and object with a coded reason, and the opinion form is a versioned list of four question kinds | Accepted | 2026-10-18 |
| [0073](0073-audit-queries-and-signed-export.md) | Audit queries for admins, and exports signed with an Ed25519 key derived per workspace from the master key | Accepted | 2026-10-18 |
| [0074](0074-notifications-as-rows-with-an-email-outbox.md) | Notifications are rows routed by per-kind preferences, with email sent from an outbox after commit and STACK-036 confirmed | Accepted | 2026-10-18 |
| [0075](0075-slide-thumbnails-and-overviews.md) | Thumbnails (256 px) and overviews (1024 px) are JPEG renders of the slide pyramid through the reader of record, with goldens for colour | Accepted | 2026-10-18 |
| [0076](0076-annotation-and-ai-result-storage.md) | AI cells are binary chunks with a summary in object storage, AI regions and human annotations are PostGIS rows with a version table | Accepted | 2026-10-18 |
| [0077](0077-result-sets.md) | A result set is created importing, filled by the worker and then immutable in the database, soft-deleted, and the reviewed-delete confirmation moves to RSET-009 | Accepted | 2026-10-18 |
| [0078](0078-review-task-model.md) | A review task pins one finished result set per slide, stores assignments from its split, and opens task slides to their reviewers | Accepted | 2026-10-18 |
| [0079](0079-reviewed-layer.md) | The reviewed layer is one edit row per task, reviewer and AI object, plus task annotations for added objects | Accepted | 2026-10-18 |
| [0080](0080-disagreement-rule-and-sign-off.md) | Disagreements are reviewers who differ or a majority against the AI, and sign-off needs every slide submitted and an empty queue | Accepted | 2026-10-18 |
| [0081](0081-uploads-are-checked-by-structure.md) | Uploads are checked by structure (format, byte ranges, zip CRCs) without an antivirus scanner | Accepted | 2026-10-18 |
| [0082](0082-my-work-query-api.md) | My work is three read endpoints, one per tab, with keyset pages for All slides and the storage filter moved to REMOTE-001 | Accepted | 2026-10-18 |
| [0083](0083-typst-for-report-pdfs.md) | Report PDFs are rendered with Typst from the evaluation data, deterministic with the sign-off time as timestamp | Accepted | 2026-10-18 |
| [0084](0084-evaluation-metrics.md) | Evaluation metrics count AI objects against the reviewers' consensus, with kappa between reviewers, and the decisions API moves to ADJ-006 | Accepted | 2026-10-18 |
| [0085](0085-home-aggregate-api.md) | Home is one aggregate read, `GET /api/me/home`, with resume derived from review activity and the announcements API split into HOME-011 | Accepted | 2026-10-18 |
| [0086](0086-node-staging-rules.md) | Node staging is a pure function, the largest area by its best size leads, and a node settles only when no other area can outrank it | Accepted | 2026-10-18 |
| [0087](0087-origin-check-on-cookie-writes.md) | Cookie-authenticated writes must come from the app origin, checked by `Origin` or `Sec-Fetch-Site` | Accepted | 2026-10-18 |
| [0088](0088-rate-limits-in-postgres-and-at-the-edge.md) | Rate limits per person and per workspace are counted in Postgres by the API, and per-IP limits sit at the edge | Accepted | 2026-10-18 |
| [0089](0089-retention-purge-and-audit-re-anchor.md) | Retention purges expired soft-deleted records through one database function, and old audit entries are purged with a re-anchor | Accepted | 2026-10-18 |
| [0090](0090-access-export-and-erasure.md) | People export their own data, project owners export and erase patients, and an erased person keeps their work under "Former member" | Accepted | 2026-10-18 |
| [0091](0091-notification-catalogue-and-targets.md) | Notifications follow one catalogue of kinds with a target and a template each, and links open the notification, which resolves its target (replaces the link form of 0074) | Accepted | 2026-10-18 |
| [0092](0092-email-digest-and-quiet-hours.md) | Each person chooses immediate, hourly or daily email and quiet hours in their own time zone, and mandatory kinds are never held | Accepted | 2026-10-18 |
| [0093](0093-evaluation-metrics-and-datasets.md) | Model evaluation uses PQ, AJI, mIoU, NoC, ECE and FROC on held-out sets kept outside the repository, each used within its licence | Accepted | 2026-10-18 |
| [0094](0094-search-on-postgres.md) | Search runs in Postgres under row-level security, with labels matched by ILIKE and patients by whole-word blind tokens | Accepted | 2026-10-18 |
| [0095](0095-ux-round-5-upload-by-slide-and-decision-notes.md) | Upload has three steps with results under their slides, decision reasons become optional and several, the magnification bar folds to a chip and slides load coarse first, plus passkey sign-in and the storage bar | Accepted | 2026-10-19 |
| [0096](0096-researcher-and-reviewer-with-admin-rights.md) | Workspace roles are researcher and reviewer, admin is a right a researcher holds, clinical sign-out is a project right with co-sign for members without it, and each role's responsibilities are written down | Accepted | 2026-10-20 |
| [0097](0097-report-templates-built-from-blocks.md) | The evaluation report is built from blocks, and study templates preset a review task and its report | Accepted | 2026-10-20 |
| [0098](0098-viv-and-deck-gl-versions.md) | Viv 0.23 on deck.gl 9.4 and luma.gl 9.4.2 over WebGL2, with deck.gl's WebGPU backend as the alternate route and a dispose wrapper for the canvas leak | Accepted | 2026-10-23 |
| [0099](0099-tiff-and-zarr-readers-in-the-browser.md) | The browser reads TIFF with geotiff.js and OME-Zarr with zarrita, behind one PixelSource interface with a tested workaround for each known reader bug | Accepted | 2026-10-23 |
| [0100](0100-viewer-hot-path-state-outside-react.md) | Viewer hot-path state lives in the engine and React reads it through useSyncExternalStore with a selector | Accepted | 2026-10-23 |
| [0101](0101-golden-image-comparison.md) | Golden images are rendered on SwiftShader everywhere and compared per channel with per-codec tolerances, after an empty-frame check | Accepted | 2026-10-23 |
| [0102](0102-viv-route-feeds-a-virtual-rgb-ladder.md) | The Viv route hands MultiscaleImageLayer a virtual power-of-two ladder of interleaved RGB tiles built from our PixelSource, with the YCbCr conversion done once in the reader | Accepted | 2026-10-23 |
| [0103](0103-memory-settings-and-test-baseline.md) | Deck memory settings live in one shared module, uint8 channels upload as r8unorm through a patched upload, and the memory test takes its baseline after one warm-up cycle | Accepted | 2026-10-23 |
| [0104](0104-camera-controller-motion.md) | The camera controller runs inside the engine's frame with an injected clock, clamps every target before deriving a path, and flies the van Wijk and Nuij zoom and pan path in 400 to 700 ms by path length | Accepted | 2026-10-23 |
| [0105](0105-decode-workers-behind-one-byte-cache.md) | Six decode workers read the slide through one byte cache on the page and never drop work that has started | Accepted | 2026-10-23 |
| [0106](0106-camera-bounds-and-feel-profiles.md) | Camera bounds come from one function that follows the slide, and one live camera profile holds every tunable, with Smooth, Precise and Instant presets and reduced motion switching off the profile's motion | Accepted | 2026-10-23 |
| [0107](0107-viewer-input-binding.md) | Viewer input goes through a pure gesture interpreter, ends drags from the window and guesses the wheel device from its deltas | Accepted | 2026-10-23 |
| [0108](0108-overlay-layers-as-typed-data-over-deck-gl.md) | Overlay layers are typed data with one z-order table, drawn through deck.gl with precomputed polygon indices | Accepted | 2026-10-25 |
| [0109](0109-idle-means-zero-frames-and-hidden-tabs-keep-loading.md) | An idle viewer asks for no animation frames, and a hidden tab keeps loading on finished-read frames instead of drawing on a timer | Accepted | 2026-10-25 |
| [0110](0110-native-jpeg-decode-and-tissue-fit.md) | JPEG tiles decode natively only where a per-file probe agrees with the script decoder, and a slide opens fitted to its tissue box with a 5 percent margin | Accepted | 2026-10-25 |
| [0113](0113-interaction-signal-units-and-touch-gestures.md) | A shared interaction signal pauses background work during camera motion, one units module derives the scan objective and digital label, and the gesture interpreter reads touch taps | Accepted | 2026-10-26 |
| [0111](0111-jpeg-2000-in-the-decode-workers-and-ome-channel-pages.md) | JPEG 2000 decodes in the decode workers through OpenJPEG WebAssembly with a grey damaged-tile placeholder, and OME-TIFF channel pages become channels | Accepted | 2026-10-26 |
| [0112](0112-finest-level-sampling-and-webgl-context-recovery.md) | The finest level magnifies with nearest sampling through a guarded Viv patch, and a lost WebGL context is rebuilt from the route's own state | Accepted | 2026-10-26 |
| [0114](0114-thesis-assignment-tasks.md) | The thesis assignment adds the least sure first order (GUIDE-012) and application performance on main paths (TEST-019), and every piece of thesis material lives in a private repository | Accepted | 2026-10-31 |
| [0115](0115-production-access-and-spend-caps.md) | Agents may touch real infrastructure, read-only by default, with every production write approved by the owner and every billing service capped or alerted | Accepted | 2026-10-31 |
| [0116](0116-resumable-uploads-with-s3-multipart-and-uppy.md) | Slides upload as S3 multipart straight to R2 through Uppy in Companion mode, with the API creating, signing one 16 MiB part at a time, listing, checking equal part sizes and completing | Accepted | 2026-10-31 |
| [0117](0117-review-order-is-stored-per-task-slide.md) | The least sure first order is stored per task slide when the task is made, not computed on read, so a recalibration cannot reshuffle a running review | Accepted | 2026-10-31 |
| [0118](0118-blinding-and-a-kept-first-read.md) | Reviewers see each other's work only after they submit, the AI stays hidden from a project reviewer until their first read is recorded, and the first read is kept unchanged | Accepted | 2026-10-31 |
| [0119](0119-inbox-mutes-for-projects-tasks-and-cases.md) | A person mutes a project, a review task or a case, muted events stay in the inbox without a push or an email, and mentions, emergency access and work handed to the person still get through | Accepted | 2026-10-31 |
| [0120](0120-study-templates-are-workspace-rows-and-tasks-only-pin-them.md) | Study templates are versioned rows in each workspace with the five built-ins seeded at workspace creation, and a review task only records the version it pins | Accepted | 2026-10-31 |
| [0121](0121-s3-client-signed-by-hand-on-httpx2.md) | The Python S3 client signs requests and part URLs by hand on httpx2 and is tested against MinIO in the `db` job, instead of boto3 or aiobotocore | Accepted | 2026-10-31 |
| [0122](0122-ingest-publishes-the-slide-row-only-when-it-is-ready.md) | The ingest job creates the slide row only when the slide is ready, the upload carries the status until then through a polled status route, and label and macro images go under a prefix of their own | Accepted | 2026-10-31 |
| [0123](0123-model-runs-are-engine-jobs-per-slide.md) | A model run is one job per slide in the shared job engine, which gains paused, cancelling and cancelled, owners start, cancel, resume and retry runs, and reviewers see only the runs on their task slides | Accepted | 2026-10-31 |
| [0124](0124-labels-and-macros-only-for-whole-project-readers-in-clinical-projects.md) | Label and macro images are shown only in clinical projects to the people who read the whole project and to reviewers on their task slides, through an API route that audits every read, and are deleted with the slide and on patient erasure | Superseded by 0450 | 2026-10-31 |
| [0125](0125-result-files-pair-in-python-and-import-as-their-own-job.md) | Result files pair with slides through pure rules in py-common that an upload route runs on drop, an upload can be a result paired with a slide or a slide upload, and the result imports as its own job once its slide is ready | Accepted | 2026-10-31 |
| [0126](0126-cell-chunks-in-object-storage-with-a-summary-index.md) | Cell chunks and a summary file whose header indexes every chunk are written gzip under the result set's prefix next to the slide, schema version 1 grows only by optional fields such as `alt_class` and readers refuse an unknown version, and the API reads chunks from object storage | Accepted | 2026-10-31 |
| [0127](0127-imported-cells-keep-numbers-by-centre-and-take-the-innermost-region.md) | Imported cells inherit numbers from older sets by the ADR 0071 centre distance, matched on the vertex-mean centres of their summary files with a KD-tree, each cell takes the innermost region of its own set that holds its centre, and files of only cells import | Accepted | 2026-11-01 |
| [0128](0128-result-files-stream-through-a-byte-scanner-into-cell-columns.md) | Result files are read in batches through a byte scanner that finds the items of one JSON array and hands them to msgspec, cells are kept as numpy columns spilled to the work folder, and the ingest worker writes chunks from those columns with its own writer that a test keeps byte-identical to `build_cells` | Accepted | 2026-11-01 |
| [0129](0129-the-prototype-moves-into-react-as-the-design-source.md) | The UX kit and the hi-fi mock move into `apps/web` and `packages/ui` after the current redesign round is frozen, the kit as the Storybook catalogue and the mock as screens assembled from the design system components over MSW fake data, each feature UI task wires its screen to the API, and then the React app becomes the design source | Accepted | 2026-11-01 |
| [0130](0130-shadcn-ui-on-base-ui-with-tailwind-v4.md) | UI components are shadcn/ui on Base UI with Tailwind CSS v4, copied into `packages/ui` and styled by the kit's tokens through `@theme`, the owner's choice for the fewest problems, full customisation and the fewest hand-written components | Accepted | 2026-11-01 |
| [0131](0131-decision-styles-raw-answers-and-submit-gating.md) | A decision keeps the raw answer in the task's decision style (5-point certainty by default, Agree with the AI, Yes or no, Pick the class blind), the study template maps it to agree, not sure or disagree with a logged recompute when the mapping changes, and a slide is submitted only when every object in scope is decided, Not sure included, and every required question is answered | Proposed | 2026-11-01 |
| [0132](0132-display-settings-presets-and-task-locks.md) | Display settings sit in one panel with four groups, the task sets their defaults and may lock confidence, the heatmap, the cutoff, the other result sets and the order with a reason, and every decision records the preset in force | Proposed | 2026-11-01 |
| [0133](0133-queue-decisions-in-the-task-style-left-open-and-anonymous-adjudicators.md) | The researcher decides queued objects in the task's decision style, may leave some open on purpose, a Not sure asking for a second look also queues an object, and an adjudicator chosen from the queue sees the reviewers only as A and B (amends 0080) | Proposed | 2026-11-01 |
| [0134](0134-clinical-report-per-case-with-sign-out-and-co-sign.md) | A clinical project has a clinical report per case, laid out by a clinical report template whose sentinel node version stages every deposit, signed out under the Can sign out right of 0096 or co-signed, and amended with a reason | Superseded by 0450 | 2026-11-01 |
| [0135](0135-fake-data-through-the-api-client-with-msw.md) | Screens read fake data only through `@parfocal/api-client`, with Orval's generated MSW handlers behind the scenario seed for operations the API has and draft hooks named as Orval will name them for the rest, switched by `PARFOCAL_PUBLIC_FAKE_API` and absent from staging and production builds | Accepted | 2026-11-01 |
| [0136](0136-lean-agent-workflow.md) | A lean agent workflow: board.py as the entry point, a guard on the big docs, a short guide and budgets for subagents | Accepted | 2026-11-02 |
| [0137](0137-capability-tokens-for-slide-bytes.md) | Slide bytes are read with a ten-minute HMAC capability token from `getTileAccess` that names the tenant, slide and original and carries the byte ranges outside the main pyramid, which the edge refuses, and the viewer renews it at half its lifetime | Accepted | 2026-11-02 |
| [0138](0138-settings-catalogue-in-python-resolved-in-the-browser.md) | The settings catalogue lives in Python and generates a TypeScript twin, personal and workspace settings are JSON rows the server checks, and the browser resolves lab locked, personal, device, lab and default | Proposed | 2026-11-02 |
| [0139](0139-sample-project-flag-and-soft-delete.md) | The sample project is a `sample` column on projects, seeded on request by `createSampleProject`, soft deleted by `deleteProject` only when it is a sample, and filtered out of workspace-wide figures with `NOT_SAMPLE` | Proposed | 2026-11-02 |
| [0140](0140-realtime-rooms-and-room-tokens.md) | Realtime rooms are Durable Objects named by tenant and room, joined with a five-minute HMAC room token from `getRoomAccess` offered as a WebSocket subprotocol and renewed in band, fed by signed API calls after commit, and closed on removal through an index in the person's own room | Accepted | 2026-11-02 |
| [0141](0141-result-imports-stop-for-choices-after-a-check.md) | A result import checks the file first, stores its problems on the upload and stops until the uploader chooses a score default, a class for unclassed objects and mappings for new classes, and a file wholly outside its slide fails and changes nothing | Proposed | 2026-11-02 |
| [0142](0142-reassign-releases-started-assignments.md) | A reassign deletes the first reviewer's untouched assignments and releases the started ones with `released_at`, which keeps their decisions and first read under their name and out of their My work | Proposed | 2026-11-02 |
| [0143](0143-client-ui-state-zustand-and-xstate.md) | Each kind of client state has one home: Query for server data, router search params for shareable views, the engine for frame values, Zustand for UI state shared across panels, XState for flows with named states and guards, and the settings layers for anything kept between visits | Accepted | 2026-11-02 |
| [0144](0144-charts-hand-made-svg-with-visx.md) | Charts are hand-made React SVG in `packages/ui` with visx scales and axes when needed, coloured only by `var(--token)` strings and always readable as a table or a stated `aria-label` | Accepted | 2026-11-02 |
| [0145](0145-tables-tanstack-table-and-virtual.md) | Tables and long lists are TanStack Table 9 with TanStack Virtual 3 in semantic table markup styled by the app, with J/K moving an active row and the virtualiser kept in a small component that React Compiler skips | Accepted | 2026-11-02 |
| [0146](0146-frontend-testing-stack.md) | Frontend tests stay on `node:test` and Playwright, with Storybook stories as component tests, MSW for the API, and WebGL and WebGPU frames compared as goldens on SwiftShader in hosted CI | Accepted | 2026-11-02 |
| [0147](0147-cloud-provider-regions-and-pilot-cost.md) | The pilot stays on Cloudflare, Modal and Neon with no hyperscaler, keeps a provider table for the day real PHI arrives, and costs about $140 a month before GPU work and slide storage growth | Accepted | 2026-11-02 |
| [0148](0148-browser-ml-runtime-onnxruntime-web.md) | Browser models run on onnxruntime-web 1.31.1 in a module worker, with 4-bit MatMulNBits graphs on WebGPU and uint8 graphs on WebAssembly, decoder session first | Accepted | 2026-11-02 |
| [0149](0149-command-palette-drag-and-drop-and-hotkey-registry.md) | The command palette stays hand-written, drag and drop will be Pragmatic drag and drop, and hotkeys go through one custom registry with chords, hold versus tap at 350 ms and a rule for text fields | Accepted | 2026-11-02 |
| [0150](0150-gpu-serving-on-t4-and-l4-class-cards.md) | GPU inference runs in plain PyTorch Modal functions on T4 or L4 class cards, and A100 and H100 class GPUs are out of scope | Accepted | 2026-11-02 |
| [0151](0151-standing-approval-for-production-within-30-dollars.md) | Agents write to production under one standing yes when the change only adds and fits a $30 a month project budget, and still ask for anything destructive or that raises spend | Accepted | 2026-11-02 |
| [0152](0152-threads-on-task-slides.md) | Comment threads live on a task slide, show a blinded reviewer only their own and the researcher's, and stop taking new threads at sign-off while replies go on | Accepted | 2026-11-02 |
| [0153](0153-sidecar-tile-index.md) | Ingest writes a gzipped JSON tile index next to each TIFF-family slide, and the browser opens the directories it names in parallel instead of walking the IFD chain | Accepted | 2026-11-02 |
| [0154](0154-performance-budget-file-and-regression-rule.md) | Every performance budget lives in one file at the repository root, byte and count budgets fail at 20 percent over baseline, and time budgets declare their headroom | Accepted | 2026-11-02 |
| [0155](0155-key-registry-scopes-and-shadowing.md) | The key registry layers scopes by rank, expands key sets from the settings keymap and takes a hold time per action | Accepted | 2026-11-02 |
| [0156](0156-security-headers-in-the-edge-worker.md) | The edge Worker runs before static assets and sets a nonce CSP, COOP, COEP credentialless, CORP, Referrer-Policy, Permissions-Policy and HSTS with subdomains | Accepted | 2026-11-02 |
| [0157](0157-outline-casings-and-overlay-style-sources.md) | Every vector overlay draws over a near-black casing, AI proposals are dashes on a white casing, and each style value names its source | Accepted | 2026-11-02 |
| [0158](0158-heatmap-colormaps-and-threshold.md) | A heatmap is a probability grid coloured in the engine, with fixed colormap tables and a hide-below threshold | Accepted | 2026-11-03 |
| [0159](0159-tier-mapping-per-workspace.md) | Each workspace maps Best, Good and Fast to an exact model per task in its own table | Accepted | 2026-11-03 |
| [0160](0160-search-matches-stored-lowercase-labels.md) | Search matches stored lowercase copies of labels with LIKE instead of ILIKE, because row-level security keeps ILIKE off any index | Accepted | 2026-11-03 |
| [0161](0161-derived-overview-levels-sidecar.md) | Ingest writes the missing coarse power-of-two levels as a lossless TIFF sidecar that the pixel source appends to the slide's levels | Accepted | 2026-11-03 |
| [0162](0162-ingest-failure-classes-and-upload-refused-notification.md) | Ingest failures have two classes, set by the server, and a refused file sends an upload refused notification | Accepted | 2026-11-03 |
| [0163](0163-tumor-share-result-lab-switch.md) | Tumor share result is a lab switch per kind of case | Accepted | 2026-11-03 |
| [0164](0164-bif-frames-placed-like-openslide.md) | The browser reader places BIF camera frames on OpenSlide's even confidence-weighted pitch, not on the per-boundary layout | Accepted | 2026-11-03 |
| [0165](0165-mentions-in-thread-messages.md) | A mention is a user ID token in the message text, and it is refused for anyone who could not read the message | Accepted | 2026-11-03 |
| [0166](0166-viewer-parts-from-the-analysis-template.md) | Viewer parts from the analysis template | Accepted | 2026-11-03 |
| [0167](0167-task-invitations.md) | Task invitations ride on workspace invitations, and their email may name the project and task | Accepted | 2026-11-03 |
| [0168](0168-one-formatting-module.md) | One formatting module that reads the user's settings | Accepted | 2026-11-03 |
| [0169](0169-walking-skeleton-retrospective.md) | Walking skeleton retrospective | Accepted | 2026-11-03 |
| [0171](0171-analytics-without-device-storage.md) | Product analytics store nothing on the device, so Parfocal shows no consent banner | Accepted | 2026-11-03 |
| [0172](0172-backend-message-catalogues-and-pseudo-locale.md) | Backend messages live in keyed catalogues with a pseudo locale | Accepted | 2026-11-03 |
| [0173](0173-lingui-for-web-app-strings.md) | Lingui for the web app's strings | Accepted | 2026-11-03 |
| [0176](0176-case-view-state-model.md) | The case view state model: the slide and workspace in the path, the view in the URL, camera memory per slide while the case is open | Accepted | 2026-11-03 |
| [0179](0179-upload-and-server-readers-rechecked.md) | The upload protocol stands, and the server readers stand except that tifffile reads OME-TIFF and the worker reads unsharded OME-Zarr itself | Accepted | 2026-11-03 |
| [0182](0182-shell-routing-and-state-confirmed.md) | The shell keeps TanStack Router with Zod search params and the one-home state rule, with no upgrade due | Accepted | 2026-11-03 |
| [0185](0185-smart-minimap-state-machine-and-placement.md) | The smart minimap is one XState machine with a size mode, a fade flag and a peek overlay, placed by scoring the four corners | Accepted | 2026-11-03 |
| [0186](0186-incident-response-and-breach-notification.md) | Incident response follows GDPR with Parfocal as processor first, a 24 hour notice to workspaces and a register kept in the repository without PHI | Accepted | 2026-11-03 |
| [0187](0187-motion-tokens-scale-and-global-reduced-motion.md) | Motion tokens scale with one variable, and reduced motion is a global cut in CSS | Accepted | 2026-11-03 |
| [0189](0189-developer-drawer-control-list.md) | The developer drawer keeps the ten sections of the mock, and the debug handle is `window.__parfocal` | Accepted | 2026-11-03 |
| [0191](0191-home-layout-as-a-personal-setting.md) | The home layout is a personal setting that setup writes from the chosen role and settings change | Proposed | 2026-11-03 |
| [0194](0194-confidence-display-rules-and-evidence.md) | Confidence display rules are written over calibrated probabilities and are re-checked per typer | Proposed | 2026-11-03 |
| [0197](0197-annotate-key-map-check-and-client-geometry-libraries.md) | The Annotate key map stays as the kit has it, and the client does geometry with Clipper2, earcut through math.gl, flatbush and a small planar module of its own | Accepted | 2026-11-03 |
| [0195](0195-slide-brightness-as-a-slide-layer-tint.md) | Slide brightness is a tint on the slide layer inside the engine, so overlays keep their colour | Proposed | 2026-11-03 |
| [0202](0202-v1-model-line-up-per-tier.md) | The v1 model line-up is PathoSAM AIS and HoVer-NeXt for nuclei, the MONAI CAMELYON model for tumor, and PathoSAM for interactive outlines, all non-commercial or unconfirmed | Accepted | 2026-11-03 |
| [0227](0227-self-hosted-plex-with-optional-font-display.md) | IBM Plex is vendored into the tokens package, loads with font-display optional, and a source scan keeps every size on the type scale | Accepted | 2026-11-03 |
| [0228](0228-queue-decisions-stored-beside-the-old-choice-and-look-again-reopens-decisions.md) | A queue decision keeps the old choice column beside the new answer, and Ask both to look again marks the reviewers' decisions reopened instead of deleting them | Accepted | 2026-11-03 |
| [0229](0229-slide-camera-remembered-per-device.md) | A slide's camera is remembered on the device across visits | Accepted | 2026-11-04 |
| [0230](0230-threads-on-any-slide-with-an-optional-task.md) | Comment threads live on any slide, and the task is optional | Accepted | 2026-11-04 |
| [0231](0231-evaluation-exports-and-their-checksum.md) | Evaluation exports are rendered on request and carry a checksum of the evaluation JSON | Proposed | 2026-11-04 |
| [0232](0232-upload-wizard-sorts-dropped-files-in-the-browser-first.md) | The upload wizard sorts dropped files in the browser first and the server confirms | Proposed | 2026-11-04 |
| [0233](0233-the-server-keeps-each-reviewer-display-and-stamps-the-preset-on-a-decision.md) | The server keeps each reviewer's display per task and stamps the preset in force on every decision | Proposed | 2026-11-04 |
| [0234](0234-coverage-is-a-per-person-bitset-on-a-capped-cell-grid.md) | Coverage is a per person bitset on a capped cell grid | Proposed | 2026-11-04 |
| [0235](0235-report-pages-from-a-shared-unit-plan.md) | The report page and the PDF split blocks into pages by one shared unit plan, and a signed report keeps its layout through its pinned template version | Proposed | 2026-11-04 |
| [0236](0236-read-only-report-links-show-only-numbers.md) | A read-only report link is a hashed random token that shows only the numbers, lasts 30 days and logs every opening | Proposed | 2026-11-04 |
| [0237](0237-annotate-tasks-on-one-shared-layer.md) | A task is a review task or an annotate task, and experts annotate on one shared layer per task slide | Accepted | 2026-11-04 |
| [0238](0238-check-options-and-presets-on-annotate-tasks.md) | Annotate tasks get check options (scope, least sure first order, sign-off rule, export of unchecked AI) and presets for each research setup | Accepted | 2026-11-04 |
| [0239](0239-shared-layer-rows-in-the-annotations-table.md) | Shared layer objects as rows of the annotations table | Accepted | 2026-11-04 |
| [0240](0240-one-working-chunk-per-tile.md) | A whole-slide run writes one working chunk per tile and resumes from its job units | Accepted | 2026-11-06 |
| [0241](0241-gpu-worker-pool-limits.md) | GPU worker pool: one Modal function per model family, capped containers and scale to zero | Accepted | 2026-11-06 |
| [0242](0242-client-chunk-paging-for-large-nuclei-sets.md) | The client keeps the summary whole and pages full chunks under a vertex budget | Accepted | 2026-11-06 |
| [0243](0243-patch-reader-in-the-viewer-engine.md) | Patch reader in the viewer engine | Accepted | 2026-11-06 |
| [0244](0244-evaluation-versions-and-changes-after-sign-off.md) | Evaluation versions are stored rows, and owner changes after sign-off need a reason | Accepted | 2026-11-06 |
| [0245](0245-link-imports-fetched-by-the-worker-behind-an-address-check.md) | Link imports are fetched by the worker behind an address check | Accepted | 2026-11-06 |
| [0246](0246-pathosam-onnx-export-contract.md) | PathoSAM exports to ONNX with the legacy TorchScript exporter, a square traced orig_im_size and a gate against PyTorch | Accepted | 2026-11-06 |
| [0247](0247-annotate-slide-checks-and-sign-off.md) | Annotate slide checks and sign-off per slide | Accepted | 2026-11-06 |
| [0248](0248-detector-runner-stitches-full-resolution-ais-maps.md) | The detector runner stitches full-resolution PathoSAM AIS maps over 512 px windows and runs them on onnxruntime | Accepted | 2026-11-06 |
| [0249](0249-shared-sample-slide-files.md) | Sample slides share one stored original, named by a folder claim in the tile token | Accepted | 2026-11-06 |
| [0250](0250-sam-graph-per-execution-provider.md) | Each execution provider loads its own PathoSAM encoder, and both load the int8 weight-only AIS decoder | Accepted | 2026-11-06 |
| [0251](0251-browser-model-cache-in-cache-storage.md) | Browser models are cached in Cache Storage, checked by header, and revalidated by ETag in the background | Accepted | 2026-11-06 |
| [0252](0252-clinical-report-storage-per-case.md) | A clinical report is stored per case in columns, with deposits in rows, signed versions as snapshots and the node taken from the slide's block | Superseded by 0450 | 2026-11-06 |
| [0253](0253-sam-inference-worker.md) | One inference worker creates sessions one at a time and answers only the latest prompt | Accepted | 2026-11-06 |
| [0254](0254-project-defaults-as-columns.md) | Project defaults for new tasks and ID matching are typed columns on projects, changed through the project PATCH | Accepted | 2026-11-06 |
| [0255](0255-smart-select-gestures-and-proposals.md) | Smart select keeps each object as a pending proposal in one model run and takes the best of four candidate masks | Accepted | 2026-11-06 |
| [0256](0256-embedding-prewarm.md) | The smart session encodes the view centre after 350 ms of stillness and shares one encode per patch | Accepted | 2026-11-06 |
| [0257](0257-changes-after-sign-off-keep-the-signed-checksum.md) | Changes after sign-off keep the signed checksum and are flagged in the report | Accepted | 2026-11-06 |
| [0258](0258-confirmed-ai-objects-as-shared-layer-copies.md) | Confirmed AI objects as shared layer copies | Accepted | 2026-11-08 |
| [0259](0259-saved-arrows-text-and-rulers.md) | Saved arrows, text notes and rulers | Accepted | 2026-11-08 |
| [0260](0260-annotate-task-on-the-live-slide.md) | Annotate task on the live slide with a drafted AI object read | Accepted | 2026-11-08 |
| [0261](0261-auto-region-pass.md) | The auto region pass runs the AIS decoder per 512 px tile with a 64 px halo, keeps nuclei by centroid and is gated on TNBC through the TypeScript post-processing | Accepted | 2026-11-08 |
| [0262](0262-training-dataset-export-as-a-zip-of-qupath-geojson.md) | Training dataset export as a zip of QuPath GeoJSON | Accepted | 2026-11-08 |
| [0263](0263-lab-model-endpoints-with-sealed-credentials.md) | A lab model is a saved endpoint with a separate test call, link import address rules and a token sealed with the tenant data key | Accepted | 2026-11-08 |
| [0264](0264-minimap-weights-for-thread-panel-proposals-and-pins.md) | The minimap scores proposals at 5, pins at 20, and treats an open thread and the cells panel as blocked | Accepted | 2026-11-08 |
| [0265](0265-join-a-workspace-by-verified-email-domain.md) | A person joins a workspace whose verified email domain matches theirs, or asks its admins, and public mail domains never match | Accepted | 2026-11-09 |
| [0266](0266-admin-sections-and-their-permissions.md) | The admin page has ten sections, each behind one permission | Accepted | 2026-11-09 |
| [0267](0267-sign-up-and-setup-flow.md) | The sign-up and setup flow on top of the Zitadel login and invitations | Accepted | 2026-11-09 |
| [0268](0268-how-display-state-reaches-the-overlay-system.md) | The Display panel's state reaches the overlay system through one pure draw function per feature and a controller, and the live slide wiring is still to build | Accepted | 2026-11-09 |
| [0269](0269-realtime-event-model-by-room-and-kind.md) | Realtime events are ids and kinds posted to project, slide, task and user rooms, and every screen refetches | Accepted | 2026-11-09 |
| [0270](0270-settings-schema-scopes-and-defaults.md) | The settings schema: every setting has one scope, a default, and a place that stores it, and the mock rows with no key yet are planned | Accepted | 2026-11-09 |
| [0271](0271-linked-compare-panes-keep-a-per-pane-offset.md) | Linked compare panes keep a per-pane offset in slide pixels, log2 zoom and degrees | Accepted | 2026-11-09 |
| [0272](0272-input-device-support-and-fallbacks.md) | Input devices are read natively where the browser allows it and always have a mouse and keyboard fallback | Accepted | 2026-11-09 |
| [0273](0273-test-pyramid-and-ownership.md) | The test pyramid has six levels, each owned by one place and one CI job | Accepted | 2026-11-09 |
| [0274](0274-analytics-event-taxonomy-and-posthog-confirmation.md) | Analytics events are a closed, ids-only list, and PostHog Cloud stays the vendor | Accepted | 2026-11-09 |
| [0275](0275-decline-a-workspace-ask-and-set-the-join-domain.md) | Decline a workspace ask by removing it, and set the join domain in Admin | Accepted | 2026-11-09 |
| [0276](0276-model-artifacts-are-write-once-objects-with-a-manifest.md) | Model artifacts are write-once objects under a per-version manifest in object storage | Accepted | 2026-11-09 |
| [0277](0277-guided-tour-and-help.md) | The guided tour is ten steps from the mock's chapters and its progress is one personal setting | Superseded by 0453 | 2026-11-09 |
| [0278](0278-blind-first-on-annotate-tasks.md) | Blind first on annotate tasks | Accepted | 2026-11-09 |
| [0279](0279-pdf-preview-as-svg-pages-from-the-typst-worker.md) | The PDF preview shows the SVG pages the Typst worker makes, and the template preview fills a sample project's numbers on the server | Accepted | 2026-11-09 |
| [0280](0280-security-scans-in-ci-run-on-osv-scanner-and-zap.md) | Security scans in CI run on osv-scanner and a ZAP baseline | Accepted | 2026-11-09 |
| [0281](0281-vulnerability-slas-and-iac-scan.md) | Vulnerability SLAs by severity, a Trivy IaC scan and a weekly report | Accepted | 2026-11-09 |
| [0282](0282-guided-review-and-the-full-viewer-draw-the-slide-through-the-engine-behind-the-still.md) | Guided review and the full viewer draw the slide through the engine behind the still, and the still stays as the fallback | Accepted | 2026-11-09 |
| [0283](0283-mentions-in-decision-notes.md) | A mention in a decision note is a `mention` on a decision target, held until its author may be seen | Accepted | 2026-11-09 |
| [0284](0284-review-objects-carry-their-outline-in-slide-pixels.md) | Review objects carry their outline in slide pixels, and the engine's bounds limit the still's camera | Accepted | 2026-11-09 |
| [0285](0285-a-decision-note-stays-on-the-decision-and-shows-in-the-comments-tab.md) | A decision note stays on the decision and shows in the Comments tab as an entry above the thread | Accepted | 2026-11-09 |
| [0286](0286-load-tests-run-on-locust.md) | Load tests run on Locust from the uv workspace and refuse any target that is not local or staging | Accepted | 2026-11-09 |
| [0287](0287-one-opentofu-root-per-environment-over-a-shared-module.md) | Each environment is its own OpenTofu root over a shared module, with one encrypted state file per root | Accepted | 2026-11-13 |
| [0288](0288-conftest-checks-the-opentofu-code-and-every-plan.md) | Conftest checks the OpenTofu code in CI and every plan before an apply, and a resource type list guards the cost | Accepted | 2026-11-13 |
| [0289](0289-opentofu-owns-buckets-zone-settings-and-zitadel-only.md) | OpenTofu owns buckets, zone settings and Zitadel only, and Neon, Modal, Workers and the app hostnames stay with their own tools | Accepted | 2026-11-13 |
| [0290](0290-identity-provider-config-as-an-opentofu-module-rebuilt-in-ci.md) | Identity provider config as an OpenTofu module, rebuilt from nothing in CI on a throwaway Zitadel | Accepted | 2026-11-13 |
| [0291](0291-sign-in-factors-offered-by-the-idp-and-required-by-the-workspace.md) | Sign-in factors are offered by the IdP and required per workspace by the API | Accepted | 2026-11-13 |
| [0292](0292-staging-and-production-identity-in-separate-organisations.md) | Staging and production identity in separate Zitadel organisations, client secrets only in the encrypted state | Rejected by 0293 | 2026-11-13 |
| [0293](0293-production-only-until-the-first-real-user.md) | Production is the only cloud environment until the first real user, and the owner's test data there may be reset | Accepted | 2026-11-13 |
| [0294](0294-native-sign-up-and-sign-in-through-zitadel-session-api.md) | Native sign-up and password sign-in run on the API through Zitadel's session and OIDC v2 APIs, hosted login stays the fallback | Accepted | 2026-11-13 |
| [0295](0295-ui-first-on-fakes-then-switch-each-area-to-the-real-api.md) | The UI is built on the fake API first, and each area then switches to the real API as one step proven by shared `@real` specs | Accepted | 2026-11-13 |
| [0296](0296-local-flag-and-experiment-layer-behind-an-interface.md) | Feature flags and experiments run in a local layer behind an interface, with a hash split on the pseudonymous id and a vendor adapter later | Accepted | 2026-11-13 |
| [0297](0297-main-deploys-to-production-behind-a-switch-with-a-migration-check-and-rollback-by-redeploy.md) | Main deploys to production after green CI behind the `DEPLOY_ON_MAIN` switch, a migration check refuses destructive revisions, and rollback is a redeploy | Accepted | 2026-11-13 |
| [0298](0298-sentinel-node-deposit-categories-and-pn-wording-from-published-staging-guidance.md) | Sentinel node deposit categories and pN wording follow AJCC 8th edition breast and ICCR, checked from published texts | Accepted | 2026-11-13 |
| [0299](0299-patch-dataset-export-with-centre-inside-label-masks.md) | Patch export runs as a worker job writing tiles, centre-inside label masks and an index CSV in one zip | Accepted | 2026-11-13 |
| [0300](0300-review-decisions-table-and-old-audit-names.md) | Per-object decisions live in `review_decisions`, and old audit names are mapped on read | Accepted | 2026-11-13 |
| [0301](0301-a-shared-camera-is-a-capped-client-frame-relayed-by-the-slide-room.md) | A shared camera is a capped client frame that the slide room relays and never stores | Accepted | 2026-11-14 |
| [0302](0302-renderer-routes-switch-inside-the-engine-behind-lazy-loaders.md) | Renderer routes switch inside the engine, and a registry loads each route lazily | Accepted | 2026-11-14 |
| [0303](0303-a-new-workspace-saves-no-mail-domain.md) | A new workspace saves no mail domain, and only an admin turns joining by domain on in the join settings | Accepted | 2026-11-14 |
| [0304](0304-a-shared-cursor-is-a-second-capped-frame-in-shares-of-the-slide.md) | A shared cursor is a second capped client frame, sent as shares of the slide, with its own rate cap | Accepted | 2026-11-14 |
| [0305](0305-jpeg-chunks-in-ome-zarr-and-absent-inner-chunks.md) | OME-Zarr JPEG chunks are a zarrita codec named `imagecodecs_jpeg`, and absent inner chunks of a shard come from the slide index | Proposed | 2026-11-14 |
| [0305](0305-jpeg-chunks-in-ome-zarr-and-absent-inner-chunks.md) | OME-Zarr JPEG chunks are a zarrita codec named `imagecodecs_jpeg`, and absent inner chunks of a shard come from the slide index | Accepted | 2026-11-14 |
| [0306](0306-conversion-triggers-and-the-ome-zarr-target.md) | Conversion runs only on a fired trigger, and writes unsharded OME-Zarr 0.5 with JPEG or zstd chunks | Accepted | 2026-11-14 |
| [0307](0307-a-bif-is-refused-only-when-its-frame-overlap-is-unknown.md) | A BIF is refused only when its frame overlap is unknown, and a declared zero overlap opens as an exact grid | Accepted | 2026-11-14 |
| [0308](0308-imported-heatmaps-as-a-byte-grid-beside-the-result-set.md) | An imported heatmap is kept as a gzip byte grid with a facts file under its result set | Accepted | 2026-11-14 |
| [0309](0309-the-clinical-note-returns-sealed.md) | The clinical note returns, sealed | Superseded by 0450 | 2026-11-14 |
| [0310](0310-converted-jpeg-2000-slides-are-lossless-and-keep-the-source-levels.md) | Converted JPEG 2000 slides are lossless zstd, and each store level is the source's own level where it has one | Accepted | 2026-11-14 |
| [0311](0311-click-decoder-runs-on-a-window-of-the-embedding.md) | The click decoder runs on a 32 token window of the embedding around the prompt | Accepted | 2026-11-14 |
| [0312](0312-per-slide-type-learner-in-its-own-worker.md) | The per-slide type learner reads the typer's answer as features and runs in its own worker | Accepted | 2026-11-15 |
| [0313](0313-a-streamed-run-is-a-scene-of-sealed-blocks-per-lineage.md) | A streamed run is a scene of sealed blocks per lineage | Accepted | 2026-11-14 |
| [0314](0314-deck-webgpu-route-mirrors-the-viv-tile-pipeline.md) | The deck.gl WebGPU route mirrors the Viv tile pipeline and owns its tile textures | Accepted | 2026-11-15 |
| [0315](0315-a-round-is-recalibrated-on-held-out-slides-before-promotion.md) | A training round is recalibrated on held-out slides before it can be promoted | Accepted | 2026-11-15 |
| [0316](0316-jpeg-2000-slides-stay-native.md) | JPEG 2000 slides stay native, and the decode budget trigger has not fired | Accepted | 2026-11-15 |
| [0317](0317-viewer-performance-budgets.md) | Viewer performance budgets per format, CPU-side in CI and frame and GPU time by hand | Accepted | 2026-11-15 |
| [0318](0318-aperio-coarse-levels-match-the-stored-tiles.md) | Aperio coarse levels match the stored tiles, not OpenSlide's resampled read | Accepted | 2026-11-15 |
| [0319](0319-training-rounds-start-from-the-typer-and-roll-back-by-pointer.md) | Training rounds start from the typer and roll back by a pointer | Accepted | 2026-11-15 |
| [0320](0320-pooled-features-of-reviewed-nuclei-are-files-per-slide.md) | Pooled features of reviewed nuclei are files per slide | Accepted | 2026-11-15 |
| [0321](0321-the-model-registry-is-a-platform-table.md) | The model registry is a platform table that operators write and every workspace reads | Accepted | 2026-11-15 |
| [0322](0322-the-promotion-gate-compares-with-a-reference-within-a-tolerance.md) | The promotion gate compares a candidate with a reference within a tolerance per task | Accepted | 2026-11-15 |
| [0323](0323-the-server-pools-reviewed-nuclei-like-the-browser.md) | The server pools reviewed nuclei like the browser and pools a reshaped outline again | Accepted | 2026-11-15 |
| [0324](0324-web-browser-tests-run-against-a-built-app.md) | Web browser tests run against a built app | Accepted | 2026-11-15 |
| [0325](0325-isolated-parsing-of-uploaded-files.md) | Uploaded files are parsed in a separate process with a scoped job token, limits and a network block | Accepted | 2026-11-15 |
| [0326](0326-custom-webgpu-route-draws-from-a-render-worker.md) | The custom WebGPU route draws from a render worker and keeps the Viv tile data path | Accepted | 2026-11-15 |
| [0327](0327-custom-webgpu-labels-once-per-ring-outlines-and-device-recovery.md) | The custom WebGPU route ports deck.gl's glyph atlas, blends a ring once with a depth id and rebuilds itself after a lost device | Accepted | 2026-11-15 |
| [0328](0328-one-migration-baseline-at-0115.md) | The 96 migrations are squashed into one baseline that keeps revision 0115, proven equal to the old chain by a schema fingerprint | Accepted | 2026-11-15 |
| [0329](0329-view-scoped-tumor-map-in-slide-anchored-tiles.md) | A view-scoped tumor map is a sparse map of slide-anchored tiles scored on demand | Accepted | 2026-11-15 |
| [0330](0330-maintenance-mode-is-a-database-switch.md) | Maintenance mode is a database switch that pauses API writes, with a public status endpoint and a shell banner | Accepted | 2026-11-15 |
| [0331](0331-no-staging-environment.md) | There is no staging environment, now or later | Accepted | 2026-11-15 |
| [0332](0332-painted-maps-as-whole-versions-of-one-tile-file.md) | A painted map is saved as whole versions of one binary tile file | Accepted | 2026-11-15 |
| [0333](0333-de-identified-projects-keep-no-labels-and-copies-get-pseudonyms.md) | A de-identified project stores no label or macro, and a slide copied into one gets a pseudonymous case | Accepted | 2026-11-15 |
| [0334](0334-evaluation-dashboard-built-from-result-files.md) | The evaluation dashboard is a static page built in Python from the committed result files through a series file | Accepted | 2026-11-15 |
| [0335](0335-identifying-text-is-blanked-by-the-edge-from-the-token.md) | Identifying text and barcodes in an original are blanked by the edge from ranges in the token | Accepted | 2026-11-15 |
| [0336](0336-flag-targeting-rules-and-posthog-over-http.md) | Flags target by workspace, role and user in one shared file, and PostHog answers over plain HTTP | Accepted | 2026-11-15 |
| [0337](0337-ui-visual-baselines-per-story-theme-and-density.md) | UI visual regression compares every story in both themes and densities with committed baselines from the Linux runner | Accepted | 2026-11-15 |
| [0338](0338-layout-experiments-split-only-unchosen-production-users.md) | Layout experiments split only production users who have not chosen, and pinned means bottom right | Accepted | 2026-11-15 |
| [0339](0339-container-images-install-from-uv-lock.md) | Container images install from uv.lock, through exported lock files for Modal | Accepted | 2026-11-15 |
| [0340](0340-slos-and-alerts-as-code-routed-by-email.md) | SLOs and alert rules live in code, burn by two windows and reach on-call by email | Accepted | 2026-11-15 |
| [0341](0341-old-tenant-objects-tier-to-infrequent-access-and-budgets-live-in-a-cost-report.md) | Old tenant objects move to Infrequent Access after 90 days, and budgets per environment live in a cost report | Accepted, tiering withdrawn by 0446 | 2026-11-15 |
| [0342](0342-make-dev-signs-in-through-the-local-zitadel.md) | make dev signs in through the local Zitadel by default | Accepted | 2026-11-15 |
| [0343](0343-sli-counts-in-the-slide-bucket-and-otlp-logs-over-http.md) | SLI counts and alert state live in the slide bucket, and telemetry leaves as OTLP logs over plain HTTP | Accepted | 2026-11-15 |
| [0344](0344-workers-and-realtime-write-their-own-sli-counts.md) | Workers and realtime write their own SLI counts, and only automatic whole-slide runs are pre-reads | Accepted | 2026-11-15 |
| [0345](0345-job-claims-respect-the-tenant-region.md) | Job claims respect the tenant region behind one switch | Accepted | 2026-11-16 |
| [0346](0346-server-embeddings-are-float16-tiles-in-the-slide-bucket.md) | Server embeddings are float16 tiles on a fixed grid in the slide bucket, and smart select snaps to a cached tile | Accepted | 2026-11-16 |
| [0347](0347-per-workspace-saml-sso-through-zitadel.md) | Per-workspace SAML sign-in through the workspace's Zitadel organisation | Accepted | 2026-11-16 |
| [0348](0348-a-modal-environment-and-a-tenant-key-prefix-per-preview.md) | A Modal environment and a tenant key prefix per preview | Accepted | 2026-11-16 |
| [0349](0349-nucleus-detector-and-typer-per-tier.md) | PathoSAM AIS stays the nucleus detector and HoVer-NeXt the typer in every server tier, because no newer model has a held-out number here | Proposed | 2026-11-16 |
| [0350](0350-load-tests-run-against-production-under-a-tiny-cap.md) | Load tests run against production under a tiny cap, on demand from a workflow or one command | Accepted | 2026-11-16 |
| [0351](0351-the-v1-tumor-model-stays-the-monai-camelyon-resnet18.md) | The MONAI CAMELYON ResNet18 stays the v1 tumor model, and a foundation-model probe replaces it only after it passes the same test-slide evaluation | Accepted | 2026-11-16 |
| [0352](0352-sso-links-an-existing-account-by-verified-email.md) | SSO links an existing account by verified email | Accepted | 2026-11-16 |
| [0353](0353-main-path-budgets-are-a-p95-after-a-warm-up.md) | Main path budgets for the thesis are a 95th percentile after a warm-up, CI keeps the fastest of several | Accepted | 2026-11-16 |
| [0354](0354-the-api-warms-the-embedder-with-the-modal-sdk.md) | The API warms the embedder with the Modal SDK | Accepted | 2026-11-16 |
| [0355](0355-the-tumor-map-job-shares-the-detector-good-pool.md) | The tumor map job shares the detector-good T4 pool and stops at 4,000 tiles | Accepted | 2026-11-16 |
| [0356](0356-the-tumor-map-worker-runs-the-resnet18-as-onnx-on-a-downloaded-original.md) | The tumor map worker runs the ResNet18 as ONNX and reads a downloaded original through OpenSlide | Accepted | 2026-11-16 |
| [0357](0357-the-view-map-calls-the-interactive-lane.md) | The view map asks the interactive lane for one view tile at a time | Accepted | 2026-11-16 |
| [0358](0358-the-tumor-map-pool-runs-cuda-13-and-reuses-the-api-secrets.md) | The tumor map pool runs onnxruntime-gpu on a CUDA 13 cuDNN base and reuses the API's database and storage secrets | Accepted | 2026-11-16 |
| [0359](0359-find-more-like-these.md) | Find more like these is a no-go on PathoSAM tokens, and waits for a typed fixture or a concept model | Accepted | 2026-11-16 |
| [0360](0360-a-durable-object-counts-logins-per-address-strictly.md) | A Durable Object counts logins per client address strictly, behind the approximate binding | Accepted | 2026-11-16 |
| [0361](0361-interactive-encoder-and-decoder-per-tier.md) | PathoSAM ViT-B stays the interactive encoder in every tier, with the window decoder for clicks and the int8 AIS decoder for regions, because no smaller or newer SAM has a better held-out number here | Accepted | 2026-11-16 |
| [0362](0362-fast-tier-auto-tool-without-webgpu-is-deferred.md) | The Fast tier auto tool without WebGPU is deferred, with InstanSeg brightfield nuclei as the named candidate, because it misses its quality bar on the one set it did not train on and its post-processing is not yet in the browser | Accepted | 2026-11-16 |
| [0363](0363-the-model-run-contract-with-parfocal-and-lab-endpoints.md) | A model run names its model by name and version, and a lab endpoint is called per tile through the same function as its test | Accepted | 2026-11-17 |
| [0364](0364-ci-builds-the-modal-and-web-images-without-credentials.md) | CI builds the Modal and web images without credentials | Accepted | 2026-11-17 |
| [0365](0365-anyone-who-reads-a-slide-maps-a-view.md) | Anyone who can read a slide maps a view, and the audit event carries the GPU seconds | Accepted | 2026-11-17 |
| [0366](0366-second-factor-enforced-by-the-api-from-the-amr-claim.md) | The API enforces a workspace's second factor from the ID token's amr claim | Accepted | 2026-11-17 |
| [0367](0367-seeded-fixture-slides-get-their-own-folders.md) | Seeded fixture slides get their own folders under fixture-slides/, with a server-side copy of the original beside their derived files | Accepted | 2026-11-17 |
| [0368](0368-the-end-to-end-suite-runs-the-api-and-ingest-containers.md) | The end-to-end suite runs the API and ingest containers | Accepted | 2026-11-17 |
| [0369](0369-the-local-stack-is-the-drill-environment-for-tenant-provisioning.md) | The local stack is the drill environment for tenant provisioning | Accepted | 2026-11-17 |
| [0370](0370-the-project-owner-confirms-tile-sharing-with-a-lab-model.md) | The project owner confirms tile sharing before a lab model runs on a clinical project | Accepted | 2026-11-17 |
| [0371](0371-a-lab-model-run-pins-the-model-from-its-first-answer.md) | A lab model run pins the model and version from its first answer | Accepted | 2026-11-17 |
| [0376](0376-study-replay-is-a-first-party-recorder-without-a-library.md) | Study session replay is a first-party recorder with no recording library | Superseded by 0454 | 2026-11-17 |
| [0377](0377-the-viewer-typer-runs-in-the-interactive-pool.md) | The viewer typer runs in the interactive pool behind the warm gate | Accepted | 2026-11-17 |
| [0378](0378-saved-import-sources-keep-credentials-on-the-server.md) | Saved import sources keep their credentials on the server | Accepted | 2026-11-17 |
| [0379](0379-remote-sources-read-in-place-signed-webhooks-and-at-least-once-events.md) | Remote sources are read in place through a tile cache, webhooks are signed with HMAC and events are delivered at least once | Accepted | 2026-11-17 |
| [0380](0380-the-lab-model-stage-opens-its-token-with-plain-sql.md) | The lab model stage opens its token with plain SQL and stores regions per tile | Accepted | 2026-11-17 |
| [0381](0381-passkeys-run-on-the-hosted-login.md) | Passkeys run on Zitadel's hosted login, named by a login hint | Accepted | 2026-11-17 |
| [0382](0382-events-out-lease-their-own-outbox-rows-and-name-four-events.md) | Events out lease their own outbox rows, and there are four events | Accepted | 2026-11-17 |
| [0383](0383-remote-slides-are-served-by-the-api-from-cached-byte-ranges.md) | Remote slides are served by the API from cached byte ranges | Accepted | 2026-11-17 |
| [0384](0384-scim-provisioning-through-zitadel.md) | SCIM provisioning through the workspace's Zitadel organisation | Accepted | 2026-11-17 |
| [0385](0385-webhook-imports-are-credited-to-the-secret-maker.md) | Webhook imports are credited to the person who made the secret, and the call names a Parfocal case | Accepted | 2026-11-17 |
| [0386](0386-saml-sign-in-links-a-scim-user-by-email-in-its-organisation.md) | SAML sign-in links a SCIM user by email inside the workspace organisation | Accepted | 2026-11-17 |
| [0387](0387-custom-webgpu-route-culls-by-cell-rows-on-the-main-thread.md) | The custom WebGPU route culls by cell rows on the main thread and reuses the Viv level of detail tiers | Accepted | 2026-11-17 |
| [0388](0388-watched-sources-are-scanned-hourly-and-imported-as-their-creator.md) | Watched sources are scanned hourly and imported as the person who set them up | Accepted | 2026-11-17 |
| [0389](0389-session-checks-read-without-a-row-lock.md) | Session checks read without a row lock and lock only to refresh | Accepted | 2026-11-17 |
| [0390](0390-app-parfocal-eu-is-a-development-environment.md) | app.parfocal.eu is a development environment until the owner says it is production | Accepted | 2026-11-17 |
| [0391](0391-the-session-check-reads-in-one-statement-and-counts-in-the-same-transaction.md) | The session check reads in one statement and counts in the same transaction | Accepted | 2026-11-17 |
| [0392](0392-a-deployed-seed-refuses-to-fall-back-to-the-flat-fixtures-folder.md) | A deployed seed refuses to fall back to the flat fixtures folder, and Reset production publishes the fixture folders first | Accepted | 2026-11-17 |
| [0393](0393-the-session-check-reads-the-two-factor-setting-and-counts-in-batches.md) | The session check reads the two factor setting in its one statement and counts calls in batches | Accepted | 2026-11-17 |
| [0394](0394-passkeys-on-the-app-origin-through-zitadel-session-api.md) | Passkeys belong to the app origin and go through Zitadel's session API | Accepted | 2026-11-17 |
| [0395](0395-home-reads-in-batches-and-the-session-check-carries-the-workspace-status.md) | Home reads in batches and the session check carries the workspace status | Accepted | 2026-11-17 |
| [0396](0396-deactivation-keeps-the-membership-and-hands-work-over-first.md) | Deactivation keeps the membership row, hands open work over first and ends sessions at the end date | Accepted | 2026-11-18 |
| [0398](0398-every-viewer-screen-draws-the-slide-through-one-engine-stage.md) | Every viewer screen draws the slide through one engine stage | Accepted | 2026-11-17 |
| [0399](0399-cells-draw-as-dots-while-a-software-renderer-moves.md) | Cells draw as dots while a software renderer moves | Accepted | 2026-11-18 |
| [0397](0397-agents-sign-in-to-the-dev-app-as-a-seeded-test-account-by-script.md) | Agents sign in to the dev app as a seeded test account by script | Accepted | 2026-11-18 |
| [0400](0400-a-transaction-begins-and-sets-its-scope-in-one-round-trip.md) | A transaction begins and sets its scope in one round trip | Accepted | 2026-11-18 |
| [0401](0401-ai-cell-edits-as-one-atomic-batch.md) | Edits of AI cells go to the shared layer as one atomic batch | Accepted | 2026-11-18 |
| [0402](0402-the-viv-route-draws-the-slide-once-per-change.md) | The Viv route draws the slide once per change, after updating its layers | Accepted | 2026-11-19 |
| [0403](0403-withdrawn-tasks-and-slides-unreadable-at-high-power.md) | A withdrawn task keeps its rows and a slide unreadable at high power is a notice | Accepted | 2026-11-19 |
| [0404](0404-a-gpu-call-answers-waiting-and-is-polled.md) | An interactive GPU call answers "waiting" and the viewer polls it | Accepted | 2026-11-19 |
| [0405](0405-best-one-click-outlines-use-a-live-vit-l-embedding-and-the-vit-l-decoder.md) | Best one-click outlines use a live ViT-L embedding from the server and the ViT-L decoder in the browser | Accepted | 2026-11-19 |
| [0406](0406-task-timing-events-are-stored-by-the-api.md) | Task timing events are stored by the API without person, case or slide ids | Accepted | 2026-11-20 |
| [0407](0407-gpu-pools-run-in-any-region-until-real-data-arrives.md) | GPU pools run in any region until real patient data arrives | Accepted | 2026-11-20 |
| [0408](0408-mirax-and-dicom-slides-are-served-as-a-lossless-pyramid-tiff-made-at-ingest.md) | MIRAX and DICOM slides are served as a lossless pyramid TIFF made at ingest | Accepted | 2026-11-20 |
| [0409](0409-review-edits-keep-an-append-only-version-table.md) | Review edits keep an append only version table beside the current layer | Accepted | 2026-11-20 |
| [0410](0410-a-signature-needs-a-sign-in-from-the-last-5-minutes.md) | A signature needs a sign-in from the last 5 minutes, proved by the identity provider's auth_time | Accepted | 2026-11-20 |
| [0411](0411-a-dataset-version-is-one-write-once-zip-in-the-tenant-prefix.md) | A dataset version is one write once zip in the tenant prefix with a number, note, filters, who, when and a SHA-256 | Accepted | 2026-11-21 |
| [0412](0412-outlines-differ-below-a-per-task-overlap-of-reviewers-redraws.md) | Outlines differ below a per task overlap of reviewers' redraws | Accepted | 2026-11-21 |
| [0413](0413-the-settled-outline-is-a-copy-on-the-queue-decision.md) | The settled outline is a copy on the queue decision | Accepted | 2026-11-21 |
| [0415](0415-a-review-tasks-final-layer-is-an-append-only-snapshot-per-slide.md) | A review task's final layer is an append only snapshot per slide | Accepted | 2026-11-21 |
| [0416](0416-agree-with-the-rest-is-one-batched-call-that-fills-open-objects.md) | Agree with the rest is one batched call that fills open objects | Accepted | 2026-11-21 |
| [0417](0417-a-review-tasks-class-snapshot-lives-on-its-final-layer.md) | A review task's class snapshot lives on its final layer | Accepted | 2026-11-21 |
| [0418](0418-find-nuclei-runs-pathosam-ais-on-the-best-detector-pool.md) | Find nuclei runs PathoSAM AIS on the best detector pool | Accepted | 2026-11-21 |
| [0419](0419-the-queue-decision-rules-the-final-layer-over-reviewer-edits.md) | The queue decision rules the final layer over reviewer edits | Accepted | 2026-11-21 |
| [0420](0420-a-worker-leaves-a-staged-upload-the-bucket-lock-keeps.md) | A worker leaves a staged upload the bucket lock keeps, and background jobs wait behind uploads | Accepted | 2026-11-21 |
| [0428](0428-a-best-embedding-call-is-a-finished-job-with-gpu-seconds.md) | A Best embedding call is a finished job with its GPU seconds | Accepted | 2026-11-21 |
| [0429](0429-the-tenant-object-lock-is-off-until-a-real-user.md) | The tenant object lock is off until a real user | Accepted | 2026-11-22 |
| [0430](0430-a-review-task-takes-drawn-and-one-click-objects.md) | A review task takes objects drawn by hand or with one click tools | Accepted | 2026-11-22 |
| [0431](0431-the-queue-can-keep-a-reviewers-new-type.md) | The disagreement queue can keep a reviewer's new type | Accepted | 2026-11-22 |
| [0432](0432-drawn-objects-are-reviewed-from-a-hidden-snapshot.md) | Drawn objects are reviewed from a hidden snapshot | Accepted | 2026-11-22 |
| [0433](0433-drawn-objects-get-their-own-export-origins.md) | Drawn objects get their own export origins | Accepted | 2026-11-22 |
| [0434](0434-role-test-accounts-are-created-by-script.md) | Role test accounts are created by script | Proposed | 2026-11-23 |
| [0435](0435-per-participant-study-projects.md) | Each study participant gets a project of their own, seeded fresh | Accepted | 2026-11-23 |
| [0436](0436-who-reads-workspace-settings.md) | Admin rights gate every read that only the admin page makes | Accepted | 2026-11-23 |
| [0437](0437-the-guided-tour-switches-to-role-accounts-on-the-dev-app.md) | The guided tour switches to role accounts on the dev app through a flagged server switch | Proposed | 2026-11-23 |
| [0438](0438-study-sessions-and-traces-upload-to-the-api.md) | Study sessions and traces upload to the API, and the results page reads them there | Accepted | 2026-11-23 |
| [0439](0439-the-console-prepares-a-participant-through-the-seed-function.md) | The study console prepares a participant through the seed function, with the owner database URL held only by that function | Accepted | 2026-11-24 |
| [0440](0440-gpu-pools-take-any-card-big-enough.md) | GPU pools take any card big enough for their model, cheapest first, in any region | Accepted | 2026-11-25 |
| [0441](0441-the-layers-tree-is-view-organisation.md) | The layers tree is view organisation of the one shared layer | Accepted | 2026-11-25 |
| [0442](0442-a-one-use-link-signs-a-study-participant-into-their-own-seat.md) | A one-use link signs a remote study participant into a seat of their own, with no identity provider account | Accepted | 2026-11-25 |
| [0443](0443-one-typst-report-layout-for-every-pdf.md) | Every report PDF uses one Typst layout with the app's font, and a signed clinical report is drawn from a server model pinned to the screen model | Accepted | 2026-11-26 |
| [0444](0444-a-result-file-is-previewed-in-the-browser-and-checked-only-by-the-import.md) | A result file is checked only by the import job, and a screen may draw a capped preview of it first | Accepted | 2026-11-26 |
| [0445](0445-a-remote-study-participant-holds-a-study-only-role.md) | A remote study participant holds a study only role that reaches only their own prepared project | Accepted | 2026-11-26 |
| [0446](0446-r2-never-uses-infrequent-access.md) | R2 never uses Infrequent Access, every bucket stays Standard and no lifecycle rule changes a storage class | Accepted | 2026-11-26 |
| [0447](0447-report-pdfs-print-the-readers-zone-and-the-screens-line-box.md) | Report PDFs print the reader's time zone and lay out text in the screen's line box | Accepted | 2026-11-28 |
| [0448](0448-report-pdfs-draw-the-screens-sheet-at-its-own-scale.md) | A report PDF draws its screen's sheet from the screen's own payloads, at the sheet's scale | Accepted | 2026-11-28 |
| [0449](0449-a-slide-outside-a-task-opens-in-look-and-governed-work-stays-in-tasks.md) | A slide outside a task opens in Look, and governed work stays in tasks | Accepted | 2026-11-29 |
| [0450](0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) | Cases become plain folders, and everything clinical is removed, the Clinical privacy mode included | Accepted | 2026-12-03 |
| [0451](0451-tissue-type-and-scan-quality-models-in-run-a-model.md) | Run a model adds GrandQC for scan quality and the Kather ResNet18 head for colorectal tissue type, and leaves the BCSS breast head out | Accepted | 2026-12-13 |
| [0452](0452-sign-out-and-the-sign-in-step-before-a-signature-stay-in-the-app.md) | Sign-out and the sign-in step before a signature stay in the app | Accepted | 2026-12-18 |
| [0453](0453-one-tour-with-a-short-version-per-role.md) | One tour, with a short version that follows the person's role | Accepted | 2026-12-23 |
| [0454](0454-rrweb-records-and-replays-study-sessions.md) | rrweb records and replays study sessions | Accepted | 2026-12-24 |
| [0455](0455-study-recordings-live-in-the-object-store.md) | Study recordings live in the object store, with their rows as an index | Accepted | 2026-12-24 |
| [0456](0456-hue-means-type-and-amber-means-low-certainty.md) | Hue means the type, and amber means low certainty | Accepted | 2026-12-24 |
| [0457](0457-cloudflare-serves-the-built-files-without-the-worker.md) | Cloudflare serves the built files without the Worker | Accepted | 2026-12-25 |
| [0458](0458-counting-rules-have-a-number.md) | Counting rules have a number and a signed evaluation never moves | Accepted | 2026-12-25 |
| [0459](0459-dataset-sides-go-by-folder.md) | The sides of a dataset go by folder | Accepted | 2026-12-25 |
| [0460](0460-a-merge-or-split-not-everyone-made-is-a-disagreement.md) | A merge or a split that not every reviewer made is a disagreement | Accepted | 2026-12-25 |
| [0461](0461-a-split-region-is-its-parts.md) | A split region is its parts | Accepted | 2026-12-25 |
| [0462](0462-stain-darkness-is-a-side-file-of-mean-optical-density.md) | Stain darkness is a side file of mean optical density per cell | Accepted | 2026-12-27 |
| [0463](0463-counting-is-its-own-kind-of-task.md) | Counting stained cells is its own kind of task | Accepted | 2026-12-27 |
| [0464](0464-a-submitted-count-feeds-datasets-and-shared-reports.md) | A submitted count feeds datasets and shared reports | Accepted | 2026-12-31 |
