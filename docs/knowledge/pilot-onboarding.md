# Pilot data onboarding

The runbook for bringing a pilot lab's slides and AI results into Parfocal, written for PILOT-004 (pilot data onboarding). The tool is `parfocal_api.bulk_import`, described in [uploads.md](uploads.md#bulk-import-from-a-folder). The rehearsal with public slides is in [the result file](../results/2026-11-15-pilot-import-rehearsal.md).

The app has no field for patient data, but a file name or a folder name can still hold some. Never paste the command's output, a file list or a screenshot of the folder into `docs/`, a commit, an issue or a chat. Log counts only.

## Before the day

- The lab's workspace and project exist through the normal setup flow ([ADR 0267](../adr/0267-sign-up-and-setup-flow.md), the sign-up and setup flow). Note the project id from its URL.
- The pilot's data processing agreement is signed ([compliance/dpa-template.md](../compliance/dpa-template.md)) and the project's privacy mode is the one the agreement names.
- Uploading to production is an additive write under [ADR 0151](../adr/0151-standing-approval-for-production-within-30-dollars.md) (standing approval within $30 a month). Check that the sample's size keeps R2 inside the month's budget in [platform.md](platform.md), and ask the owner first if it does not.
- A workspace admin creates a service account with the scopes `see-slides`, `edit-projects` and `upload-slides` and issues a token that expires in a few days. Keep the token only in the shell's environment, never in a file.

## Prepare the folder

The command takes folders from folder names, with the same rule as a browser drop (`parfocal_common.sorting`).

- A folder below the top folder becomes a folder in the project, named like it, and holds every slide in it. The nearest folder wins when folders nest.
- A slide directly in the top folder goes directly into the project. When every slide sits directly in the top folder, that folder itself becomes the one folder. A number in a name has no special meaning.
- An AI result pairs with its slide when it sits next to it with the same name, such as `A1_HE.svs` and `A1_HE.geojson`, when its name starts with the slide's name, or when the file names its slide inside ([reference/parfocal-results-v1.md](../reference/parfocal-results-v1.md)).
- Keep `.tif` and `.tiff` heatmap results out of the folder, because a `.tif` counts as a slide by its name. Add them in the app after the import. `.png` masks, `.geojson`, `.json`, `.csv` and `.tsv` results are fine.
- Remove notes, spreadsheets and anything else that is neither a slide nor a result. Hidden files and a top-level `manifest.csv` are skipped.

## Run it

From the repository root, with `PARFOCAL_API_TOKEN` set:

```sh
uv run --package parfocal-api python -m parfocal_api.bulk_import FOLDER --project PROJECT_ID --api https://app.parfocal.eu --folders-from-names --dry-run
```

The API is reached through the edge Worker, which applies rate limits and a bot check ([deploy.md](deploy.md)). TODO: no command-line client has gone through that path yet, so try the dry run with a tiny folder first and read any 403 or 429 before the real batch.

1. Read every line of the dry run. Each slide shows its folder, or `the project`, and each result its slide. A result that matches no slide or several, or any other file, stops the run before anything is created. Rename or move files until the dry run ends with `0 failed` and the folder count you expect.
2. Run the same command without `--dry-run`, with `--wait 3600`, and with `--import-as-is` if the default import choices are fine for the pilot. Without it, a result whose classes or values need a choice ends `waiting needs-choices` and the choices are made in the app.
3. If the command was stopped while sending, run it again at once. It resumes open uploads, reports files that were sent and are still processing, waiting or ready as `already-sent`, and skips slides already in their folder and results already imported. Nothing is sent twice. Rerun with the same service account token, because the command only recognises uploads its own account sent.
4. If it ended with "files are not ready yet", run the same command again with `--wait 3600`, and with `--import-as-is` if you used it before. It sends nothing new and follows the earlier uploads until they are ready. A result that stops for choices without `--import-as-is` is finished in the app.
5. Run the command a last time. It must send nothing and end with exit code 0. A file shown `failed` is sent again by a rerun, so read its message and fix the file first.

## Check and close

- In the app, compare the project's folder count, slides per folder and AI results per slide with the lab's list.
- Revoke the token, and disable the service account if no second batch is planned.
- Add a log entry with `board.py note` that holds the counts, the time taken and the storage added, with no file names.

## Rehearse without the pilot's data

`PARFOCAL_PILOT_REHEARSAL=1 uv run --package parfocal-api pytest tests/test_pilot_rehearsal.py -m db -q` from `apps/api` runs the whole flow on the local stack with four public slides from the fixture cache, through `main()` with a real service account token, and deletes its objects afterwards. It needs `pnpm db:up` and the slides in `~/.cache/parfocal/fixtures`.
