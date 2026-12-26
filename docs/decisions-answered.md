# Answered decisions

Every decision the owner has answered, newest first. Open ones are in [decisions.md](decisions.md).

### The Zitadel key for deleting accounts is stored (2026-12-26)

PILOT-149 (erasing a person deletes the sign-in account too). The owner made the token in a side chat, which reported it to the lead. The service account `parfocal-account-deletion` holds only the instance role `IAM_USER_MANAGER`, and its token is `ZITADEL_ACCOUNT_TOKEN` in the Modal secret `parfocal-api-login` in `main`. Whether the token expires is not known. The app reads it from the next deploy on.

### The erasure of long deleted slide files stays off (2026-12-26)

PILOT-148 (the files of slides deleted more than 30 days ago are erased). The owner said "Keep it off" in the lead's session, after seeing that the first run would erase nothing. The run every 6 hours only counts. Nobody switches it on without a new yes from the owner.

### Six choices from the rereads (2026-12-26)

The owner picked these in a question dialog of a side chat, which passed them on to the lead's session.

- PILOT-131 (who may see and change what is reread): only project owners freeze a dataset version, viewers can still download. PILOT-147 (only owners freeze a dataset version) builds it.
- PILOT-132 (the path of a slide is reread): the files of slides deleted more than 30 days ago are erased for good, in the run every 6 hours. PILOT-148 (files of long deleted slides are erased) builds it.
- PILOT-133 (the unread files of the two rereads): erasing a person also deletes their sign-in account at Zitadel. PILOT-149 (erasing a person deletes the sign-in account) builds it.
- PILOT-137 (the report reread): feedback is kept until its sender is erased. This is not the recommended 12 months. It is what the app does today, so nothing is built.
- PILOT-126 (the code behind the results is reread): each dataset version offers "No split" or "Suggested split by folder", and "No split" is preselected, because researchers can split themselves. This replaces the first answer of the same day, that slides of one folder always stay on one side. PILOT-150 (a dataset version is split only when asked) builds it.
- TEST-065 (the tests fail only when the app is wrong): an answer given before a region was merged away still counts, so no number changes.

### Scores given in percent in an imported file (2026-12-26)

PILOT-133 (the unread files of the two rereads) found that a score of 87 in a file was cut to 1.0 without a word, because scores run from 0 to 1. The question was left empty, so the lead took the recommended default, B: the check of the import asks. The other options were to read such a column as percent without asking, or to refuse the file. PILOT-141 (an import asks when scores look like percent) built it.

### The AI's answer keeps the new row (2026-12-25)

PILOT-116 (the AI's answer without the bar): the owner saw the [comparison](results/pilot-116/compare.png) and answered "keep the new row". The type stands on the left and the certainty on the right, and only low certainty is amber. The scale of ticks is not built into the app.

### The old review screens go (2026-12-25)

TEST-065 (the tests fail only when the app is wrong) found that 193 tests open the first guided review, the cells page and the scripted full viewer, which nobody uses. The owner answered "Both yes", which takes the recommendation: move the tests that have no twin to the live viewer, then delete the old screens. The work is TEST-066 (the old review screens go).

### Eight choices from the tasks of 2026-12-23 (2026-12-24)

The lead asked these in chat with a recommended answer each. The owner answered "i give you yes for all stuff finish all things", which takes every recommendation.

- PILOT-101 and PILOT-102 (the opened AI run and its details drawer): design A of three.
- PILOT-093 (two uploads at once get different slide labels): slide numbers stay per folder.
- PILOT-100 (sorts and filters on the Review tasks tab): the default sort stays on the task number.
- PILOT-095 (a selected cell can be unselected): no unselecting in Guided mode.
- PILOT-105 (one-off UI replaced by shared components): one look for page titles, dots for decisions and squares for classes, one card look, underlined links inside sentences, dark controls over the slide.
- PILOT-109 (settings that do nothing): remove "Signature block" and "Initials while sharing" until something uses them.
- PILOT-098 (a clearer study replay): rrweb, with the slide recorded once a second.
- PILOT-112 (study recordings stored in R2): move them before the new replay goes live.

The owner also said that the plan limits are doubled for now and that every task written on 2026-12-23 should be finished.

### Decision 198. What parfocal.eu and www.parfocal.eu should do (2026-12-13)

SEC-002 (encryption in transit and at rest) found that the bare domain and www answer every request with a Cloudflare 526 error, because both point at the registrar's server and the zone's strict TLS refuses its certificate. Nothing links there yet.

- A, recommended. Redirect both to app.parfocal.eu with a Cloudflare redirect rule, an additive change that costs nothing.
- B. Serve a small landing page for the thesis and the pilot from the web app.
- C. Delete the registrar's records so the names do not resolve. A delete, so it waits for your yes.

Your choice:

### The task Details drawer redesign (2026-12-08)

The lead showed three options in chat for PILOT-043 (the task Details drawer leads with what needs attention). A: attention first, the open disagreement under the title with Resolve as the one main button, one progress line with aligned bars per reviewer, folded activity, quiet Open slides, Evaluation and Edit task at the bottom. B: a timeline. C: tabs. Lead recommended A. Owner chose A with better activity history, paginated so it is never endlessly long (2026-12-08).

### Heading, slide order and the edit page layout (2026-12-08)

The lead showed options in chat. PILOT-040 (flow page heading): A, breadcrumbs on their own small row and the title on its own line with the code once, or B, everything crumb sized in one row. PILOT-041 (slide order): A, a drag handle that arrow keys also move, B, up and down buttons, or C, a sort menu plus drag. PILOT-042 (Edit task without a stepper): A, one page of sections with a side section list and one save bar naming the changes, B, plain tabs that each save, or C, sections that open in place. Lead recommended A for each. Owner chose layout A for the edit page, PILOT-042 (2026-12-08). Owner chose A for PILOT-040 (flow page heading) and A for PILOT-041 (slide order) on 2026-12-13.

### One edit place and changing the task type (2026-12-08)

Gemini 4 Carbon and the lead both recommended merging Task settings into the rebuilt Edit task screen of PILOT-033 (the edit task screen built from the wizard steps), with jumpable tabs and Save on every tab and a read only Details drawer, and letting the task type switch between Review AI results and Annotate only while no work exists on the task. Owner said yes to both (2026-12-08). Built as PILOT-036.

### Four design choices from the study findings (2026-12-08)

The lead showed three variants of each in chat. The parts with no design choice (row menu, task edit and delete, task description, the finished tasks data) are being built meanwhile.

- **PILOT-025, the review card's disagree form.** A: five labelled sections (where you are, your decision with Change, why, optional fix, move on). B: numbered steps 1 to 4. C: a coloured decision header with the rest below. Recommended A, because each part answers one question and your decision has its own row with a way to change it. Owner chose A (2026-12-08).
- **PILOT-026, finished tasks on My work.** A: a folded Finished section below the open tasks, latest five and Show all. B: a compact table with agree, disagree and unsure counts. C: a third tab next to To review and All slides. Recommended A, the owner's own idea, out of the way until opened. Owner chose A (2026-12-08).
- **PILOT-029, outline shapes in the Layers panel.** A: the shape, filled in the layer colour, replaces the dot. B: the dot stays and a grey outline sits beside it. C: a larger tile with shapes at one shared scale. Recommended A, one mark carries colour and form and the row does not widen. Owner chose A (2026-12-08).
- **PILOT-030, the task details view.** A: a side drawer with Dates, Reviewers, Recent activity and links. B: a side drawer led by the activity timeline. C: the row expands in place with four facts. Recommended A, it answers when it changed, who is behind and what happened, in that order. Owner chose A (2026-12-08).

## Answers of 2026-12-03

You answered these in chat and in decisions.md on 2026-12-03, while planning the removal of cases.

- Decision 196 (the tile sharing confirmation of lab models without clinical projects), option A. The confirmation goes with the clinical mode, so every project sends tiles to a lab model's server without asking. ADAPT-020 (the privacy mode and emergency access leave the screens) removes the modal and the Lab models zone, and ADAPT-022 (the privacy mode is removed) removes the confirm route and the two confirmation columns.
- Decision 197 (the Opinion tab before Submit, in study task 9), option B. The acceptable question sits in the Submit dialog, so submitting never needs the Opinion tab. You added that the Opinion tab does not seem needed as a tab, and that Submit could get an animation or highlight when it becomes available, or the tab could hide. Gemini 4 Carbon was consulted on the details, and PILOT-010 (the owner's changes to the study after going over it) builds it.
- Decision 195 (round 5 of the study and the removal of cases), option B. The study changes first: `patient-details` goes, `compare` and `add-scans` are reworded for folders, and round 5 runs on the final app, so three tasks stop comparing with round 4. ADAPT-023 (case details, specimens, blocks and the requester leave the screens) and ADAPT-033 (seeds, guides and the study use folders) build it, and round 5 waits for ADAPT-034 (the last sweep).
- Decision 193 (the shape of the folders that replace cases), option A. Folders are one level: a project holds folders, a folder holds slides, and a slide may sit directly in the project. [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders and everything clinical is removed) records it, and ADAPT-026 (the folder API and the project page) builds it.
- Decision 194 (how far the clinical removal goes), option A. Everything clinical goes, the Clinical privacy mode included, so every project behaves as a de-identified one. The same ADR records it, and ADAPT-013 to ADAPT-022 (the clinical removal) build it.

## Answers of 2026-12-02

You answered these in chat and in decisions.md on 2026-12-02.

- Decision 186 (whether a slide that states no usable scale borrows one from a twin slide), option A. The scale stays assumed and labelled as PROTO-221 (a slide with no stated scale gets one before the typer and Smart select assume 0.25) built it, and nothing guesses further.
- Decision 189 (what the Slides step of a new task picks when it opens from the project page), option A. It keeps picking every slide with results, narrowed with Clear, as built.
- Decision 192 (what the Team page is for), option A by default, since the answer was left empty. Team becomes a page about people, one row per person with their open slides across tasks, nudge and reassign, plus the Timing tab, and PROTO-258 (the Team page lists people, not tasks) builds it.
- Decision 190 (where the Task timing page gets its entry point), option B. The Task timing figures move into a Timing tab on the Team page, and PROTO-256 (the Task timing and Dataset pages have entry points in the app) builds it.
- Decision 191 (where the Dataset page gets its entry point), option A. Each task row in the project Tasks tab gets a Dataset link next to its existing links, built in PROTO-256.

## Answers of 2026-11-29

You answered these on 2026-11-28 and 2026-11-29.

- Decision 188 (what a slide opened outside a task is for), option C. A slide outside a task opens in Look, real work stays in tasks, and the taskless drawing layer stays as Slide notes, not training data. Recorded as ADR 0449 (a slide outside a task opens in Look, and governed work stays in tasks) and built by PROTO-236 (opens in Look), PROTO-237 (Start a task with this slide), PROTO-238 (an AI object outside a task says editing happens in a task) and PROTO-239 (Slide notes label).
- Decision 187 (what to do with the overview map marker that sat in the wrong corner), option B. PROTO-129 (the overview map marker follows the camera on every slide) is closed as not reproducible and reopens if you see it again. Your original message of 2026-11-20 had no screenshot and may have meant where the map sits, which PROTO-131 (every floating part of the viewer stage has a home zone) settled by docking it bottom right.

## Answers of 2026-11-28

You wrote these in decisions.md on 2026-11-26 and 2026-11-28.

- Decision 183 (whether new models may use non-commercial weights), option A. Non-commercial weights are accepted while Parfocal has no paying customer, each licence is recorded in the model registry, and the choice is revisited before the first paid use. PROTO-217 (tissue type and scan quality models) and PROTO-218 (a second cell typer) may go ahead.
- Decision 184 (whether a whole slide cell run is the default or an area is), option A. Run a model defaults to the tumor areas or a drawn area and keeps the whole slide as a choice with its projected cost, built by PROTO-214 (a cell run can cover only tumor areas or a drawn area).
- Decision 185 (whether one full whole slide nucleus run may spend about 2.40 dollars of the December budget), option A. In your words, "A, and if produces some good results put them into seed so we don't waste it". PROTO-215 (one full whole slide nucleus run measured on an L4) runs once in December and, if its cells look right, the showcase seed keeps them as a stored result set.
- Decision 182 (whether the $5 an hour GPU cap holds per pool or for all pools together), option A. The cap stays per pool as OPS-042 (GPU pools take any GPU big enough in any region) built it, because runs start only on demand and the $30 a month Modal limit still stops the bill. Nothing changed.

## Answers of 2026-11-25

You wrote these in decisions.md and said "process my decisions" in chat on 2026-11-25.

- Decision 175 (whether Smart select Best warms up before the click), option A. The warm-up from PROTO-159 (round six slips) stays as it is, nothing changed.
- Decision 176 (whether the next usability round is moderated or remote). In your words, "b, but moderated so system has to be prepared". The round runs remotely in the participant's own browser while the moderator watches over a call, so EXP-020 (a prepared participant joins a remote moderated session by one link) prepares a one use link that opens the study with no account to create. The round 5 protocol says so.
- Decision 177 (when the moderator stops a stuck study task), option B. No cut-off, the participant keeps trying until they give up. The round 5 protocol's moderator script and open items say so.
- Decision 178 (who may remove a prepared study participant), option B. A moderator new to the study workspace joins it as an admin, built by EXP-021 (a moderator new to the study workspace joins it as an admin).
- Decision 179 (where round 5 starts the clock for time to first action), option A. Round 5 keeps measuring from task start as EXP-019 (round 5 measures dead clicks and time to first action as round 4 did) built it, nothing changed.
- Decision 180 (how long study recordings are kept), option A with a backup. In your words, "a, back up them somewhere, r2 maybe". Raw traces stay until the thesis is defended and are backed up to R2 meanwhile, built by EXP-022 (study recordings are backed up to R2 and deleted after the defence). The defence date is TODO until you set it. The round 5 protocol says so.
- The US bucket `parfocal-dev` is deleted. You did the three steps on 2026-11-25, and `gh secret list` shows the two `PARFOCAL_FIXTURES_R2_*` secrets of its token gone, with only the EU ones left. AGENTS.md now names `parfocal-dev-eu` among the production buckets.
- Modal's November credit. Modal's billing page showed $11.01 used and $18.99 left of the $30 credit on 2026-11-25, and you wrote that the $19 can be used for anything needed, so GPU work in production goes on and is not paused until December. The live cost report of 2026-11-24 said $29.22, so OPS-043 (the live cost report matches Modal's billing page) finds why it read so high.
- Data leaving the EU for GPU work. You confirmed on 2026-11-25 that it is allowed for now, since there is no real patient data, which OPS-042 (GPU pools take any GPU big enough in any region) follows.
- Decision 181 (whether whole slide runs fall back to a bigger GPU when no L4 is free). In your words, "let's pick any region any available big enough gpu so it is just fast". OPS-042 (GPU pools take any GPU big enough in any region) drops the `eu` pin of decision 159 and gives each pool every card big enough for its model, cheapest first, under the $5 an hour cap. ADR 0003 (pilot platform architecture) already allows no region pin while the app holds only public slides and fake patients, so the pools go back to an EU region when the first real patient data arrives. PROTO-168 (a queued whole slide run starts within its promised time) waits for OPS-042.

## Answers of 2026-11-22

You wrote these in decisions.md and said "Apply them and do the tasks it will create" in chat on 2026-11-22.

- Decision 165 (whether converted MIRAX and DICOM slides may use JPEG tiles), option B. Converted slides stay lossless as ADR 0408 (MIRAX and DICOM zips become one tiled TIFF at ingest) builds them. No work.
- Decision 171 (whether outlines drawn by hand or with one click tools can be reviewed by a second person), option A. A review task takes them like AI objects, [ADR 0430](adr/0430-a-review-task-takes-drawn-and-one-click-objects.md). PROTO-160 (a review task takes drawn and one click objects) builds it.
- Decision 172 (whether a hidden label image of a de-identified slide may stay in storage for 7 days). In your words, "remove that lock it is harmful for now". The seven day lock on `t/` is switched off by a module variable on `parfocal-dev-eu` and `parfocal-prod`, applied on 2026-11-22, [ADR 0429](adr/0429-the-tenant-object-lock-is-off-until-a-real-user.md). OPS-014 (prepare production for the first real user) turns it back on.
- Decision 173 (whether the disagreement queue can keep a reviewer's new type), option A. A third answer, "Keep with the reviewer's type", [ADR 0431](adr/0431-the-queue-can-keep-a-reviewers-new-type.md). PROTO-161 (the disagreement queue keeps a reviewer's new type) builds it.
- Decision 174 (which ID an outline drawn by hand or with one click gets), option A. The kind letter with a person mark, such as T7⁺, under ADR 0071 (object IDs are a kind letter and a per-slide number). PROTO-162 (a drawn outline takes its kind letter and a person mark) builds it.
- The Modal environment `staging` is deleted. You ran the delete in your terminal on 2026-11-22.

## Answers of 2026-11-20

You answered decisions 166 to 170 in chat on 2026-11-20 with "Yes, all recommended".

- Decision 166 (which task carries training data from reviewed AI objects), option A, as recommended. Both kinds of task feed one export: a signed off review task becomes a final layer that the existing dataset builder reads (PROTO-118, a signed off review task becomes a final layer).
- Decision 167 (who settles two different outlines for one object), option A. The adjudicator picks an outline or draws a new one, below a per task overlap threshold whose starting value is measured in PROTO-116 (reviewers' outlines that differ reach the queue).
- Decision 168 (which training format comes next), option A. COCO JSON beside the patch tiles (PROTO-121, COCO as a format of the patch export).
- Decision 169 (what a dataset version is), option A. A frozen, write once manifest and GeoJSON with a number and checksum, with patches cut again on demand (PROTO-115, a dataset page with filters and stored versions).
- Decision 170 (which objects go into a dataset by default), option A. Only objects a person checked: agreed, edited and added. Unsure and open objects are left out and counted.
- Decision 131 (the two Kaggle downloads) is done. You downloaded CryoNuSeg and Lizard to `~/.cache/parfocal/datasets/`, their sizes and checksums are pinned in `workers/ml` and both loaders of MLEVAL-010 (loaders for datasets behind a sign-in) read them.
- Decision 95 (the Zitadel login service user) is done. The login service user `parfocal-login` exists and the Modal secret `parfocal-api-login` is live, so IAM-027 (real sign-up and sign-in from the app's own screens) needs only its agent test run on app.parfocal.eu.
- Decision 164 (whether the viewer becomes one shell on one route), option A. In your words, "build the whole migration, make it as good as possible, i'm getting lost in the app already". The 16 step migration of `docs/results/2026-11-20-viewer-state-machine.html` is on the board as PROTO-093 to PROTO-099 (the viewer migration), built in order.
- Decision 163 (where a project slide row opens) is settled inside the one mode rule of PROTO-096 (one link helper and one mode rule): with no task, an owner or reviewer opens the slide in Annotate and a project viewer opens it to look, and the Full viewer is one click away. You also wrote A for it in decisions.md.

## Answers of 2026-11-19

- Decision 161 (how far the sample cells strip zooms on its first flight to a cell), option B. The first flight lands at 40x, or the slide's highest power if lower. PROTO-080 (the cells strip lands at 40x) builds it.
- Decision 162 (whether annotator and read-only viewer are roles of their own), option A. Researcher and Reviewer stay the two roles with admin rights. In your words, "annotator is a reviwer doctor that can do many things", so the Reviewer role covers annotating. PROTO-081 (Admin shows what each role may do) adds the table and names annotating under Reviewer.
- Decision 159 (what a GPU job does when Modal has no GPU free in the EU), option A. The EU pin stays. OPS-038 (a GPU call waiting for an EU GPU shows the wait, not an error) builds the wait, the smoke retry and a week of measurement.
- Decision 160 (two extras the mock does not draw), option A. "Send feedback" stays in the account menu and the Open and Resolved switch stays on the Comments tab. No work. It was numbered 159 by mistake when asked.
- Decision 155 (which extra settings the Display tab gets). You asked for the mock's display ideas that make sense, such as fill opacity. PROTO-057 (the Display settings gain the mock's display ideas that make sense) is on the board.
- Decision 156 (what the Best model does for one-click outlines), option B. AISEG-024 (Best one-click outlines run PathoSAM ViT-L on the server) is on the board after PROTO-036 (the one-click model picker). This replaces decision 146 of 2026-11-18, which kept ViT-B everywhere.
- Decision 157 (five display defaults that ADR 0132 leaves open), option A. All five stay as built. No work.
- Decision 158 (whether guided check moves on at the key press or at the server's answer), option A. It keeps waiting for the server. No work.
- Decision 91 (delete the GitHub environment `staging` and its tokens), option A. Production has deployed from CI with its own secrets since v0.1.0, so the condition is met. The guard leaves deletions to you, so it is a step in [decisions.md](decisions.md).
- Decisions 93 (what the first production deploy needs) and 94 (how it gets past the environment rules), option A. Both done, production deploys from `v*` tags with the lead's approval in your name.
- Decision 95 (the Zitadel login service user for the app's own sign-in), option A. It waits for a short session with you, listed in [decisions.md](decisions.md).
- The R2 step of 2026-11-18 needed no token from you. The production environment secrets `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` now hold the app's own EU key `parfocal-app-eu` from OpenTofu, which reads and writes only `parfocal-dev-eu`.

- Owner steps of 2026-11-19, all done and checked by the lead: the GitHub environment `staging` is deleted, the Cloudflare token `parfocal-ci-staging` and the Modal token `parfocal-ci-staging` are revoked, the old US Neon project `soft-pine-86468744` is deleted through Vercel, and `parfocal-tofu` gained Account Analytics Read, which the lead added in the dashboard at the owner's request.

### The questions as asked

#### 91. Delete the GitHub environment `staging` and the staging tokens

Nothing deploys to staging any more. The GitHub environment `staging` still holds `CLOUDFLARE_API_TOKEN`, `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET` and the variable `CLOUDFLARE_ACCOUNT_ID`, and the Cloudflare token `parfocal-ci-staging` and the Modal token behind them are still valid. Deleting is a destructive action, so it needs your yes. The command is `gh api -X DELETE repos/fedasevich/parfocal/environments/staging`, which removes the environment with its secrets and variable, cost $0. The two tokens are then revoked by hand, `parfocal-ci-staging` under API Tokens in the Cloudflare dashboard and the staging token under Settings, API Tokens in the Modal dashboard, cost $0. When staging returns, OPS-014 (bring back staging before the first real user) makes all of it again in a few minutes.

- **A. Delete the environment and revoke both tokens once production has deployed from CI with its own secrets (recommended).** Unused valid tokens are only a risk, and waiting keeps a fallback until the production ones are proven.
- B. Delete and revoke now.
- C. Keep them for the day staging returns.
- Other.

Your choice: a. The lead deletes and revokes once production has deployed from CI.

#### 93. What the first production deploy still needs

OPS-002 (deploy definitions) is written and tested locally and deployed nothing. The details are in [knowledge/deploy.md](knowledge/deploy.md). Besides the Neon API key of decision 88 (credentials that the production deploy needs), the first deploy needs three things from you. PostGIS was checked on Neon Postgres 18 on a throwaway branch on 2026-11-13 and works, so the Neon project stays.

- **A. Do all three with the lead in the first deploy session (recommended).** You create an R2 S3 access key limited to the bucket `parfocal-dev` with object read and write for the API. The lead adds `https://app.parfocal.eu` to that bucket's CORS origins in the dev OpenTofu root, an in-place change checked with `tofu plan`. Email, error reports and analytics start switched off through `EMAIL_BACKEND`, `ERROR_BACKEND` and `ANALYTICS_BACKEND` overrides until Resend, Sentry and PostHog keys exist.
- B. The same, but with real Resend, Sentry and PostHog keys from the first deploy.
- C. Wait with the first deploy until staging returns in OPS-014 (bring back staging).
- Other.

Your choice: a

#### 94. How the first production deploy gets past the environment rules

Bootstrap ran on 2026-11-13 and the secrets are in place. The first `Deploy` run was refused before it started, because the GitHub environment `production` only deploys from tags matching `v*` and needs your approval click. No `v*` tag exists yet. ADR 0014 (Conventional Commits and releases cut locally with git-cliff) makes a release a deliberate step whose first version is `v0.1.0`, and pushing the tag publishes a public GitHub release with a changelog.

- **A. Cut `v0.1.0` with `pnpm release`, push it, start `Deploy` on that tag, and you click Approve in GitHub Actions (recommended).** It keeps the rule that only tagged, approved code reaches production. Cost $0.
- B. Add `main` to the environment's allowed branches, so `Deploy` runs from `main` and still waits for your approval. A GitHub settings change.
- Other.

Your choice: a

#### 95. The Zitadel login service user for the app's own sign-up and sign-in

IAM-027 (real sign-up and sign-in from the app's own screens) is built and tested against a faked Zitadel, as [ADR 0294](adr/0294-native-sign-up-and-sign-in-through-zitadel-session-api.md) (native sign-up and sign-in through Zitadel's session API) describes. Until the API has a login token it keeps sending people to the hosted Zitadel login, so nothing changes in production yet. Turning it on is a production write that creates a credential, so it waits for you.

- **A. You and the lead do it in one session (recommended).** In the Zitadel console you create a machine user named `parfocal-login`, give it the instance role `IAM_LOGIN_CLIENT` and create a personal access token for it. The lead then adds `ZITADEL_LOGIN_CLIENT_ID` (the machine user's id) and `ZITADEL_LOGIN_TOKEN` (the token) to the Modal secret of the API in environment `main`, and optionally `ZITADEL_ORGANIZATION_ID` so new people land in one organisation. In the same session the lead switches the email code generator to digits only, checks the password complexity policy against the app's hint text, checks that Zitadel's own mail sends the code, and tries one real sign-up with a throwaway address. Cost $0.
- B. Keep the hosted login for now and leave IAM-027 in review.
- Other.

Your choice: a

#### 155. Which extra settings the Display tab gets

PROTO-031 (every Settings row draws and previews what it really does) added the Motion row (normal, slower for presenting, reduced), the only Display setting an ADR promised. Three more are common in viewers but no ADR or mock promises them.

- **A. None for now (recommended).** Keep the Display tab as it is and add any of these when a user asks.
- **B. Text size.** Small, default and large, stored per device.
- **C. A colour-blind-safe palette for class colours.** One switch that swaps the class colours for a palette safe for the common colour vision types.
- **D. Switch on Czech.** The Czech locale exists but is disabled in the language picker.

Your choice (one or more letters): we had many ideas in mock add them if they make sense, like changing opacity etc

#### 156. What the Best model does for one-click outlines

PROTO-036 (one-click annotation has its model picker) shows two rows, Best and Good, as ADR 0202 (the v1 model line-up per tier) lists. For a click on a nucleus both run PathoSAM ViT-B today, Best on the server and Good in the browser, so they give the same outline.

- **A. Keep both on ViT-B for now (recommended).** Best differs only in where it runs. No new cost.
- **B. Give Best PathoSAM ViT-L on the server.** Better outlines on hard nuclei, a GPU call on Modal per click session within the $30 budget, and a new export task.

Your choice: B

#### 157. Five display defaults that ADR 0132 leaves open

PROTO-045 (the viewer's Display tab has the mock's preset and groups) built these defaults, because ADR 0132 (display settings, presets and task locks, Proposed) does not settle them. Each can change later without data loss.

- **A. Keep all five (recommended).** The Fade, Mark unsure, Bands switch stays, below the groups. The task's own result set is left out of the result set list, since the review draws it already. A task lock on other result sets disables their rows and says why. Turning ID labels off also hides the region tags. Colour by decision recolours the review outlines.
- **B. Change some.** Name which ones and how.

Your choice: a

#### 158. Whether guided check moves on at the key press or at the server's answer

In guided check, the next object appears when the server confirms the decision. On a busy CI runner that round trip puts the next object test near its 126 ms budget (ADR 0353, main path budgets are a p95 after a warm up). The guard that a fast second key never touches another object depends on waiting.

- **A. Keep waiting for the server's answer (recommended).** Safe by design, a few tens of ms slower, and the budget test can stay near its limit on busy runners.
- **B. Move on at the key press and roll back if the save fails.** Feels instant, needs a new task to keep the fast second key guard and to undo a failed save on screen.

Your choice:  a

## Answers of 2026-11-18

- Decision 138 (tile sharing when a lab model runs on a clinical project), option A. Connecting a lab model to a clinical project asks the project owner to confirm once that tiles go to the named server, and the confirmation is audited. Already built as JOBS-008 (confirm tile sharing before a lab model joins a clinical project) on 2026-11-17 under ADR 0370, where the model may be added but cannot run until the owner confirms.
- Decision 140 (moving production to Europe) is done under option A without the warm container. Two cleanups wait for you: delete the old US Neon project `soft-pine-86468744` (`neonctl projects delete soft-pine-86468744`), and later say whether to empty the old bucket `parfocal-dev`.
- Decision 141 (how fast a person turned off in the customer's directory loses access), option A. Access lasts up to the token lifetime, revisited before the first customer with SCIM. No work.
- Decision 142 (where a workspace's storage capacity comes from), option A with 1 TB. Capacity is a constant in code, 1 TB per workspace for now.
- Decision 143 (which tasks the "Assigned by me" tab lists), option A. The tab lists tasks in projects you own, like Team.
- Decision 144 (where the live viewer's save, live changes and conflict notices go), option A, which PROTO-023 already built. On your word, Fable reviews the placement for the best version and an agent builds what it advises.
- Decision 145 (a warm API container), option A. `min_containers` stays 0 and the API may scale to zero, with 2 to 6 s on the first call after idle.
- Decision 146 (PathoSAM ViT-L for the Best tier), option A. ViT-B stays everywhere.
- Decision 147 (how an agent checks the viewer typing tool), option B. The post-deploy browser smoke types one outline as the smoke account. You also asked for a way for agents to use a seeded account on app.parfocal.eu without typing a password, since the app is dev and is reseeded, so an agent designs that with an ADR.
- Decision 148 (where the UI visual baselines live), option B. The baselines go to R2 `parfocal-dev` under `fixtures/ui-visual/`, and CI fetches them with the read-only key of decision 132.

- Decision 139 (whether a one-factor member can switch out of a workspace that requires a second factor), option A. They set up a factor or log out, as IAM-025 (second factor at sign-in) already does. No work.
- Decision 149 (when to switch on observability export), option A. OPS-006 (observability stack) stays on hold and nothing is signed up until you unpause observability.
- Decision 150 (whether merging to main deploys production), on hold with option A. Releases stay tagged and approved, and SKEL-009 (CI deploys main to production) is on hold.
- Decision 151 (the foundation model for the tumor probe), Midnight from kaiko.ai instead of H-optimus-0. It is MIT licensed and needs no Hugging Face form or token, so decision 125 (gated foundation models) is replaced. Later the same day you said nothing is trained in this project, so AITUM-014 (a foundation model probe for the tumor map) is dropped, the tumor map stays on the MONAI ResNet18, and decision 136 (a linear probe counts as allowed training) no longer applies.
- Decision 152 (recovery objectives and backups), other. Database backups are on hold, so OPS-008 (backups and disaster recovery) and SEC-014 (backups and restore testing) go on hold and production relies on Neon's 6 hours of history until you reopen it.
- Decision 153 (the seeded test account for agents on the dev app), option A. Done on 2026-11-18. The Zitadel user `agent-walk@parfocal.eu` exists, `~/.config/parfocal/agent-account.env` holds its password with mode 600, the repository variable `SEED_AGENT_EMAILS` is set, and `scripts/agent_session.py` signs it in. It has no workspace yet, so it gets its seats with the next reseed, step 1 of "What you need to do next".
- Decision 154 (whether the EU GPU price counts against the $5 hourly cap), other. What matters is staying under $30 a month on Modal, which the Modal usage limit of $30 already enforces as a hard cap. The $5 hourly guard stays a base-price guard. No work.

## Answers of 2026-11-16

- Decision 105 (older Ventana archives with several scan areas), option A. The refusal stays with its own message, and area placement waits for the DP 200 and DP 600 join direction.
- Decision 106 (who reads the sealed clinical note), option A. Everyone who can see the case, as built in CASES-026 (encrypted clinical note per case).
- Decision 107 (model files for the browser parity test), option A. An agent publishes the PathoSAM browser files to R2 once, about 450 MB, and adds a WebAssembly-only CI job that reads them with the read-only key of decision 132.
- Decision 108 (experts on an annotate task running a model), option A. It stays with the project's "run models" right, as built.
- Decision 109 (which Cloudflare token `.env` holds), Other. One token is enough, so `.env` keeps today's token and the SEC-031 guard (hard stops for destructive agent actions) is the protection.
- Decision 110 (a smoke account for the deploy check), option A. The view-only smoke account is made in the deploy session, since deploys are paused by decision 96.
- Decision 111 (ingest and pre-read SLO targets), option A. 10 minutes and 60 minutes stay, revisited after a month of real data.
- Decision 112 (a slide for the viewer under make dev), option A. FOUND-040 (the edge Worker and the dev bucket under make dev) seeds the CAMELYON16 samples already in `parfocal-dev/fixtures/`, so no new upload is needed.
- Decision 113 (how often the alert cycle runs), Other. Observability is paused, so nothing is scheduled. OPS-006 (observability stack) and OPS-007 (alerting and on-call) are on hold, built and tested with fakes.
- Decision 114 (where the restore check puts the dump), option A. The GitHub runner stays while production holds only your test data.
- Decision 115 (how long the bucket lock keeps tenant objects), option A. 7 days, applied before the first real user.
- Decision 116 (which Zitadel the provisioning drill uses), option A. A throwaway local Zitadel, as built.
- Decision 117 (the server encoder), option A. Full precision PathoSAM ViT-B on a T4, as built.
- Decision 118 (best quality for the auto region tool), Other. Any quality is allowed, so AISEG-022 (best quality for the auto region tool) lets the outline tier setting choose best quality for the auto layer too.
- Decision 119 (HSTS preload), option A. Preload stays off until the first real user.
- Decision 120 (a Neon read replica), option A. Wait for slow reporting queries.
- Decision 121 (SSO role conflict), option A. Researcher wins, as built.
- Decision 122 (previews per pull request), option A. Previews stay off, and OPS-003 (environments) is ticked.
- Decision 123 (newer nucleus models), option A with your note. AINUC-015 (score newer nucleus models on the Mac) checks each file size and peak RAM before a full run, keeps a run under about 8 GB, and aims for the best model rather than the fastest.
- Decision 124 (a load workflow token), option A. An agent mints a read-only service token in your test workspace when deploys resume, and you add it with two slide ids.
- Decision 125 (gated foundation models), option A. When you have a minute, accept the terms at `huggingface.co/bioptimus/H-optimus-0`, make a read token at `huggingface.co/settings/tokens`, and put it in `.env` as `HF_TOKEN`. AITUM-014 (a foundation model probe for the tumor map) then runs, after decision 136 below.
- Decision 126 (embedder capacity), option A. One container, and AIP-007 (interactive priority gate) is ticked.
- Decision 127 (the tumor map FROC range), option A. AITUM-001 (tumor map job) is ticked.
- Decision 128 (the tumor area size range), option A. 0.90 to 1.15 stays until a wider run.
- Decision 129 (who may map a view), option B with your note that everyone gets all AI tools. AITUM-013 (anyone who can read a slide maps a view) opens the route and counts GPU seconds per person. Decision 108 above still keeps whole-slide runs on annotate tasks to the "run models" right, as you chose there.
- Decision 130 (a typed fixture run for "find more like these"), option B. AISEG-023 (find more like these on typed PanNuke nuclei) measures it.
- Decision 131 (CryoNuSeg and Lizard), option A. When you have a minute, sign in to Kaggle and download the two zips into the paths listed under "The review column" below.
- Decision 132 (the read-only fixtures key), option A. At your request the lead added "Account API Tokens Write" to `parfocal-tofu`, applied only the token `parfocal-fixtures-read` (1 added, 0 changed, 0 destroyed), put it in `.env`, and proved it lists `parfocal-dev` and is refused a write. INGEST-029 (shared test slides bucket) is ticked.
- Decision 133 (a small SAM fine-tune), option A with your note. Nothing is trained or fine-tuned in the thesis.
- Decision 134 (InstanSeg as the auto tool without WebGPU), option A.
- Decision 135 (the nucleus job under one hour), Other. Time is not a target, quality and use of the Modal GPUs come first. AINUC-011 (throughput target) is ticked on the measured 2.56 hours on one L4.
- Decision 136 (whether a linear probe on frozen foundation model features counts as training), option A. AITUM-014 (a foundation model probe for the tumor map) may fit a linear probe on frozen H-optimus-0 features.
- Decision 137 (how production gets past the migration squash), asked in chat on 2026-11-16 and answered "Recreate the database". Production was at revision 0110 from v0.2.0, and FOUND-035 (squash the migrations into one baseline) replaced that chain with a baseline at 0115, so the next deploy could not migrate it. The database `neondb` is dropped and recreated under ADR 0293 (production only until the first real user), the next tag is deployed onto the empty database and the "Reset production" workflow seeds it. The owner's test data in production is lost.

## Answers of 2026-11-14

- Decision 96 (turning on deploys from `main`), option B. Nothing deploys for now, because the app should be more ready for production first. OPS-005 (continuous deployment) stays in review, and the deploy session of decisions 93 (what the first production deploy still needs), 94 (how the first deploy gets past the environment rules) and 95 (the Zitadel login service user) waits until you say the app is ready. `knowledge/agent-workflow.md` now puts tasks that close epics and milestones first instead of the production slice.
- Decision 97 (a deleted AI object counts as checked before submit), option A. An agent is changing the submit gate of TASK-008 (submit a slide review) so a deleted AI object no longer blocks the submit, while a skipped one still does.
- Decision 98 (a blinded task hides "Share my view"), option A. An agent is hiding sharing, following and the shared cursor while the reader is blinded on that slide.
- Decision 99 (a person in compare can send their own cursor), option B. The same agent adds "Share my cursor" to the compare toolbar right after decision 98.
- Decision 100 (VIEW-036, the renderer interface, ticked now), option A. VIEW-036 is ticked, and the Done lines of VIEW-037 (deck.gl 9.4 WebGPU route) and VIEW-038 (custom WebGPU engine route) now ask for the same goldens Viv passes, through the renderer interface.
- Decision 101 (refusing a BIF with no frame stitching), option A with your question. Fable advised keying the refusal on "overlap unknown" rather than "no stitching", so a BIF that genuinely has no overlap still opens as an exact grid, as OpenSlide does. An agent is checking OpenSlide's Ventana driver and the fixtures and makes ingest and the viewer share one rule.
- Decision 102 (who sees a cursor shared from compare), option A. Kept as built, everyone on the live slide who is not blinded.
- Decision 103 (the animated loader), option A. An agent is making Reticle the one loader and removing the other four proposals.
- Decision 104 (how close a converted JPEG 2000 slide stays to its source), option A. Fable agreed lossless is right for slides that must look correct, and added two things: the INGEST-009 check (seams and correctness) becomes exact equality for converted slides, and each pyramid level comes from the source's own level where it has one, not from a fresh downsample. The storage size is measured in a result file.
- Review checklist. TILES-003 (same-origin data path), VIEW-044 (prefetch where the view is heading) and MEAS-000 (research check for measurements) are ticked. For MEAS-000 Fable agreed AJCC and ICCR are enough, since CAP follows the AJCC pN categories, and ADR 0298 already scopes the categories to breast. The CAP check stays a TODO in that ADR. I18N-001 (string externalisation) is ticked as the setup slice, and yes, everything gets converted after it: I18N-004 (viewer, review and annotate screens) and I18N-005 (the remaining screens, then the baseline list is deleted) do that.

## Answers of 2026-11-13

| Answer | What changed |
|---|---|
| 81a, production first | You first chose staging before more features. Later on 2026-11-13 you cut staging, so production is the only cloud environment until the first real user ([ADR 0293](adr/0293-production-only-until-the-first-real-user.md), production only until the first real user). The production slice heads the picking order in `docs/README.md` and `knowledge/agent-workflow.md`: OPS-002 (deploy definitions), SKEL-001 (production environment exists), OPS-005 (continuous deployment) and SKEL-009 (CI deploys main to production). No other new task starts until the real end-to-end specs pass on production. OPS-014 (bring back staging before the first real user) holds the trigger |
| 82a, thesis claims | The thesis claims only measured results and public dataset ground truth, and `project/agent-stand-in-records.md` says so |
| 83b, no date | No milestone is gated on a date. The roadmap notes the hand-in around April or May 2027 |
| 84a, workspace mail domain | IAM-026 (a workspace on a shared mail domain is not open to strangers) builds it: a new workspace saves no domain and an admin turns joining by domain on |
| 85a, presence when blinded | SEC-040 (presence in a blinded task) builds it: a reviewer who has not submitted neither receives presence nor is announced |
| 87b, old state file | Deleted on 2026-11-13 after checking the four new state files exist |
| 89a, wildcard DNS | The record `*.parfocal.eu` (A to the old Endora host) was deleted on 2026-11-13. The apex, `www`, mail and TXT records stay |
| 90, Neon region | Your note said keep it near Modal. Modal's base plan has no region pin and runs in US East by default, and ADR 0003 (pilot platform architecture) puts Neon next to Modal, so the project stays in `aws-us-east-1`. PostGIS 3.6.4 worked on Neon Postgres 18.7 on a throwaway branch on 2026-11-13, so the project stays and local development and CI move to Postgres 18 in OPS-002 (deploy definitions). Regions get pinned to the EU at the first tenant with real patient data, as ADR 0003 says |
| 92b, buckets | `parfocal-staging` was deleted on 2026-11-13 and taken out of the `staging` root's state, so that root would create it again when OPS-014 (bring back staging) runs. `parfocal-prod` stays empty for when production gets its own bucket |
| 88a, deploy credentials | Done on 2026-11-13. The GitHub environment `production` holds `CLOUDFLARE_API_TOKEN` (with R2 read), `MODAL_TOKEN_ID`, `MODAL_TOKEN_SECRET`, `NEON_API_KEY` (scoped to project `parfocal`) and `ZITADEL_SA_JSON`, and the variables `CLOUDFLARE_ACCOUNT_ID`, `ZITADEL_ORG_ID` and `NEON_PROJECT_ID` |
| 86a, database test speed | TEST-027 (database tests in parallel) is ticked at 15 to 18 minutes |

## Answers of 2026-11-09

| Answer | What changed |
|---|---|
| 72a, search text out of the URL | HOME-012 (search text out of the page URL) moves the typed text into page state. Sharing a search waits for saved searches with ids |
| 73a, 74a and 75a | Kept as built. Anyone signed in may create one workspace, the wheel zoom check measures main-thread task time in CI with frame time as a manual budget, and a matching email domain joins at once by default |
| 76a, guided check keys | Kept as built. Fix, delete, skip and start are already rebindable in Settings, Shortcuts, so each person can move them |
| 77a, compare offset | CMP-008 (keep an aligned compare offset per slide pair) saves it as a private setting per pair |
| 78a, slide threads when blinded | COLLAB-020 (slide threads stay hidden during a blinded review) hides them until the reviewer submits |
| 79a, two workspaces on one domain | Kept as built. Setup offers every matching workspace |
| 80a, owner blind too | Kept as the default. COLLAB-021 (turn blind first off on a running annotate task) lets the owner switch it off at any time |

## Answers of 2026-11-08

| Answer | What changed |
|---|---|
| 64a, 65a, 67a, 69a and 70a | Kept as built. Researchers and admins read the workspace security contact, a de-identified workspace falls back to its owners, the ruler and arrow have no draw from centre, a node is the slide's block else the slide, and a signed evaluation keeps its signed checksum with the changes flagged |
| 66b, search text in the URL | Kept in the URL as you chose. The industry check is decision 72 below |
| 68b, pins in the select tool | ANN-037 (comment pins in the select tool) builds it, with a confirmation that names how many threads a delete removes |
| 71a, duplicate in a link import | INGEST-031 (skipped status for a duplicate in a link import) builds the neutral "Skipped, already in this project" status |

## Answers of 2026-11-04

| Answer | What changed |
|---|---|
| 31b, threads on any slide | A thread can live on any slide with the task optional, and the sign-off rule stays. The record [threads on any slide with an optional task](adr/0230-threads-on-any-slide-with-an-optional-task.md) replaces that part of ADR 0152 (threads on task slides), and COLLAB-015 (threads on any slide) builds it |
| 32a, support address | `support@parfocal.eu` stays. OPS-013 (email routing for support and security) routes it and `security@parfocal.eu` to your inbox with Cloudflare Email Routing. You only click Cloudflare's verification email once |
| 34, legal facts | Postponed with generic defaults in `docs/compliance/`: you as the entity with a TODO for the address, no DPO yet, 30 days for unaccepted invitations and ended sessions, 90 days for read notifications, 1 year for operator records, analytics without device storage need no consent (ADR 0171), and no clinical use claimed, so no medical device assessment. SEC-030 (legal review of the GDPR documents before the first real tenant) waits for you. SEC-021 (GDPR documentation) can now be ticked |
| 33a, 35a, 45a, 47a and c | ADR 0164 (BIF frames placed like OpenSlide) was already accepted. ADR 0173 (Lingui), ADR 0197 (annotate key map and geometry libraries) and ADR 0202 (v1 model line-up) are accepted. AIP-002 (model registry) records licences and blocks nothing while STACK-031 (licence policy) is on hold |
| 36b, slide camera | A slide's camera is remembered on the device across visits, in `localStorage` keyed by user and slide. The record [a slide's camera remembered on the device across visits](adr/0229-slide-camera-remembered-per-device.md) replaces that part of ADR 0176 (case view state model), and CASE-017 (remember a slide's camera across visits) builds it |
| 38, all yes | ADR 0185 (smart minimap) is accepted. G then n starts travel from any visible mode (NAV-006), guided review uses the smart minimap (GUIDE-002), and NAV-007 picks the missing weights |
| 40a, clinical note | CASES-026 (encrypted clinical note per case) stores it sealed with a migration, a security review and no PHI in logs |
| 41a, POC doc 34 | Checked. Every lab-tagged leaf has a home in the drawer, and ADR 0189 (developer drawer) is accepted with the comparison table. LAB-000 (lab research check) can be ticked |
| 42, incident response | Standard defaults: 24 hours to tell workspaces, 72 hours to the authority, you as incident lead and privacy contact, `security@parfocal.eu` as the contact. An agent ran the tabletop on paper and recorded it. ADR 0186 (incident response) is accepted and SEC-018 (incident response runbook) can be ticked. TODO for you: a private place for full breach records |
| 44c, pathologist check | An agent reviewed the zone names and type hints as your pathologist and recorded it in ADR 0194 (confidence display rules). "Models disagree" and "Possibly not cells" replace the old zone names, and the Immune hint now names neutrophils and eosinophils. REVIEW-018 and REVIEW-019 carry the wording |
| 46a, 48a and your note on keys | ⇧N and ⇧F stay, and CMD-006 (rebinding UI) now names every key, including the Annotate keys, Add a note, zoom to selection and view history |
| 49a, manual lock | SHELL-014 (lock the screen from the account menu) builds it after IAM-021 |
| 61b, flow page density | DS-038 (flow page density token) adds 20 px comfortable and 14 px compact |

Every other answer kept what was built: 37a (darker primary hover), 39a (Alt+Left and Alt+Right for view history), 43a (record number visible in initials mode), 50a (class keys 1 to 9) and 60a (no Model warnings block when there are none).

## Older notes, no decision needed

- Follow-ups from the parallel backend tasks of 2026-11-02, not questions. OBJ-003 (split, merge and added objects) splits and merges only regions, not cells, takes the merged outline from the client and does not yet refuse a decision that retypes a retired object. AIP-011 (job progress streaming) leaves the tier empty until AIP-003 (tiers Best, Good, Fast), and time a stage waits inside a running step still counts toward its throughput. COLLAB-001 (realtime infrastructure) tested the rooms with a fake Durable Object, so the WebSocket upgrade is untested until a Workers test pool or staging runs it. RSET-005 (import checks and fixes) leaves heatmap storage, the share on tissue for each guess, a cleanup of uploads left waiting in quarantine and a clean refusal of an unreadable `.png` heatmap. CASES-024 does not yet replace a duplicate slide while keeping its reviews.
- The local stack now has a MinIO `storage` service on port 9000. Run `pnpm db:up` once after pulling. Nothing creates the local bucket `parfocal-local` yet, so `pnpm api:dev` fails its first upload until it exists. The command is in `docs/knowledge/uploads.md`.
- The migration chain on `main` is `0039` (admin rights), `0040` (review order), `0041` (inbox mutes), `0042` (first reads), `0043` (muted notifications), `0044` (study templates), `0045` (uploads), `0046` (model runs), `0047` (slide ingest) from INGEST-017 (publish step and slide status), and `0048` (result uploads) from RSET-004 (pairing results with slides), and `0049` (job tries) from AIP-018 (claim cap for failing jobs).
- Migration `0044` (study templates) imports the built-in template content from `parfocal_api.study_templates`, so replaying it later seeds whatever the content is then. TODO: freeze the seed data inside the migration before the first production database.
- The upload spike broke one browser test on `main` because the latency proxy gained an upload byte counter. It was fixed the same hour.
