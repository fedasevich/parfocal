# Decisions waiting for the owner

Last updated: 2026-12-15

This file holds only what is open. Everything you have answered is in [decisions-answered.md](decisions-answered.md), newest first.

To answer a question, write your letter after "Your choice:", or leave it empty to take the recommended option.

## Your steps today

- **Delete the empty lifecycle drill bucket**. OPS-009 (storage lifecycle and cost controls) is ticked and waits for nothing, but the bucket is still there. You said yes on 2026-11-26. An agent deleted its two test objects, but the hook against destructive agent actions refuses bucket deletes, so run this yourself from `apps/edge`: `pnpm exec wrangler r2 bucket delete parfocal-drill-lifecycle --jurisdiction eu`. It is free, cannot be undone, and an empty bucket costs nothing meanwhile.
- **Make an R2 key for the study backup** (EXP-022, study recordings backed up to R2). In the Cloudflare dashboard, R2, Manage API tokens, create a token with Object Read and Write on the bucket `parfocal-prod` only, then put `STUDY_BACKUP_ACCESS_KEY_ID`, `STUDY_BACKUP_SECRET_ACCESS_KEY`, `STUDY_BACKUP_BUCKET=parfocal-prod` and `STUDY_BACKUP_ENDPOINT=https://<account>.r2.cloudflarestorage.com` in the Modal secret `parfocal-api-keys` (not `parfocal-api-config`, which bootstrap rewrites). It costs nothing until a backup writes, then a few cents a month, and must leave `parfocal-dev-eu` and its key alone. An agent then runs the first backup and logs its size.


## Later

- **Production for the first real user.** Say when, and the lead books the deploy session.

## Open questions

- **AI runs page, three choices to confirm** (PILOT-059, the page that lists every AI run). Each is built with the recommended option, so an empty answer keeps it.
  1. A run whose GPU was never recorded, such as view embeddings today, shows a blank cost. A: keep it blank (recommended, honest). B: price it at the L4 rate and mark it as an estimate. Your choice:
  2. Tumor maps and view embeddings have no launch of their own, so the page groups them per project per day. A: per project per day (recommended). B: one row per slide. C: per project per hour. Your choice:
  3. The run drawer's Activity list is built from the run times (started, each failed slide, finished), not from the audit log, so it does not name who pressed Retry or Cancel. A: keep run times (recommended, cheap). B: read the audit events too, which names who retried or canceled. Your choice:

- **Neon database size** (PILOT-091, the 500 errors when signing off). On 2026-12-18 the production database ran out of memory at its fixed 0.25 compute unit and answered 500 for about a minute. The fix caps the API at 32 database connections, which may make page loads wait a little under load. A: keep 0.25 and the cap (recommended, $0). B: let Neon autoscale from 0.25 to 1 compute unit, which stays on the free plan but spends its 100 compute hours a month up to four times faster when busy. Your choice: autoscale from 0.25 to 1 compute unit and still suspend after 5 idle minutes (owner, 2026-12-20, applied the same day).

## The review column, what each task waits for

Last checked 2026-11-28, against `python3 scripts/board.py brief`.

Waits for you:

- EXP-022 (study recordings backed up to R2). The R2 key in your steps above, then an agent runs the first backup.
- VIEW-021 (wheel, trackpad and pinch) and DEV-013 (two-finger click and Safari pinch). Record input traces on your trackpad at `/spikes/input-traces` in the local dev app, about two minutes.
- VIEW-052 (hidden tab check in headed Chrome). Keep the Mac unlocked and awake for about five minutes while an agent runs the check.

Waits for an agent, nothing from you:

- TEST-056 (a walkthrough artifact of the whole deployed app), which walks each release.
- PROTO-168 (a queued whole slide run starts within its promised time). It waits for a deployed check of OPS-042 (GPU pools take any GPU big enough in any region), which is built.
- PROTO-171 (the downloaded report PDF matches the on-screen report), PROTO-184 (drawn objects in a layers tree), PROTO-197 (object opacity follows the person), PROTO-198 (comments on cells and AI objects in the plain viewer) and PROTO-199 (the top bar's progress ring on narrow windows). Each waits for a deployed check.
- IAM-027 (real sign-up and sign-in), INGEST-033 (uploaded MIRAX and DICOM zips), OPS-036 (view maps and tumor maps open a seeded slide), ONB-012 (the sample is a short review) and ONB-013 (setup's Done step after a skipped workspace), and EXP-023 (a study only role for a remote participant). Each waits for a deployed check.

On hold by your answers: OPS-005 (continuous deployment) and SKEL-009 (CI deploys main) by decision 150, OPS-006 (observability) and OPS-007 (alerting) by decision 149, OPS-008 (backups) and SEC-014 (backup restore tests) by decision 152, OPS-014 (production for the first real user) and PILOT-004 (pilot data onboarding) until you have a real pilot sample.
