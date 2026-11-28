# Decisions waiting for the owner

Last updated: 2026-11-28

This file holds only what is open. Everything you have answered is in [decisions-answered.md](decisions-answered.md), newest first.

To answer a question, write your letter after "Your choice:", or leave it empty to take the recommended option.

## Your steps today

- **Approve or cancel the load test run** (TEST-010, load test tooling). GitHub Actions run 45503594810 from v0.51.0 waits for your approval in the production environment. It runs the API and tile scenarios at 2 users for 60 s with a read-only token, about 0.002 dollars. Recommended: approve it, in GitHub, Actions, that run, Review deployments.
- **Delete the empty lifecycle drill bucket**. OPS-009 (storage lifecycle and cost controls) is ticked and waits for nothing, but the bucket is still there. You said yes on 2026-11-26. An agent deleted its two test objects, but the hook against destructive agent actions refuses bucket deletes, so run this yourself from `apps/edge`: `pnpm exec wrangler r2 bucket delete parfocal-drill-lifecycle --jurisdiction eu`. It is free, cannot be undone, and an empty bucket costs nothing meanwhile.
- **Make an R2 key for the study backup** (EXP-022, study recordings backed up to R2). In the Cloudflare dashboard, R2, Manage API tokens, create a token with Object Read and Write on the bucket `parfocal-prod` only, then put `STUDY_BACKUP_ACCESS_KEY_ID`, `STUDY_BACKUP_SECRET_ACCESS_KEY`, `STUDY_BACKUP_BUCKET=parfocal-prod` and `STUDY_BACKUP_ENDPOINT=https://<account>.r2.cloudflarestorage.com` in the Modal secret `parfocal-api-keys` (not `parfocal-api-config`, which bootstrap rewrites). It costs nothing until a backup writes, then a few cents a month, and must leave `parfocal-dev-eu` and its key alone. An agent then runs the first backup and logs its size.

## Later

- **Production for the first real user.** Say when, and the lead books the deploy session.

## Open questions

### 187. What to do with the overview map marker that sat in the wrong corner

PROTO-129 (the overview map marker follows the camera on every slide) still does not reproduce. On 2026-11-28 an agent tried the Viv route at 1512 by 982 and 1440 by 900, with the map in its corner and moved, a deep link with object=T1+ and wheel zoom, and the marker sat exactly on the camera centre every time. Earlier tries on the engine route at four window sizes found the same.

- **A. Send the facts and an agent tries once more**: the exact address from the browser bar, your window size, and a screenshot showing the map. Write them after "Your choice:".
- B. Close PROTO-129 as not reproducible, and reopen it if you see it again.
- Other.

Your choice:

### 186. Whether a slide that states no usable scale borrows one from a twin slide with the same pixels

PROTO-221 (a slide with no stated scale gets one before the typer and Smart select assume 0.25) now reads the scale from the objective power or the TIFF resolution tag and names the source on screen. CMU-1.tiff carries neither: its resolution tag says 10 pixels per centimetre, a placeholder meaning 1000 µm per pixel, so it stays "assumed" at 0.25, while the same scan as CMU-1.svs states about 0.499. On the deployed walk the typer's foreground share on CMU-1.tiff was 0.03 to 0.04 against 0.55 to 0.85 on a scaled slide, so its types there are doubtful.

- **A. Keep it assumed and labelled**, as built. The typer toast and the Smart select chip say the scale is assumed, nothing guesses further, and the task's deployed check reads the label instead of a better foreground share.
- B. Borrow the scale from a slide in the same workspace with the same width, height and pixels, stated as the source, so CMU-1.tiff types like CMU-1.svs. It adds a pixel comparison at ingest and can pick the wrong twin if two scans share dimensions.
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
