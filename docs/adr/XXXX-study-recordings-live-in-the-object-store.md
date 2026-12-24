# XXXX. Study recordings live in the object store, with their rows as an index

- Date: 2026-12-24
- Status: Accepted
- Deciders: Yurii Fedas (move them out of the database), Claude (how)
- Backlog: PILOT-112 (study recordings are stored in R2 and not in the main database). Changes where [ADR 0438](0438-study-sessions-and-traces-upload-to-the-api.md) (study sessions and traces upload to the API) keeps trace parts. The rest of it stays.

## Context

Recordings now hold the slide's picture. About 33 sessions at the size limit would fill the 1 GB of the free Neon plan (calculated), and a full database stops the whole app.

## Options considered

- Keep the parts in Postgres and lower the limits. Nothing moves, but the replay loses the slide or the study loses sessions.
- Objects only. Cheap, but listing sessions and counting parts would mean listing the bucket.
- Objects with a row for each part. The row keeps the count, the order and the size, and row security still decides who reads.
- Under `t/{tenant}/` or under a prefix of their own. Objects under `t/` are locked for 7 days, so a participant's recording could not be deleted on request.

## Decision

- A new part is stored at `study-recordings/{tenant}/session-{key}/{seq}.json.gz` in the app's own bucket, through the API. `study_trace_parts.object_key` points to it and `body` is empty. A check allows exactly one of the two. Old rows keep their `body` and still play.
- The object is written before the row, and a storage failure answers 503, so the browser's outbox sends the part again to the same key.
- A delete commits the removed rows first and then removes the objects. Uploads, reads and deletes of one session take the same advisory lock, so no row ever points to a missing object.
- A delete that storage refuses answers 503 and can be repeated. The hourly study run also removes any recording object that has no row.
- The backup and the delete after the defence read both places. Removing a workspace and resetting an environment clear the prefix as well.

## Consequences

- The study command needs the app's `STORAGE_*` settings beside the `STUDY_BACKUP_*` ones.
- An upload holds a database connection while the object is written, at most 2 MiB.
- An API version from before this change cannot play a new part.
- `study-recordings/` must never get a bucket lock.
