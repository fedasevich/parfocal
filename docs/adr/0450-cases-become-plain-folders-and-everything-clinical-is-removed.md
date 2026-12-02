# 0450. Cases become plain folders, and everything clinical is removed, the Clinical privacy mode included

- Date: 2026-12-03
- Status: Accepted
- Deciders: Yurii Fedas, by decisions 193 (the shape of the folders) and 194 (how far the clinical removal goes), on advice from Fable
- Backlog: ADAPT-012 (inventory and plan for folders instead of cases) to ADAPT-035 (docs after the folders change). Supersedes [ADR 0063](0063-cases-and-slides-in-projects.md) (cases and slides in projects), [ADR 0066](0066-emergency-access-per-clinical-project.md) (emergency access per clinical project), [ADR 0124](0124-labels-and-macros-only-for-whole-project-readers-in-clinical-projects.md) (labels and macros in clinical projects), [ADR 0134](0134-clinical-report-per-case-with-sign-out-and-co-sign.md) and [ADR 0252](0252-clinical-report-storage-per-case.md) (the clinical report per case) and [ADR 0309](0309-the-clinical-note-returns-sealed.md) (the sealed clinical note). Supersedes in part [ADR 0053](0053-ai-results-review-direction.md) (its Data and Privacy rows), [ADR 0062](0062-project-model.md) (optional cases, patients and the privacy mode), [ADR 0071](0071-object-id-grammar.md) (only the word case in the path), [ADR 0119](0119-inbox-mutes-for-projects-tasks-and-cases.md) (the mute of a case) and [ADR 0333](0333-de-identified-projects-keep-no-labels-and-copies-get-pseudonyms.md) (the pseudonymous case of a copy)

## Context

The thesis assignment is a research tool for preparing training data. Its scope line rules out clinical certification and hospital systems. The app still carries a hospital shape from before [ADR 0053](0053-ai-results-review-direction.md) (the AI results review direction): a case with an optional patient, specimens, blocks, a sealed clinical note and a requester, a clinical report per case with sign-out and co-sign, and a Clinical privacy mode with emergency access and label and macro images. On 2026-12-02 the owner asked to remove cases and keep only a way to group slides inside a project.

Two read-only inventories of 2026-12-03 found what the change touches. Review work stores nothing per case. Decisions, assignments, sign-off, disagreements, evaluation versions and dataset versions key on the task and the slide. The only data stored per case is clinical (the report, the patient, the note, specimens and blocks), plus the slide order, notification mutes and the place of an upload. The viewer URL never names the case. The case label is the second segment of every object path in exports and in search. The privacy mode, emergency access and the label and macro rule hang on the project and are wired into about 100 read routes.

`app.parfocal.eu` is a development environment that agents may reseed ([ADR 0390](0390-app-parfocal-eu-is-a-development-environment.md), the deployed app is dev), so no stored row, link or token has to survive the change.

## Options considered

| Choice | Option | For and against |
|---|---|---|
| Folder shape | 1. One level: a project holds folders, a folder holds slides, and a slide may sit directly in the project | The shape of today's optional case, so paths, uploads, exports and pickers keep working |
| | 2. Folders inside folders | Needs a tree in every picker, a parent column, deeper export paths and new upload sorting, and changes the export format |
| Clinical scope | 1. Everything clinical goes, the privacy mode included | The biggest removal and the simplest product, and it matches the assignment |
| | 2. Only what needs a case goes | Leaves a privacy mode that only shows label images and logs access |
| | 3. Folders now and the clinical removal later | The report, patients and note hang on the case, so they would go first anyway |
| Database | 1. A second table with double writes, then a drop | Follows expand then contract, but doubles the work for data that a reseed brings back |
| | 2. Rename in place and drop what is unused, with each destructive revision deployed by hand | One revision per task, needs the owner's yes at deploy |
| Old names | 1. Keep old routes, fields and scopes working beside the new ones | Nothing uses them |
| | 2. No compatibility layer | A link to a removed route answers not found |

## Decision

Option 1 for the shape and the scope, option 2 for the database and the old names.

| Topic | Rule |
|---|---|
| Folder | A `folders` row has a project, a `name` of up to 100 characters that is unique among the project's live folders and is never `~`, its creator and timestamps. Nothing else |
| Slide | A slide has an optional `folder_id` and its `position` inside the folder. Its label is unique within its folder, or among the slides that sit directly in the project, as today. Stain and barcode stay |
| New behaviour | A project owner renames and deletes a folder. Deleting moves its slides into the project and gives a clashing label the next free one. Both are refused while a signed-off task holds one of the folder's slides, as a slide move is today. A slide outside a folder gets the same label and stain editing as one inside |
| Removed with nothing in its place | Patients, specimens, blocks, the slide's block and level, the clinical note, the requester, the case source, `case_requests`, the clinical report with its deposits, versions, PDF, sign-out and co-sign, the Can sign out right, the report template of a project, emergency access, the privacy mode and its permission, label and macro images with `see-labels`, patient export and erasure, the patient settings, the mute of a case, the CSV case import and the manifest mode of the bulk import |
| The only privacy behaviour | What a de-identified project does today: neutral slide names, no stored label or macro image, identifying text scrubbed from files, and a person outside a project gets not found |
| Kept | Analysis templates and node staging in the review panel, task sign-off and the signature confirmation, a member's own personal data export, and the workspace keys that seal other secrets |
| Object path | Still four segments, `project/folder/slide/object`, with `~` for a slide outside a folder. Export and dataset format versions do not change |
| Upload sorting | The nearest folder below the dropped root names the folder. The rules that read a case number from a folder or file name go, and a file outside any folder lands directly in the project |
| Copies | A copied slide lands in a folder named like its source folder, made when missing |
| Names | `folder_id` and `folder_name` in the API, `/projects/$projectId/folders/...` in the app, `folder.*` audit actions, and the permission and service scope `create-cases` becomes `edit-projects`. Old audit rows keep their action names and are read through `legacy_names.py` |
| Migrations | Each task drops or renames what it owns in its own revision. The first such task gives `test_the_real_migrations_form_one_chain_and_the_latest_only_adds` a list of approved destructive revisions that names this ADR, and every later task adds its revision to it. A deploy that carries them is run by hand with `allow_destructive`, after the owner's yes in chat for the exact command |
| Order | Every removal lands in the web app first and in the API second, so the generated client never loses an operation that a screen still calls. The clinical removal comes first. The change from cases to folders starts after decision 195 (round 5 of the study and the removal of cases) is answered, because three study tasks use a case |

## Consequences

- The tasks are ADAPT-012 to ADAPT-035 in the backlog. Each one marks the ADRs it undoes as superseded by this one, regenerates the permission doc, the data map and the OpenAPI client, and keeps the isolation suite green.
- The `Idea:` tasks that need a case, a patient or a clinical report (the REPORT, BOARD and TB epics and the ideas in CASES, WL and INGEST) cannot be picked without a new ADR that undoes this one.
- The on-hold tasks SEC-020 (HIPAA readiness pack) and SEC-030 (legal review of the GDPR documents) assumed patient data. ADAPT-035 rewrites their text and the compliance documents for a product that holds none.
- The thesis text and two of its figures describe cases. THESIS-047 (the text follows folders and no clinical mode) in the private thesis repository lists the places.
- Round 4 and round 5 study records keep the task IDs `open-case` and `patient-details` as history.
