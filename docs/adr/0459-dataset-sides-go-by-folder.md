# 0459. The sides of a dataset go by folder

- Date: 2026-12-25
- Status: Accepted
- Deciders: Claude, open for the owner in [decisions.md](../decisions.md)
- Backlog: PILOT-126 (the code behind the results is reread line by line for wrong numbers)
- Superseded in part on 2026-12-26 by the owner's choice in PILOT-150 (a dataset version is split only when asked): a version is split by folder only when the person freezing it picks "Suggested split by folder". "No split" is preselected, and then `split` is null in the manifest and on every slide. The rules below hold for the suggested split. Versions frozen before keep their sides.

## Context

Every slide of a dataset is on the training or the validation side. The side came from the slide ID alone. Two slides of one patient could be on both sides, which makes a model look better than it is. The app stores no patient, and cases became plain folders in [ADR 0450](0450-cases-become-plain-folders-and-everything-clinical-is-removed.md) (cases become plain folders).

## Options considered

- Keep it by slide and warn. The leak stays in the file.
- Go by folder. This is right where a folder is a case. Where one folder holds a whole cohort, everything lands on one side.
- Ask for a patient ID per slide. The app holds no patient data on purpose.

## Decision

- Slides of one folder are on one side. A slide outside a folder counts by itself.
- Slides with the same file checksum are on one side too, with their folders.
- The side comes from a hash of the workspace and the folder ID, about 20% of the folders for validation.
- `split.split_by` in the manifest says `folder`. A version without it, or with `slide`, was split by slide.

## Consequences

- With few folders the share can be far from 20%, and one side can be empty. The Dataset page shows both counts.
- Moving a slide to another folder can change its side in the next version. A frozen version never changes.
- Slides of one patient in two folders can still be on both sides.
