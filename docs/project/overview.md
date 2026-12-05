# Overview

## The product

The product is called Parfocal and its domain is `parfocal.eu`. The working name during planning was pathviewer. The repository is `fedasevich/parfocal` and lives at `/Users/yuriifedas/WebstormProjects/parfocal`.

Parfocal is a multi-tenant cloud platform where researchers evaluate AI results on whole slides, doctors review them and experts annotate slides to prepare training data. Researchers import results made elsewhere or run a model, hand slides to doctors as review tasks, resolve disagreements and sign off an evaluation report. Doctors judge each AI object, fix it, comment and give an opinion, in a simple guided mode or in the full viewer. It is built to research and pilot grade with production-quality code and makes no regulatory claims in v1. The direction changed from hospital sign-out on 2026-10-17 ([ADR 0053](../adr/0053-ai-results-review-direction.md)), and the hospital workflow is kept as ideas.

## Users

Researchers upload slides and AI results, run models, create review tasks, resolve disagreements and sign off evaluations. Reviewers are doctors or pathologists who check AI objects, fix them, comment and fill in the opinion form. Admin is not a separate person but a right a researcher holds, which opens the admin page for people, models, report templates, sources and security without adding access to project data ([ADR 0096](../adr/0096-researcher-and-reviewer-with-admin-rights.md)). Projects add owner, reviewer and viewer roles (IAM-022). The evaluation report is built from blocks, and study templates preset a review task and its report ([ADR 0097](../adr/0097-report-templates-built-from-blocks.md)). Doctors come first: every screen they touch must be simple on first use without hiding the full viewer.

## Scope of v1

- Whole-slide viewing with Viv as the primary renderer, reading every POC-supported format natively.
- Projects that hold slides directly or in plain folders of one level, where a folder has only a name, a class taxonomy and analysis templates such as sentinel node staging. Every project is private to its members and behaves as a de-identified one ([ADR 0450](../adr/0450-cases-become-plain-folders-and-everything-clinical-is-removed.md), cases become plain folders and everything clinical is removed).
- Upload of slides together with their AI results (Parfocal JSON, GeoJSON and QuPath, CSV, masks and heatmaps), result sets per slide, object IDs carried across sets, and model runs on demand with a jobs tray.
- Review tasks with scope, blinding and an opinion form, guided review and the full viewer with Agree, Disagree and Not sure, a disagreement queue, sign-off as a soft lock and an evaluation report with exports.
- Layers, heatmaps, diff and agreement views and an object table, plus interactive segmentation and learning from corrections.
- Threads pinned to object IDs with mentions and blinding, presence, notifications behind one bell and slide comparison.
- Remote sources read in place, link import, webhooks in and events out.
- Sign-up, setup with a sample project, and an admin page.
- GDPR and ISO 27001 readiness, and a HIPAA map kept for later. The app has no fields for patient data, and the pilot holds only public slides with seeded fake identities.
- Mouse, keyboard, trackpad, tablet with pen, gamepad and SpaceMouse.

Ideas kept from the hospital direction, not planned: the status board, tumor boards, team rota, second opinions from outside, LIS and FHIR intake and the department dashboard. The clinical sign-out report, co-sign, patients, cases and the clinical privacy mode were removed in December 2026 and need a new ADR that undoes ADR 0450 before anyone builds them again.

The full scope and the "Later epics" list are in [BACKLOG.md](../BACKLOG.md). The decisions behind this scope are in [ADR 0002](../adr/0002-planning-baseline.md).

## Platform

The web app and edge run on Cloudflare (Pages, Workers, Durable Objects, R2), Python runs on Modal and the database is Neon Postgres. See [ADR 0003](../adr/0003-pilot-platform-architecture.md).

## Design sources

The design source is the React app in `apps/web` and its Storybook in `packages/ui` ([ADR 0129](../adr/0129-the-prototype-moves-into-react-as-the-design-source.md), the prototype moves into React). The two prototype artifacts below and the frozen mock in [design/](../design/README.md) are frozen history that nobody edits.

- UX kit (frozen history): https://claude.ai/artifact/WKq3HJJWYL15oY4nXNBweC, local copy [design/ux-kit/index.html](../design/ux-kit/index.html)
- Hi-fi mock (frozen history): https://claude.ai/artifact/3axrsHDKG5EqDyxu3nZYoJ, local copy [design/ux-mock/index.html](../design/ux-mock/index.html)

## The POC

The archived POC at `/Users/yuriifedas/WebstormProjects/poc` (https://github.com/fedasevich/pathlogy-poc) proved the technology with a vanilla TypeScript viewer, three renderers, a MONAI Label server and 35 research docs. It is reference only. The backlog's source map says which POC doc or file is the spec for each area, and [poc-reference.md](poc-reference.md) has full links to all of it.

## Team

| Person | Role |
|---|---|
| Yurii Fedas | Owner |
