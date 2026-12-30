import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  CreatedReportLink,
  ReportLink,
  ReportLinkDraft,
  SharedCount,
  SharedReport,
} from "../generated/api.ts";
import { toTaskEvaluation } from "./adjudication-handlers.ts";
import { countTaskOf } from "./count-store.ts";
import { finishedSlidesOf } from "./count-task-handlers.ts";
import { signedAtOf, storedEvaluation, versionsOf } from "./evaluation-version-handlers.ts";
import { people, projectByCode, projects, reviewTasks } from "./scenario.ts";
import { showcaseReportToken } from "./scenario-case-overlays.ts";

type StoredLink = ReportLink & { token: string };

const lifetimeDays = 30;
const storageKey = "parfocal.fake.report-links";
let memory: StoredLink[] = [];

function local(): Storage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

function readLinks(): Map<string, StoredLink> {
  const stored = local()?.getItem(storageKey);
  const list = stored == null ? memory : (JSON.parse(stored) as StoredLink[]);
  return new Map(list.map((link) => [link.id, link]));
}

function writeLinks(links: Map<string, StoredLink>): void {
  memory = [...links.values()];
  local()?.setItem(storageKey, JSON.stringify(memory));
}

export function resetFakeReportLinks(): void {
  memory = [];
  local()?.removeItem(storageKey);
}

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json(
    { type: "about:blank", title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const notFound = () => problem(404, "not-found", "Not found");

const isExpired = (link: ReportLink) => Date.parse(link.expires_at) <= Date.now();

const listed = ({ token: _token, ...link }: StoredLink): ReportLink => ({
  ...link,
  expired: isExpired(link),
});

async function sharedCountOf(taskId: string): Promise<SharedReport | null> {
  const task = countTaskOf(taskId);
  if (task == null) return null;
  const slides = await finishedSlidesOf(taskId);
  const seated = [...new Set(task.slides.flatMap((slide) => slide.reviewer_ids))];
  const count: SharedCount = {
    way: task.count?.way ?? "together",
    slides: slides.length,
    slides_ready: slides.filter((slide) => slide.counts.length > 0).length,
    rows: slides.flatMap((slide, at) =>
      slide.counts.map((item) => ({
        slide: at + 1,
        person:
          item.user_id == null ? null : String.fromCharCode(65 + seated.indexOf(item.user_id)),
        not_countable: item.not_countable != null,
        positive: item.positive,
        negative: item.negative,
        undefined: item.undefined,
        positive_share: item.positive_share ?? null,
        share_low: item.share_low ?? null,
        share_high: item.share_high ?? null,
      })),
    ),
  };
  return {
    project_name: Object.values(projects).find((item) => item.id === task.project_id)?.name ?? "",
    task_name: task.name,
    expires_at: new Date().toISOString(),
    count,
  };
}

export function sharedReportOf(taskId: string, version: number | null = null): SharedReport | null {
  const task = reviewTasks.find((candidate) => candidate.id === taskId);
  if (task === undefined) return null;
  const {
    task_id: _task,
    presets: _presets,
    display: _display,
    ...rest
  } = version === null
    ? toTaskEvaluation(taskId)
    : (storedEvaluation(taskId, version) ?? toTaskEvaluation(taskId));
  const pinned = version === null ? undefined : { version, signed_at: signedAtOf(version) };
  const reviewers = [...new Set(rest.kappa.flatMap((pair) => [pair.first, pair.second]))].sort();
  const letter = (id: string) => `Reviewer ${String.fromCharCode(65 + reviewers.indexOf(id))}`;
  return {
    project_name: projectByCode(task.project).name,
    task_name: task.name,
    expires_at: new Date(Date.now() + lifetimeDays * 86_400_000).toISOString(),
    pinned: pinned !== undefined,
    version: pinned?.version ?? null,
    signed_at: pinned?.signed_at ?? null,
    evaluation: {
      ...rest,
      kappa: rest.kappa.map((pair) => ({
        ...pair,
        first: letter(pair.first),
        second: letter(pair.second),
      })),
      opinions: rest.opinions.map(({ texts: _texts, ...opinion }) => opinion),
    },
  };
}

export function reportLinkHandlers(): RequestHandler[] {
  return [
    http.post("*/api/review-tasks/:taskId/evaluation/links", async ({ params, request }) => {
      const taskId = String(params.taskId);
      if (countTaskOf(taskId) == null && !reviewTasks.some((item) => item.id === taskId))
        return notFound();
      const draft = (await request.json().catch(() => null)) as ReportLinkDraft | null;
      const signed = versionsOf(taskId).filter((entry) => entry.signed);
      const asked = draft?.version ?? null;
      if (asked !== null && !signed.some((entry) => entry.version === asked)) return notFound();
      const pinned = asked ?? signed.find((entry) => entry.latest)?.version ?? null;
      const now = new Date();
      const token = crypto.randomUUID().replaceAll("-", "");
      const link: StoredLink = {
        id: crypto.randomUUID(),
        task_id: taskId,
        version: pinned,
        created_by: people.DH.id,
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + lifetimeDays * 86_400_000).toISOString(),
        revoked_at: null,
        expired: false,
        opened_count: 0,
        last_opened_at: null,
        token,
      };
      const links = readLinks();
      links.set(link.id, link);
      writeLinks(links);
      const created: CreatedReportLink = {
        ...listed(link),
        token,
        url: `${typeof location === "undefined" ? new URL(request.url).origin : location.origin}/shared-reports/${token}`,
      };
      return HttpResponse.json(created, { status: 201 });
    }),
    http.get("*/api/review-tasks/:taskId/evaluation/links", ({ params }) =>
      HttpResponse.json(
        [...readLinks().values()].filter((link) => link.task_id === params.taskId).map(listed),
      ),
    ),
    http.delete("*/api/review-tasks/:taskId/evaluation/links/:linkId", ({ params }) => {
      const links = readLinks();
      const link = links.get(String(params.linkId));
      if (link === undefined || link.task_id !== params.taskId) return notFound();
      link.revoked_at ??= new Date().toISOString();
      writeLinks(links);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/shared-reports/:token", async ({ params }) => {
      if (params.token === showcaseReportToken) {
        const report = sharedReportOf(reviewTasks[0]?.id ?? "");
        return report === null ? notFound() : HttpResponse.json(report);
      }
      const links = readLinks();
      const link = [...links.values()].find((candidate) => candidate.token === params.token);
      if (link === undefined) return notFound();
      if (link.revoked_at !== null || isExpired(link))
        return problem(410, "report-link-gone", "This report link was revoked or has expired");
      const report =
        (await sharedCountOf(link.task_id)) ?? sharedReportOf(link.task_id, link.version ?? null);
      if (report === null) return notFound();
      link.opened_count += 1;
      link.last_opened_at = new Date().toISOString();
      writeLinks(links);
      return HttpResponse.json({ ...report, expires_at: link.expires_at });
    }),
  ];
}
