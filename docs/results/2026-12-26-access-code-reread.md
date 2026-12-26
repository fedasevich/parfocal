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

No serious finding. Five medium and seven small ones were fixed, each with a test that was seen to fail without the fix (for mentions of a deactivated person only the mail half has its own test). No migration was needed. The API schema gained one pattern, for the user ID of a password reset.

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
| `saveStudySession` and `saveStudyTracePart` accept any session key of the workspace from any member, so someone who knows another participant's key could overwrite those answers | small | Keys are listed only to researchers. A fix needs an owner column, so a migration |
| A tour switch (dev only, ADR 0437, the tour switches to role accounts) leaves the session on the role account when the admin behind it is deactivated, until the session ends | small | The setting is off by default |
| A scheduled deactivation does not close live sockets, which end within 5 minutes | small | The sweep has no realtime client |
| A person removed from a project still reads the status and problems of their own old uploads there | small | In `uploads.py` and the import files, which PILOT-132 (the path of a slide from upload to its first AI result) works on |
| Adding a passkey needs no fresh sign-in, so a stolen open session can be made permanent | small | A new step on a screen, so a product choice |
| A webhook call may name a deleted task of its project, and its body is read before the signature is checked | small | No data is shown and calls are counted per webhook |

## Files read

Read whole or nearly whole: `auth.py`, `password_login.py`, `zitadel_login.py`, `passkeys.py`, `sessions_api.py`, `invitations.py`, `workspace_access.py`, `permissions.py`, `project_access.py`, `context.py`, `blinding.py`, `deactivation.py`, `report_links.py`, `service_accounts.py`, `project_webhooks.py`, `event_delivery.py`, `study_links.py`, `study_runs.py`, `tour_switch.py` (the only impersonation there is), `rate_limits.py`, `room_access.py`, `remote_reads.py`, `link_fetch.py`, `sso.py`, and in the edge Worker `index.ts`, `rate-limits.ts`, `login-counter.ts`, `api-proxy.ts`, `capability.ts`, `tiles.ts`, `realtime.ts`, most of `room.ts` and `room-token.ts`.

Read in part: `projects.py`, `notifications.py`, `threads.py`, `slide_threads.py`, `events_out.py`, `import_sources.py`, `remote_slides.py`, `tile_access.py`, `audit_trail.py`, `search.py`, `lab_models.py`, `source_watches.py`, `final_layers.py`, `dataset_versions.py`, `task_edits.py`, `uploads.py`, `result_set_downloads.py`, `request_logging.py`.

Not read, only covered by the probes: `link_imports.py`, the evaluation and training exports, `admin_console.py`, `inbox.py`, `personal_data.py`, and in the edge Worker `models.ts`, `security-headers.ts` and `sli.ts`.

## Interpretation

The checks in the routes hold. What had aged were rules that name a list of paths or states, written before a newer route or state existed. The edge limit knew two sign-in paths, the report link knew deleted projects but not deleted tasks, and the webhook knew erased people but not deactivated ones. The new guards compare against the running app, so they do not age in that way.

The login limit now counts password sign-ins of everyone behind one address together, 10 a minute, as it did for the hosted sign-in. A class signing in from one hospital network at the same moment could meet it.
