# Decisions waiting for the owner

Last updated: 2026-11-30

This file holds only what is open. Everything you have answered is in [decisions-answered.md](decisions-answered.md), newest first.

To answer a question, write your letter after "Your choice:", or leave it empty to take the recommended option.

## Your steps today

- **Approve or cancel the load test run** (TEST-010, load test tooling). GitHub Actions run 45503594810 from v0.51.0 waits for your approval in the production environment. It runs the API and tile scenarios at 2 users for 60 s with a read-only token, about 0.002 dollars. Recommended: approve it, in GitHub, Actions, that run, Review deployments.
- **Delete the empty lifecycle drill bucket**. OPS-009 (storage lifecycle and cost controls) is ticked and waits for nothing, but the bucket is still there. You said yes on 2026-11-26. An agent deleted its two test objects, but the hook against destructive agent actions refuses bucket deletes, so run this yourself from `apps/edge`: `pnpm exec wrangler r2 bucket delete parfocal-drill-lifecycle --jurisdiction eu`. It is free, cannot be undone, and an empty bucket costs nothing meanwhile.
- **Make an R2 key for the study backup** (EXP-022, study recordings backed up to R2). In the Cloudflare dashboard, R2, Manage API tokens, create a token with Object Read and Write on the bucket `parfocal-prod` only, then put `STUDY_BACKUP_ACCESS_KEY_ID`, `STUDY_BACKUP_SECRET_ACCESS_KEY`, `STUDY_BACKUP_BUCKET=parfocal-prod` and `STUDY_BACKUP_ENDPOINT=https://<account>.r2.cloudflarestorage.com` in the Modal secret `parfocal-api-keys` (not `parfocal-api-config`, which bootstrap rewrites). It costs nothing until a backup writes, then a few cents a month, and must leave `parfocal-dev-eu` and its key alone. An agent then runs the first backup and logs its size.

## Later

- **Production for the first real user.** Say when, and the lead books the deploy session.

## Open questions

### 186. Whether a slide that states no usable scale borrows one from a twin slide with the same pixels

PROTO-221 (a slide with no stated scale gets one before the typer and Smart select assume 0.25) now reads the scale from the objective power or the TIFF resolution tag and names the source on screen. CMU-1.tiff carries neither: its resolution tag says 10 pixels per centimetre, a placeholder meaning 1000 µm per pixel, so it stays "assumed" at 0.25, while the same scan as CMU-1.svs states about 0.499. On the deployed walk the typer's foreground share on CMU-1.tiff was 0.03 to 0.04 against 0.55 to 0.85 on a scaled slide, so its types there are doubtful.

- **A. Keep it assumed and labelled**, as built. The typer toast and the Smart select chip say the scale is assumed, nothing guesses further, and the task's deployed check reads the label instead of a better foreground share.
- B. Borrow the scale from a slide in the same workspace with the same width, height and pixels, stated as the source, so CMU-1.tiff types like CMU-1.svs. It adds a pixel comparison at ingest and can pick the wrong twin if two scans share dimensions.
- Other.

Your choice:

### 189. What the Slides step of a new task picks when it opens from the project page

You asked on 2026-11-30 to pick only particular slides for a review task. PROTO-241 (the Slides step picks single slides) adds per-slide rows, search, Select all and Clear, and PROTO-242 (the Slides tab selects slides and starts a task with them) adds selection on the Slides tab. Fable advised on both. What remains is what the form picks at first.

- **A. Every slide with results, as today**, now easy to narrow with Clear. Reviewing everything is the common case.
- B. Nothing, so you pick each slide on purpose.
- C. Only slides not yet in any review task.
- Other.

Your choice:

### 192. What the Team page is for, now that projects and My work list the same tasks

You asked on 2026-12-02 why Team exists beside the project's Review tasks tab. Today three screens list review tasks with each reviewer's progress. The project tab shows one project's tasks. My work's "Assigned by me" tab shows the tasks you sent across all projects, with reassign, due date and add reviewer. Team shows every open and done task across projects with nudge and reassign, and since PROTO-256 (the Task timing and Dataset pages have entry points in the app) a Timing tab.

- **A. Make Team about people, not tasks.** One row per person with their open slides across all tasks, who is behind, nudge and reassign from there, plus the Timing tab. The per-task lists stay in the project tab and "Assigned by me".
- B. Remove Team. Its Done list and nudges move into "Assigned by me", and Timing moves to Admin.
- C. Keep Team as it is, as the one place to see every task across projects.
- Other.

Your choice:

## The review column, what each task waits for

Last checked 2026-11-28, against `python3 scripts/board.py brief`.

Waits for you:

- TEST-010 (load test tooling). Approve the load test run in your steps above, which still waits. Then an agent logs the numbers.
- EXP-022 (study recordings backed up to R2). The R2 key in your steps above, then an agent runs the first backup.
- VIEW-021 (wheel, trackpad and pinch) and DEV-013 (two-finger click and Safari pinch). Record input traces on your trackpad at `/spikes/input-traces` in the local dev app, about two minutes.
- VIEW-052 (hidden tab check in headed Chrome). Keep the Mac unlocked and awake for about five minutes while an agent runs the check.

Waits for an agent, nothing from you:

- TEST-056 (a walkthrough artifact of the whole deployed app), which walks each release.
- PROTO-168 (a queued whole slide run starts within its promised time). It waits for a deployed check of OPS-042 (GPU pools take any GPU big enough in any region), which is built.
- PROTO-171 (the downloaded report PDF matches the on-screen report), PROTO-184 (drawn objects in a layers tree), PROTO-197 (object opacity follows the person), PROTO-198 (comments on cells and AI objects in the plain viewer) and PROTO-199 (the top bar's progress ring on narrow windows). Each waits for a deployed check.
- IAM-027 (real sign-up and sign-in), INGEST-033 (uploaded MIRAX and DICOM zips), OPS-036 (view maps and tumor maps open a seeded slide), ONB-012 (the sample is a short review) and ONB-013 (setup's Done step after a skipped workspace), and EXP-023 (a study only role for a remote participant). Each waits for a deployed check.

On hold by your answers: OPS-005 (continuous deployment) and SKEL-009 (CI deploys main) by decision 150, OPS-006 (observability) and OPS-007 (alerting) by decision 149, OPS-008 (backups) and SEC-014 (backup restore tests) by decision 152, OPS-014 (production for the first real user) and PILOT-004 (pilot data onboarding) until you have a real pilot sample.
