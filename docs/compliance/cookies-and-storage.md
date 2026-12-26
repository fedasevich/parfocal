# Cookie and consent policy

What Parfocal stores in the browser and why no consent banner is shown, written for SEC-021 (GDPR documentation). The decision is [ADR 0171](../adr/0171-analytics-without-device-storage.md) (analytics without device storage). `apps/web/test/device-storage.test.ts` fails when the code uses a cookie or storage key that this page does not list.

Simulated check, no such person took part. Agents wrote this page where counsel or a privacy professional would write or review it ([agent-stand-in-records.md](../project/agent-stand-in-records.md)).

## Cookies

Both are set by the API, are HttpOnly and Secure, and cannot be read by scripts. Both are strictly necessary for signing in.

| Name | Purpose | Lifetime | Set by |
|---|---|---|---|
| `__Host-parfocal_login` | Binds a sign-in in progress to this browser, SameSite=Lax | 10 minutes | API, [ADR 0025](../adr/0025-zitadel-bff-login.md) |
| `__Host-parfocal_signup` | Binds a sign-up waiting for its email code to this browser, sealed so it cannot be read, SameSite=Strict | 30 minutes | API, [ADR 0294](../adr/0294-native-sign-up-and-sign-in-through-zitadel-session-api.md) |
| `__Host-parfocal_session` | The random session id, stored on the server only as a hash, SameSite=Strict | The session, which ends after 12 hours by default and on sign-out | API, [ADR 0025](../adr/0025-zitadel-bff-login.md) |
| `__Host-parfocal_passkey` | Binds a passkey sign-in or passkey setup in progress to this browser, sealed so it cannot be read, SameSite=Strict | 5 minutes | API, IAM-032 (passkeys on the app's own origin) |

## Local and session storage

All are set by the web app for features the user uses, hold no name or contact detail of the user and are never sent to a server.

| Key | Storage | What it holds | Why it is needed |
|---|---|---|---|
| `parfocal.device-settings` | localStorage | The device layer of the settings, such as the theme (system, light or dark) | Keeps the settings that belong to this device |
| `parfocal.device-finished-fold` | localStorage | `open` or `closed` | Keeps whether the Finished section on My work is open |
| `parfocal.device-legend-fold` | localStorage | Whether the input help card on the Display tab is open, collapsed or hidden | Keeps the person's choice about the input help |
| `parfocal-theme` | localStorage | The theme from before the device layer | Read once, moved into `parfocal.device-settings` and removed |
| `parfocal-developer-mode` | localStorage | On or absent | Keeps developer mode on for people who turned it on |
| `parfocal-developer-drawer` | sessionStorage | The open drawer section, or absent | Keeps the developer drawer open over the viewer in this tab until the researcher closes it |
| `parfocal-lab-settings` | localStorage | JSON of the developer drawer controls | Keeps a researcher's renderer, culling, interpolation, prefetch, detail level, nuclei, HUD and pause choices in the developer drawer |
| `parfocal.slide-cameras` | localStorage | The opaque id of the signed-in user, the slide id and the last camera (x, y, zoom) with the time it was written, for 30 days and at most 200 slides per user | Reopens a slide where the person left it, and keeps people on a shared workstation apart. No name, file name or personal data. [ADR 0229](../adr/0229-slide-camera-remembered-per-device.md) |
| `parfocal.opened` | localStorage | The opaque id of the signed-in user and the addresses of at most 40 project overviews and evaluations that opened for them here. Emptied when the app finds nobody signed in, replaced when somebody else signs in | Loads a page sooner, and only asks ahead for what the person could open before. No name, file name or personal data |
| `parfocal.event-log` | localStorage | The last 300 ids-only timing events (task, area and cell times, chrome coverage) of people who allow analytics. Never written after an opt-out | Feeds the task timing dashboard on this device. No name, free text or personal data |
| `parfocal.study` | localStorage | The study rounds, task sets, session timings, per-task counts and the participant's answers (ratings and typed notes). Participant codes only, no names or personal data | Lets a moderated test run and its rounds compare. Written only on the study page, deleted by clearing site data |
| `parfocal.study.run` | sessionStorage | Where this tab's participant is in the study: the anonymous code, the session ID, the phase, the task number and when the task started. No names or personal data | Keeps the study running in the same tab while the participant works in the app. Written on the study page, gone when the tab closes |
| `parfocal.study.guard` | localStorage | The study task in progress: its session and task IDs and the screens it may visit. No names or personal data | Shows a visible message when a participant leaves the task's screens. Written while a study task runs, removed when it ends or by clearing site data |
| `parfocal.study.outbox` | localStorage | The study session IDs and trace part numbers still waiting to upload. IDs and numbers only | Retries a study upload after the browser was offline or closed. Written while a study runs, emptied as the server takes each part, deleted by clearing site data |
| `parfocal.study.blocks` | localStorage | A list of the wrong destinations a participant tried during a study task. Screen paths and times only | Lets the moderator see where participants got lost. Written while a study task runs, removed when the moderator clears it or by clearing site data |
| `parfocal.study.task` | sessionStorage | The click, key and wheel times, pointer path and check state of the study task in progress. No typed text | Keeps a task's measures when the participant reloads the page |
| `parfocal.study.draft:` | sessionStorage | Study ratings and notes typed but not yet submitted | Keeps a participant's answers when they reload or go back |
| `parfocal.study.link` | localStorage | The anonymous participant code of the last study join link opened in this browser | Lets a participant who closed the tab go on where they were |
| `parfocal.app-tour` | localStorage | The guided tour step in progress: its number, whether Play all is on and which role account the tour acts as. For the short tour also the account and workspace IDs and the page addresses of its steps. No names | Keeps the tour's place across reloads and the role switch of ADR 0437 (the guided tour switches role accounts on the dev app). Removed when the tour ends |
| `parfocal.viewer-return` | sessionStorage | The address of the last page a slide was opened from, such as My work, a project or the disagreements queue, without any search text | Lets the viewer's back link return to that page. Cleared when the tab closes |
| `parfocal.pinned-slide-strip` | localStorage | On or off | Keeps the slide strip pinned in the viewer |
| `parfocal.slide-brightness` | localStorage | A number | Keeps the viewer's brightness setting |
| `parfocal.slide-contrast` | localStorage | A number | Keeps the viewer's contrast setting |
| `parfocal.slide-channels` | localStorage | For the last 20 fluorescence slides you changed, the slide id with the chosen visibility, color and range of each channel | Shows the stains of a slide the way you left them |
| `parfocal.outline-mode` | localStorage | One of fade, mark-unsure or bands | Keeps how the review viewer shows AI confidence on outlines |
| `parfocal.outline-drafts` | localStorage | The points of at most 20 outlines that a reviewer changed and that are not saved yet, keyed by the opaque id of the signed-in user, the task, the slide and the object number, with the time of the last change | Gives an outline back when the window closed before it was saved. Removed when the outline is saved, canceled or discarded. Shown only to the user who drew it. No name, file name or personal data |
| `parfocal.length-units` | localStorage | `auto` or `um` | Keeps whether lengths switch to mm automatically or always show in µm |
| `parfocal.smart-hover-preview` | localStorage | `on` or `off` | Keeps whether smart select previews the outline under the pointer |
| `parfocal.hints-seen` | localStorage | The names of the hints and first-time tips this browser has seen, such as `settings.tools`, `viewer.tool.ruler`, `coach.guided` or `checklist.open-sample`. No names or personal data | Shows each explanation, tool hint, guided review tip and getting started step once. It holds the hints of a guest, and the hints a signed-in person used before the server list loaded, which are then moved into their personal settings and removed here. The old keys `parfocal.tool-hints-seen`, `parfocal.guided-coach` and `parfocal.checklist-tried` are folded into this one the first time the app loads and then deleted. Removed by clearing site data, or by Show all hints again |
| `parfocal.passkey-email` | localStorage | The work email of the last person who signed in with a passkey on this browser | Offers that person's passkey on the sign-in page at once. Removed by clearing site data |
| `parfocal.passkey-offer-declined` | localStorage | The word yes after someone clicks Not now on the offer to save a passkey | Stops the offer from showing again on this browser. Settings, Privacy, Add a passkey still works. Removed by clearing site data |
| `parfocal.inspector-panel` | localStorage | The opaque id of the signed-in user, the side panel width, whether it is hidden and the hide while panning option | Keeps the viewer's side panel as the person left it, and keeps people on a shared workstation apart. No name or personal data |
| `parfocal.pseudo-locale` | localStorage | `1` or absent, set by hand or by a test and read only in development builds | Shows the `en-XA` pseudo locale so untranslated screen text stands out. The app never writes it |
| `parfocal.stale-chunk-reload` | sessionStorage | The time the app last reloaded itself because a code file from an older release was gone | Reloads the page once after a release instead of hanging on Loading Parfocal, and never more than once a minute. Cleared when the tab closes |
| `parfocal.uploads.interrupted` | sessionStorage | Project and folder ids, file name, size and modification time of unfinished uploads | Offers to resume an upload after a reload. File names can hold a name, so this stays in `sessionStorage`, which the browser clears when the tab closes |
| `parfocal.sign-in-redirect-at` | sessionStorage | The time of the last automatic trip to the sign-in page | Sends a signed-out visitor to sign in once, and stops a redirect loop if the session still fails afterwards |
| `parfocal.drafts` | sessionStorage | Unsent comment drafts, keyed by the user id and the thread | Keeps a draft through log out and back in. Comments may hold personal data, so this stays in `sessionStorage`, which the browser clears when the tab closes, and a draft shows only to the user who wrote it |
| `parfocal.missing-thumbs` | sessionStorage | The ids of slides whose thumbnail the server did not have | Shows the format placeholder at once instead of asking again for a thumbnail that is not there. No name or personal data, cleared when the tab closes |
| `parfocal.prototype.origin` | sessionStorage | Where a prototype flow started, with the ids of its demo project, task and slides | Returns to the flow map in the prototype screens |
| `parfocal.signature-sign-in` | sessionStorage | The address to return to and the time a sign-off asked for a fresh sign-in | Finishes the sign-off after the person signs in again within 5 minutes. No name or personal data, removed when the sign-off finishes. [ADR 0410](../adr/0410-a-signature-needs-a-sign-in-within-five-minutes.md) |
| `parfocal.setting-notes-read` | localStorage | The ids of the settings notes already shown on this device | Stops Preferences from writing to the server just because a section was opened. Shared by everyone on the device, no name or personal data |
| `parfocal.task-about-seen` | localStorage | The ids of the review tasks whose About this task note was already shown on this device | Opens the note on the first visit to a task and keeps it closed after. Shared by everyone on the device, no name or personal data |

## Third parties

No third party sets a cookie or storage entry. Production error reports (Sentry) and, when STACK-033 adds them, product analytics (PostHog) run without device storage and carry only a pseudonymous user id. Users can opt out of analytics through EXP-007 (consent and opt-out).

## Consent

Everything above is strictly necessary for a service the user asked for, so Article 5(3) of the ePrivacy Directive needs no consent and Parfocal shows no consent banner. Product analytics rely on legitimate interest with an opt-out (ADR 0171). The owner accepted on 2026-11-04 that analytics without device storage need no consent, and counsel checks that reading for the first tenants' countries in SEC-030 (legal review before the first real tenant). Adding any other cookie or storage key means updating this page, and anything not strictly necessary needs a new ADR and a consent banner first.
