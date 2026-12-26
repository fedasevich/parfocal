# Result: the code that decides who may see and change what, reread

- Date: 2026-12-26
- Backlog: PILOT-131 (who may see and change what is reread)
- Kind: check
- Commit: 5aca5e66 was read, 41344405 holds the fixes
- Environment: the owner's Mac, local Postgres and object storage, no cloud service touched
- Data: rows seeded by the test suites, no real person or slide

## Question

Can a person read or change something their role does not allow, does a link or a session live longer than it should, and would a test notice a new route that nobody thought about.

## Method

1. A script reads every route from the running FastAPI app with who may call it, the project and blinding checks its code can reach and the tables it can reach ([route table](../reference/route-access.md), `pnpm routes:doc`).
2. Three people of the same workspace were sent at every route with a project, task, slide or similar ID in its path: an admin outside the project, a project viewer and a project reviewer without a task.
3. A blinded reviewer asked every GET route the study's IDs can fill, before and after another reviewer changed a decision, a note, an opinion, a region and two threads. Any answer that changed is a leak. The same was done with the AI's outlines and scores before the first read, and with scores in a task that hides the confidence.
4. The code was read by function, worst places first.

Another workspace's ID in the path, the query and the body was already covered for every route by the two isolation suites (`test_tenant_isolation.py` and `test_tenant_isolation_writes.py`), so it was not built again.

## Results

No serious finding. Five medium and seven small ones were fixed, each with a test that was seen to fail without the fix (the mention half got its own test in PILOT-133). No migration was needed in this first part. The API schema gained one pattern, for the user ID of a password reset.

### Fixed, medium

| Finding | How to repeat it before the fix | Fix | Test |
|---|---|---|---|
| The per address login limit did not know the password routes, which are newer. One address could try passwords on many accounts or have sign-up and reset mails sent without a limit, because the API counts only per email | Send 11 `POST /api/auth/sign-in` in a minute, each with another email | Seven password, sign-up, reset and passkey routes count as login in the edge Worker, 10 a minute per address | `rate-limits.test.ts`, which requests are limited |
| Guesses of a password reset code were counted under the email in the body while the account came from the user ID, so a new email per guess was never slowed. A user ID with `?a` or `./` around it was the same account under another count | `POST /api/auth/password-reset/confirm` with one `user_id` and a new `email` each time | The count follows the user ID, which may hold only letters, digits, `-` and `_` | `test_guesses_of_a_reset_code_are_counted_per_account_whatever_email_comes_with_them`, `test_a_user_id_has_one_spelling` |
| A password reset left older sessions open, so whoever held a stolen session kept it for up to the session lifetime | Sign in, reset the password in another browser, use the first cookie | The reset ends every earlier session of the person, revokes its tokens and writes it to the audit log | `test_a_reset_ends_every_session_the_person_had` |
| A public report link of a deleted task still showed its numbers, and its owner could no longer list the link | Create a link, delete the task, open the link | The link answers 410 `report-link-gone`, as for a deleted project | `test_a_link_to_a_deleted_task_is_gone` |
| A project webhook secret kept working after the person who made it was deactivated, against ADR 0385 (webhook imports are credited to the secret maker). It was refused only once the account was erased | Deactivate the maker, send a signed call | The maker must be an active member, otherwise 409 `webhook-owner-gone` | `test_a_secret_stops_working_when_its_maker_is_deactivated` |

### Fixed, small

| Finding | Fix | Test |
|---|---|---|
| A project viewer or reviewer who is a researcher in the workspace could rebuild the final layer of a signed-off task (`buildFinalLayer`), although a viewer only reads | Owners only | `test_a_colleague_reaches_only_the_project_routes_named_here` |
| The guard against requests to internal addresses let through IPv6 forms that carry an IPv4 address (`::7f00:1`, `64:ff9b::a9fe:a9fe`) and the old site-local range. They lead inside only on a network that translates them | The carried IPv4 address is checked too | `test_link_fetch.py` |
| An admin could move a saved import source to another server and keep the stored secret, which was then sent there. The secret is shown to nobody otherwise | A new server needs the secret again | `test_a_kept_secret_never_follows_the_address_to_another_server` |
| Live sockets of a deactivated person stayed open until their room token ended, at most 5 minutes | Closed at once, as after removal from a project | `test_deactivating_a_person_closes_their_sockets` |
| A deactivated person still got notification mails (workspace name and a link, no content) and could be mentioned | Mail is skipped, and `principal_of` knows only active members | `test_a_deactivated_person_gets_no_more_email` |
| Two owners could step down at the same moment and leave a project without an owner | The count holds a lock on the project | `test_two_owners_cannot_leave_a_project_at_the_same_moment` |
| `getModelRunDefaults` gave a reviewer the IDs, and only the IDs, of slides outside their tasks | Only slides the caller may read | `test_run_defaults_name_no_slide_to_a_reviewer_without_a_task` |

### New guards

- `test_every_operation_declares_a_permission_or_why_it_is_open` now also covers the six sign-in routes that are not in the API schema.
- `test_route_access.py` fails when the route table is out of date, when a route on project data reaches no project check and says no reason, and when one of the three colleagues reaches a route not named for them.
- `test_blinding_sweep.py` asks every GET route the study can fill, so a new one is included without a change.

### Blinding

Nothing leaked. Between the two moments only the home page and the workload list changed for the blinded reviewer. Both show that a slide was submitted, and ADR 0118 (blinding and a kept first read) says that progress is not blinded. Before the first read nothing depended on the AI's outlines or scores, and with a hidden confidence nothing depended on the scores.

### Not fixed

| Finding | Severity | Why it is left |
|---|---|---|
| An admin who is not in a project can delete its review tasks (`deleteReviewTask`), and also connects webhooks, event addresses and lab models to it. An API token they make reads every project | rule | Written so on purpose in PILOT-028 (edit and delete a review task) and the permission page, but it sits badly beside "admin rights add no access to project data" in ADR 0096 (researcher and reviewer with admin rights) |
| A project viewer can freeze a dataset version, which nothing deletes, and start a patch export | rule | The routes ask for reading rights by design. An owner-only freeze would be a product change |
| A person removed from a project still reads the status and problems of their own old uploads there | small | In `uploads.py` and the import files, which PILOT-132 (the path of a slide from upload to its first AI result) works on |

## Second part, people and exports

Done on the same day under PILOT-133 (the files that the access and slide path rereads did not open). Migration 0187 adds three columns and changes no row. No serious finding. Each fix below has a test that was seen to fail without it, except where the row says so.

### Gaps of the first part, closed

| Gap | Fix | Test |
|---|---|---|
| Any member who knew a study session key could overwrite its answers | The first sender owns the key, stored as a hash that names no person. Researchers may still write, because the moderator's browser sends what a participant left in it. A row from before is claimed by its next sender for one day, later only by a researcher | `test_only_the_uploader_or_a_researcher_writes_a_session_again`, `test_a_session_from_before_owners_is_claimed_only_while_it_is_new` |
| A session switched to a tour account outlived the deactivation of the admin behind it | The session row names the admin, and a deactivation, a password reset and an erasure end it too. Only the deactivation has its own test. A session that was already switched before the migration keeps running until it ends | `test_a_deactivation_ends_the_tour_sessions_the_person_switched_away` |
| A scheduled deactivation left live sockets open for up to 5 minutes | The sweep closes them | `test_a_scheduled_end_date_runs_on_a_fake_clock_and_returns_what_arrived_since` |
| A stolen open session could add a passkey and become permanent | A sign-in from the last 5 minutes is needed, the rule and the window the app already has for a signature | `test_an_old_sign_in_is_confirmed_before_a_passkey_is_saved`, `password-reset.spec.ts` |
| A webhook call could name a deleted task, and a slide on its way still joined a task deleted meanwhile | 404 `webhook-task-not-found`, and the waiting slide joins nothing | `test_a_deleted_task_is_not_found_and_takes_no_waiting_slide` |
| Mentions of a deactivated person had no test | Not offered and refused | `test_a_deactivated_person_is_not_offered_and_cannot_be_mentioned` |

The body of a webhook call is still read before its signature is checked, because the signature covers the body.

### Fixed, medium

| Finding | How to repeat it before the fix | Fix | Test |
|---|---|---|---|
| The personal data export named other people. An adjudicator, who sees reviewers only as letters, got the user ID of the reviewer whose outline they picked, and that reviewer got the adjudicator's decision and note. The blinding sweep skips this route | Pick an outline as the adjudicator, then `GET /api/me/personal-data` | IDs of other people are empty, a decision made by somebody else is left out, and so are stored evaluations and final layers, which hold everybody's answers | `test_the_adjudicator_gets_letters_for_redraws_without_answers` |
| A reviewer of a task that hides the confidence got the AI's score back with each saved answer, in the list of their answers and skips, and in their personal data export | Hide and lock the confidence, save an answer, read `ai_score` | The score is empty while the task hides it, and the export never holds it | `test_a_reviewers_own_answers_do_not_name_a_confidence_the_task_hides` |
| Erasing a person left their email in invitations and their specialties on the profile, and a membership kept for its work stayed active | Invite, accept, `POST /api/platform/users/{id}/erase`, read the tables | The email is replaced, an open invitation is revoked, the specialties are emptied, the kept membership is deactivated and the refresh tokens of the ended sessions are revoked (the last has no own test) | `test_an_erased_person_keeps_their_work_under_a_former_member` |
| A patch export was read whole into the memory of the web container, which has 2 GiB for 8 requests at once | Download a patch export of several GB | Sent in pieces of 8 MiB | `test_a_patch_export_is_sent_in_pieces_and_never_held_whole` |
| A training dataset, also its summary on screen, held the outlines of every slide at once | Open the dataset of a task with many slides of cells | One slide at a time, only the encoded files stay | `test_a_dataset_holds_the_shapes_of_one_slide_at_a_time` |

### Fixed, small

| Finding | Fix | Test |
|---|---|---|
| The personal data export left out the specialties and held `study_links`, which the code lists as not exported because it names participants | The first is added, the second left out | `test_a_person_exports_their_own_data_and_nobody_elses`, `test_a_table_left_out_of_the_export_is_left_out` |
| The admin overview counted deactivated people | Only active members | `test_the_overview_counts_people_projects_invites_and_stored_slides` |
| Marking the inbox read accepted a time without a zone, which has no clear meaning | 422 | `test_mark_all_read_takes_kinds_and_a_time_limit` |

### Not fixed

| Finding | Severity | Why it is left |
|---|---|---|
| A deactivated person can no longer export their data from that workspace | rule | ADR 0090 (access, export and erasure) says each workspace they belong to, and was written before deactivation existed |
| Feedback texts and screenshots carry the sender's user ID in object storage. The export does not hold them and erasing does not delete them | small | Nothing lists them by person, so it needs a table or an index |
| A workspace security contact that is the erased person's email stays | small | Emptying it would leave the workspace without a contact, so an admin must name another |
| Erasing a person does not delete their account at the identity provider, so they can sign up again as a new person | rule | An operator step today |
| A person removed from a project still sees their old notifications of it, with names in the payload | small | They received them while they were a member, and the links are checked on opening |
| The address of a link import is sent in the query of a GET, so a signed link may reach an access log | small | The app logs only the route. A POST would change the API |
| A link is fetched before the project is checked. The fetch refuses internal addresses | small | No data is shown |
| The annotation files of an evaluation, a frozen dataset version and the zip of a dataset are still built whole in memory | small | They hold encoded outlines, not tiles. A frozen version is checked against its checksum before it is sent |
| The tile counts of the edge Worker are lost when their write fails | small | A warning is logged, and only a service level number is affected |

### Clean

Every CSV cell that starts like a formula is escaped, in the evaluation files by `csv_safe.py`. Evaluation and training files need the whole task, so a blinded reviewer gets 403. The training manifest names annotators by letter, and the decision file by user ID, never by name. The model files, the security headers and the storage page gave nothing to fix.

## Files read

Read whole or nearly whole: `auth.py`, `password_login.py`, `zitadel_login.py`, `passkeys.py`, `sessions_api.py`, `invitations.py`, `workspace_access.py`, `permissions.py`, `project_access.py`, `context.py`, `blinding.py`, `deactivation.py`, `report_links.py`, `service_accounts.py`, `project_webhooks.py`, `event_delivery.py`, `study_links.py`, `study_runs.py`, `tour_switch.py` (the only impersonation there is), `rate_limits.py`, `room_access.py`, `remote_reads.py`, `link_fetch.py`, `sso.py`, and in the edge Worker `index.ts`, `rate-limits.ts`, `login-counter.ts`, `api-proxy.ts`, `capability.ts`, `tiles.ts`, `realtime.ts`, most of `room.ts` and `room-token.ts`.

Read in part: `projects.py`, `notifications.py`, `threads.py`, `slide_threads.py`, `events_out.py`, `import_sources.py`, `remote_slides.py`, `tile_access.py`, `audit_trail.py`, `search.py`, `lab_models.py`, `source_watches.py`, `final_layers.py`, `dataset_versions.py`, `task_edits.py`, `uploads.py`, `result_set_downloads.py`, `request_logging.py`.

Read later, under PILOT-133 (the files that the access and slide path rereads did not open), whole: `personal_data.py`, `evaluation_exports.py`, `training_exports.py`, `patch_exports.py`, `annotation_exports.py`, `csv_safe.py`, `first_read_changes.py`, `admin_console.py`, `inbox.py`, `link_imports.py`, `hidden_models.py`, and in the edge Worker `models.ts`, `security-headers.ts` and `sli.ts`. In part: `dataset_versions.py`, `reviewed_export.py`, `review_decisions.py`, `review_skips.py`, `review_decision_batches.py`, `study_recordings.py`, `folder_sorting.py`, `feedback.py`.

## Interpretation

The checks in the routes hold. What had aged were rules that name a list of paths or states, written before a newer route or state existed. The edge limit knew two sign-in paths, the report link knew deleted projects but not deleted tasks, and the webhook knew erased people but not deactivated ones. The new guards compare against the running app, so they do not age in that way.

Password sign-ins, sign-ups and resets of everyone behind one address share 40 a minute (`SIGN_IN_LIMIT`), so a class on one network can sign in together. The API still allows 10 tries a minute per email.
