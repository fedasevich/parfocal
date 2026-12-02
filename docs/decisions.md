# Decisions waiting for the owner

Last updated: 2026-12-03

This file holds only what is open. Everything you have answered is in [decisions-answered.md](decisions-answered.md), newest first.

To answer a question, write your letter after "Your choice:", or leave it empty to take the recommended option.

## Your steps today

- **Approve or cancel the load test run** (TEST-010, load test tooling). GitHub Actions run 45503594810 from v0.51.0 waits for your approval in the production environment. It runs the API and tile scenarios at 2 users for 60 s with a read-only token, about 0.002 dollars. Recommended: approve it, in GitHub, Actions, that run, Review deployments.
- **Delete the empty lifecycle drill bucket**. OPS-009 (storage lifecycle and cost controls) is ticked and waits for nothing, but the bucket is still there. You said yes on 2026-11-26. An agent deleted its two test objects, but the hook against destructive agent actions refuses bucket deletes, so run this yourself from `apps/edge`: `pnpm exec wrangler r2 bucket delete parfocal-drill-lifecycle --jurisdiction eu`. It is free, cannot be undone, and an empty bucket costs nothing meanwhile.
- **Make an R2 key for the study backup** (EXP-022, study recordings backed up to R2). In the Cloudflare dashboard, R2, Manage API tokens, create a token with Object Read and Write on the bucket `parfocal-prod` only, then put `STUDY_BACKUP_ACCESS_KEY_ID`, `STUDY_BACKUP_SECRET_ACCESS_KEY`, `STUDY_BACKUP_BUCKET=parfocal-prod` and `STUDY_BACKUP_ENDPOINT=https://<account>.r2.cloudflarestorage.com` in the Modal secret `parfocal-api-keys` (not `parfocal-api-config`, which bootstrap rewrites). It costs nothing until a backup writes, then a few cents a month, and must leave `parfocal-dev-eu` and its key alone. An agent then runs the first backup and logs its size.

## Later

- **Production for the first real user.** Say when, and the lead books the deploy session.

## Open questions

### 195. Round 5 of the study and the removal of cases

Three round 5 study tasks use a case: `patient-details` asks for the doctor who sent the case in, `compare` says "This case has a second slide" and `add-scans` adds scans "to this case", worded as in round 4 so the rounds compare. ADAPT-023 (case details, specimens, blocks and the requester leave the screens) and the folder tasks after it change all three, while the clinical removal before it (ADAPT-013 to ADAPT-022) touches nothing a participant sees in the de-identified study project.

- A. **Run round 5 on the app as it is, and start the folder tasks after the last session.** The comparison with round 4 stays whole, and the clinical removal can run meanwhile.
- B. Change the study first: drop `patient-details`, reword the other two for folders, then run round 5 on the final app. Three tasks stop comparing with round 4.
- Other.

Your choice:

## The review column, what each task waits for

Last checked 2026-11-28, against `python3 scripts/board.py brief`.

Waits for you:

- ADAPT-012 (inventory and plan for folders instead of cases and no clinical mode). Read [ADR 0450](adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) and the order of ADAPT-013 to ADAPT-035 with `python3 scripts/board.py tree ADAPT-034`, and say if anything should change. The clinical removal starts when you agree.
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
