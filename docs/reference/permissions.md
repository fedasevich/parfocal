# Permissions

Generated from `apps/api/src/parfocal_api/permissions.py` by `pnpm permissions:doc`.
Edit the matrix there, never this page. [ADR 0096](../adr/0096-researcher-and-reviewer-with-admin-rights.md) explains it.

## Roles

| Key | Role | Responsible for |
|---|---|---|
| `researcher` | Researcher | Runs studies. Creates projects and owns them, uploads slides and AI result files, runs models, sets a project's classes, opinion form and study template, creates review tasks and invites reviewers, resolves disagreements, signs off and exports the evaluation report. Reviews when a task names them. Opens a clinical project without a project role only through emergency access |
| `reviewer` | Reviewer | Reviews and annotates the slides of their tasks. Gives decisions with reasons and notes, fixes outlines and types, adds missed objects, fills the opinion form and submits each slide. Decides queued objects when a researcher makes them adjudicator. Never uploads, runs models, creates projects or tasks, signs off or holds admin rights |
| `study-participant` | Study participant | Does the study tasks in the one project prepared for them, as its owner. Seated only by a study join link, never invited or given admin rights. Never creates or deletes a project, runs models, invites anyone, opens or asks for another project, offers a template, reads workspace settings, integrations, the study console, the study results or the admin pages, asks for emergency access, makes API tokens, adds a passkey, or makes or joins another workspace |

Platform operators sit outside the matrix and only reach `/api/platform/*`.

## Admin rights

Admin rights are the `admin_rights` flag on a researcher's membership or invitation. They are a right and not a role, and a reviewer never holds them. A holder sets up the workspace: invites people and sets their role and admin rights, changes workspace and session settings, connects storage, sources, API tokens and webhooks, keeps the report template library, reads and exports the audit log, and changes the privacy mode of a project they own, with a reason. Admin rights add no access to project data, and a workspace always keeps at least one holder.

## Project roles

A member reaches a project only with one of these roles. Service accounts reach every project of their workspace through their scopes.

| Key | Project role |
|---|---|
| `owner` | Owner, manages the project, its people and its tasks |
| `reviewer` | Reviewer, sees only the slides of their tasks |
| `viewer` | Viewer, reads the project |

Inside a project the narrower of the workspace grant and the project grant applies. A workspace grant of in their tasks with a project grant of yes reads the project without changing it.

| Action | Key | owner | reviewer | viewer |
|---|---|---|---|---|
| See projects, cases and slides | `see-slides` | Yes | In their tasks | Yes |
| See slide label and macro images, only in clinical projects | `see-labels` | Yes | In their tasks | Yes |
| Create projects and cases, edit their details | `edit-projects` | Yes |  |  |
| Upload slides and AI results, fix unmatched files | `upload-slides` | Yes |  |  |
| Move a slide between cases | `move-slides` | Yes |  |  |
| Run AI models on slides, cancel, resume and retry the runs | `run-models` | Yes |  |  |
| Give decisions, annotate, fix results, comment | `review` | Yes | In their tasks |  |

## Project rights

Can sign out. Signs out the clinical report of a case. Exists only in a project in Clinical privacy mode. Only the project owner changes it, and every change is audited. A member without it sends the report for co-sign to a member whose right covers the case.

| Key | Value | Covers |
|---|---|---|
| `own` | Own cases | A case with an assignment of theirs on one of its slides |
| `any` | Any case | Every case of the project |
| `never` | Never | No case, their reports go for co-sign |

| Action | Key | owner | reviewer | viewer |
|---|---|---|---|---|
| Can sign out | `sign-out` | Own cases, by default | Own cases, by default | Never, fixed |

## Matrix

An empty cell means no. A researcher with admin rights gets the researcher's column and yes wherever the admin rights column says yes.

| Action | Key | Researcher | Reviewer | Study participant | Added by admin rights |
|---|---|---|---|---|---|
| See projects, cases and slides | `see-slides` | Yes | In their tasks | Yes |  |
| See slide label and macro images, only in clinical projects | `see-labels` | Yes | View only | Yes |  |
| Open a clinical project they are not in | `emergency-access` | Emergency, with reason |  |  |  |
| Create projects and cases, edit their details | `edit-projects` | Yes |  | Yes |  |
| Change the privacy mode of a project they own, with a reason | `privacy-mode` |  |  |  | Yes |
| Upload slides and AI results, fix unmatched files | `upload-slides` | Yes |  | Yes |  |
| Move a slide between cases | `move-slides` | Yes |  | Yes |  |
| Run AI models on slides, cancel, resume and retry the runs | `run-models` | Yes |  |  |  |
| Give decisions, annotate, fix results, comment | `review` | Yes | In their tasks | Yes |  |
| Set their own status | `set-own-status` | Yes | Yes | Yes |  |
| See the workspace's people and their status | `see-people` | Yes | View only | View only |  |
| Invite people, change roles and admin rights | `manage-people` |  |  |  | Yes |
| Workspace settings and session security | `workspace-settings` | View only |  |  | Yes |
| Storage, sources, API and webhooks | `integrations` | View only |  |  | Yes |
| Use report templates, edit the library | `report-templates` | View only |  | View only | Yes |
| Audit log | `audit-log` |  |  |  | Yes |
| Developer mode and API tokens | `developer-mode` | Yes |  |  |  |
