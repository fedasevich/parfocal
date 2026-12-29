import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  type Checklist,
  getGetMySettingLayersQueryKey,
  type Home,
  type HomeProject,
  type MyTask,
  type Project,
  type ResumeTarget,
  resolveSetting,
  useGetMe,
  useGetMyChecklist,
  useGetMyHome,
  useGetMySettingLayers,
  useGetNotificationCounts,
  useListProjects,
  useSetMySettingLayers,
} from "@parfocal/api-client";
import { InlineState } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import {
  PageHeader,
  PageHeaderSkeleton,
  SectionHeading,
} from "@parfocal/ui/components/page-header";
import { AvatarStack } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { Skeleton, SkeletonLine } from "@parfocal/ui/components/skeleton";
import { ObjectIdTag, StatusTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Zone, ZoneButton, ZoneHero } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, type ReactNode } from "react";
import { now } from "../../clock.ts";
import { TourOffer } from "../../help/tour-offer.tsx";
import { destinations } from "../../shell/destinations.ts";
import { useOverlay } from "../../shell/overlays.ts";
import { canCreateProjects } from "../../shell/project-creation.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { useCanCreateProjects } from "../../shell/use-can-create-projects.ts";
import { useWorklistLive } from "../../worklist-live/use-worklist-live.ts";
import {
  dotJoin,
  formatDue,
  formatLongDay,
  formatWeekday,
  greeting,
  greetingName,
  percent,
  plural,
} from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { slidePosition } from "../my-work/review-progress.ts";
import { projectColour } from "../palette.ts";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { ReviewedMark } from "../reviewed-mark.tsx";
import { useSlideProgress } from "../slide-progress.ts";
import { SlideThumb } from "../slide-thumb.tsx";
import { useChangeableProjects } from "../use-changeable-projects.ts";
import { useRunnableProjects } from "../use-runnable-projects.ts";
import { ActivityCard } from "./activity-card.tsx";
import { Announcements } from "./announcements.tsx";
import { DotRow, SideCard } from "./cards.tsx";
import { continueTo, openInFullViewer } from "./continue-to.ts";
import { checklistShows, stepsWithTried, stepTarget, useTried } from "./getting-started.ts";
import {
  type HomeBlock,
  homeBlocks,
  homeLayoutFor,
  type SideBlock,
  sideBlocks,
} from "./home-layout.ts";

const shortName = (task: { task_name?: string; name?: string }) =>
  (task.task_name ?? task.name ?? "").split(" · ")[0] ?? "";

function ResumeHero({ resume }: { resume: ResumeTarget }) {
  const goTo = useGoTo();
  const progress = useSlideProgress(resume.task_id, resume.slide_id);
  const continueHref = continueTo(resume);
  return (
    <ZoneHero
      highlight
      media={
        <SlideThumb
          slideId={resume.slide_id}
          file={resume.slide_label}
          className="min-h-[150px] size-full"
        />
      }
      start={<ObjectIdTag>{resume.task_code}</ObjectIdTag>}
      title={resume.task_name}
      actions={
        <>
          <Button variant="primary" onClick={() => void goTo(continueHref)}>
            <Trans>
              Continue <Keycap keys="↵" />
            </Trans>
          </Button>
          <Button onClick={() => void goTo(openInFullViewer(resume))}>
            <Trans>Open in the full viewer</Trans>
          </Button>
        </>
      }
    >
      <span className="text-body text-fg" data-phi="">
        {dotJoin([resume.slide_label, resume.folder_name, resume.project.name])}
      </span>
      <span className="flex flex-wrap items-center gap-2">
        <Trans>
          Slide {slidePosition(resume.position, resume.slides_assigned)} of {resume.slides_assigned}
        </Trans>
        {progress ? (
          <Trans>
            <span className="text-fg-faint">·</span>
            {progress.decided} of {progress.total} objects decided
          </Trans>
        ) : null}
        {resume.due_on ? (
          <Trans>
            <span className="text-fg-faint">·</span>
            due {formatDue(resume.due_on)}
          </Trans>
        ) : null}
        {resume.blinded ? (
          <StatusTag tone="accent">
            <Trans>Blind</Trans>
          </StatusTag>
        ) : null}
      </span>
    </ZoneHero>
  );
}

function SampleHero({ sample }: { sample: NonNullable<Checklist["sample_project"]> }) {
  const goTo = useGoTo();
  return (
    <ZoneHero
      start={
        <StatusTag tone="accent">
          <Trans>Sample</Trans>
        </StatusTag>
      }
      title={sample.name}
      actions={
        <>
          <Button variant="primary" onClick={() => void goTo(destinations.guided("sample"))}>
            <Trans>
              Review the first slide <Keycap keys="↵" />
            </Trans>
          </Button>
          <Button onClick={() => void goTo(destinations.project(sample.id))}>
            <Trans>Open the project</Trans>
          </Button>
        </>
      }
    >
      <span className="text-body text-fg">
        <Trans>{sample.slides} slides with AI results, made for trying things out</Trans>
      </span>
      <span>
        <Trans>Nothing here counts in a real evaluation</Trans>
      </span>
    </ZoneHero>
  );
}

type QuickAction = { icon: IconName; title: string; text: string; run: () => void };

function QuickActions({ slidesWithoutResults }: { slidesWithoutResults: number }) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const overlay = useOverlay();
  const projectId = useChangeableProjects().pick(undefined);
  const runProjectId = useRunnableProjects().pick(undefined);
  const mayCreateProjects = useCanCreateProjects();
  const actions: QuickAction[] = [
    ...(projectId === undefined
      ? []
      : [
          {
            icon: "upload" as const,
            title: t`Upload`,
            text: t`Slides and their AI results`,
            run: () => void goTo(destinations.upload(projectId)),
          },
        ]),
    ...(runProjectId === undefined
      ? []
      : [
          {
            icon: "smart" as const,
            title: t`Run a model`,
            text:
              slidesWithoutResults > 0
                ? t`${plural(slidesWithoutResults, "slide")} ${slidesWithoutResults === 1 ? "has" : "have"} no results yet`
                : t`Every slide has results`,
            run: () => void goTo(destinations.runModel(runProjectId)),
          },
        ]),
    ...(projectId === undefined
      ? []
      : [
          {
            icon: "users" as const,
            title: t`New review task`,
            text: t`Hand slides out to reviewers`,
            run: () => void goTo(destinations.newReviewTask(projectId)),
          },
        ]),
    {
      icon: "search",
      title: t`Find an object`,
      text: t`A slide, a folder or an ID like T2·C145`,
      run: () => void overlay.set("palette"),
    },
    ...(mayCreateProjects
      ? [
          {
            icon: "folder" as const,
            title: t`New project`,
            text: t`Classes and a template`,
            run: () => void goTo(destinations.newProject()),
          },
        ]
      : []),
  ];
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2.5">
      {actions.map((action) => (
        <ZoneButton
          key={action.title}
          onClick={action.run}
          className="grid content-start gap-1 p-3.5"
        >
          <Icon name={action.icon} size="md" className="mb-2 text-fg" />
          <b className="text-body font-semibold text-fg">{action.title}</b>
          <small className="text-body-sm leading-[1.45] text-fg-dim">{action.text}</small>
        </ZoneButton>
      ))}
    </div>
  );
}

function ProjectCard({ project, members }: { project: HomeProject; members: Project["members"] }) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const people = usePeople();
  const shown = project.strip.slice(0, 4);
  const more = project.slides - shown.length;
  const reviewed = percent(project.reviewed_slides, project.slides);
  const faces = members.flatMap((member) => {
    const person = people(member.user_id);
    return person ? [person] : [];
  });
  return (
    <ZoneButton
      onClick={() => void goTo(destinations.project(project.id))}
      className="overflow-hidden p-0"
    >
      <div aria-hidden="true" className="grid grid-cols-5 gap-1.5 px-2.5 pt-2.5">
        {shown.map((slide) => (
          <span
            key={slide.id}
            className="relative aspect-square overflow-hidden rounded-lg bg-surf-section"
          >
            <SlideThumb
              slideId={slide.id}
              file={slide.label}
              className="absolute inset-0 size-full"
            />
            {slide.reviewed ? <ReviewedMark title={slide.label} reviews={slide.reviews} /> : null}
          </span>
        ))}
        {more > 0 ? (
          <span className="grid aspect-square place-content-center justify-items-center gap-px rounded-lg bg-surf-section text-fg-dim">
            <b className="font-mono text-lead font-semibold text-fg">+{more}</b>
            <small className="text-caption">
              <Trans>slides</Trans>
            </small>
          </span>
        ) : null}
      </div>
      <div className="grid gap-1.5 p-3">
        <b className="flex min-w-0 items-center gap-2.25 text-body text-fg">
          <i
            aria-hidden="true"
            className="h-3 w-3.75 shrink-0 rounded-[2px] opacity-85"
            style={{ background: projectColour(project.colour) }}
          />
          <span className="truncate">{project.name}</span>
        </b>
        <small className="font-mono text-caption text-fg-faint">
          {project.code} ·{" "}
          <span className="whitespace-nowrap">{plural(project.slides, "slide")}</span> ·{" "}
          <span className="whitespace-nowrap">{plural(project.result_sets, "result set")}</span>
        </small>
        <div className="flex min-h-5.5 items-center justify-end">
          {faces.length > 0 ? <AvatarStack people={faces} size={22} max={3} /> : null}
        </div>
        <ProgressBar value={reviewed} label={t`Reviewed`} valueText={`${reviewed}%`} />
      </div>
    </ZoneButton>
  );
}

function ChecklistCard({
  steps,
  hiding,
  onHide,
}: {
  steps: Checklist["steps"];
  hiding: boolean;
  onHide: () => void;
}) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const done = steps.filter((step) => step.done).length;
  return (
    <Zone
      highlight
      aria-label={t`Getting started`}
      className="gap-2"
      title={<Trans>Getting started</Trans>}
      end={
        <span className="font-mono text-caption text-fg-dim">
          <Trans>
            {done} of {steps.length}
          </Trans>
        </span>
      }
    >
      <ProgressBar value={percent(done, steps.length)} aria-label={t`Getting started`} />
      {steps.map((step) =>
        step.done ? (
          <div
            key={step.key}
            className="grid grid-cols-[18px_1fr_14px] items-center gap-2.5 px-0.5 py-1.5 text-body-sm text-fg-faint line-through"
          >
            <Icon name="check" className="text-ok" />
            <span>{step.label}</span>
          </div>
        ) : (
          <button
            key={step.key}
            type="button"
            onClick={() => {
              const target = stepTarget(step.key);
              if (target) void goTo(target);
            }}
            className="grid cursor-pointer grid-cols-[18px_1fr_14px] items-center gap-2.5 border-0 bg-transparent px-0.5 py-1.5 text-left text-body-sm text-fg"
          >
            <i
              aria-hidden="true"
              className="size-4 rounded-full border-[1.5px] border-line-strong"
            />
            <span>{step.label}</span>
            <Icon name="next" className="text-fg-dim" />
          </button>
        ),
      )}
      <TextLink className="justify-self-start" busy={hiding} onClick={onHide}>
        <Trans>Hide the checklist</Trans>
      </TextLink>
    </Zone>
  );
}

function ThisWeek({ week }: { week: Home["week"] }) {
  const { t } = useLingui();

  const goTo = useGoTo();
  return (
    <SideCard
      title={t`This week in your projects`}
      end={
        week.checked_task_id ? (
          <TextLink
            onClick={() =>
              week.checked_task_id && void goTo(destinations.evaluation(week.checked_task_id))
            }
          >
            <Trans>Evaluation</Trans>
          </TextLink>
        ) : null
      }
    >
      <div className="grid grid-cols-3 gap-2">
        <div>
          <b className="block font-mono text-page-title leading-[1.1] font-semibold text-fg">
            {week.objects_checked}
          </b>
          <small className="mt-1 block text-caption leading-[1.3] text-fg-dim">
            <Trans>objects you checked</Trans>
          </small>
        </div>
        <div>
          <b className="block font-mono text-page-title leading-[1.1] font-semibold text-ok">
            {typeof week.agree_share === "number" ? (
              `${Math.round(week.agree_share * 100)}%`
            ) : (
              <Trans>n/a</Trans>
            )}
          </b>
          <small className="mt-1 block text-caption leading-[1.3] text-fg-dim">
            <Trans>agree with the AI</Trans>
          </small>
        </div>
        <div>
          {week.disagreements_task_id ? (
            <button
              type="button"
              onClick={() =>
                week.disagreements_task_id &&
                void goTo(destinations.disagreements(week.disagreements_task_id))
              }
              className="block cursor-pointer border-0 bg-transparent p-0 font-mono text-page-title leading-[1.1] font-semibold text-decision-disagree"
            >
              {week.open_disagreements}
            </button>
          ) : (
            <b className="block font-mono text-page-title leading-[1.1] font-semibold text-fg">
              {week.open_disagreements ?? 0}
            </b>
          )}
          <small className="mt-1 block text-caption leading-[1.3] text-fg-dim">
            <Trans>disagreements open</Trans>
          </small>
        </div>
      </div>
    </SideCard>
  );
}

function ComingUp({ tasks, projects }: { tasks: MyTask[]; projects: HomeProject[] }) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const people = usePeople();
  const active = tasks.filter(
    (task) => task.status === "in-review" || task.status === "not-started",
  );
  const colourOf = (id: string) =>
    projectColour(projects.find((project) => project.id === id)?.colour ?? 0);
  return (
    <SideCard
      title={t`Coming up`}
      end={
        <TextLink onClick={() => void goTo(destinations.myWork())}>
          <Trans>My work</Trans>
        </TextLink>
      }
    >
      {active.map((task) => {
        const progress =
          task.slides_submitted > 0
            ? t`${task.slides_submitted} of ${task.slides_assigned} done`
            : t`New from ${people(task.created_by_user_id)?.name ?? "a researcher"}`;
        return (
          <DotRow
            key={task.id}
            colour={colourOf(task.project.id)}
            title={task.name}
            sub={`${progress}${task.due_on ? t` · due ${formatDue(task.due_on)}` : ""}`}
            onClick={() => void goTo(destinations.guided(task.id, task.next_slide_id))}
          />
        );
      })}
      {active.length === 0 ? (
        <span className="text-body-sm text-fg-dim">
          <Trans>Nothing due. New tasks show here.</Trans>
        </span>
      ) : null}
    </SideCard>
  );
}

function SkeletonSideCard({ widths }: { widths: string[] }) {
  return (
    <div
      data-testid="skeleton-side-card"
      className="grid gap-3 rounded-zone border border-surf-edge bg-surf-section p-4"
    >
      <SkeletonLine width="45%" className="text-body" />
      {widths.map((width) => (
        <SkeletonLine key={width} width={width} className="text-body-sm" />
      ))}
    </div>
  );
}

function HomeSkeletonBody({ label }: { label: string }) {
  return (
    <div
      data-testid="home-skeleton"
      role="status"
      className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-6"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="grid gap-3">
        <SkeletonLine width="10rem" className="text-caption" />
        <div className="grid grid-cols-[220px_minmax(0,1fr)] overflow-hidden rounded-zone border border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-surf-hl">
          <Skeleton className="min-h-[150px] rounded-none" />
          <div className="grid content-center gap-2 px-5 py-4.5">
            <SkeletonLine width="50%" className="text-body" />
            <SkeletonLine width="70%" className="text-body-sm" />
            <Skeleton className="mt-1 h-7 w-40" />
          </div>
        </div>
        <SkeletonLine width="7rem" className="mt-3 text-caption" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2.5">
          {[0, 1, 2, 3, 4].map((tile) => (
            <div
              key={tile}
              data-testid="skeleton-start-tile"
              className="grid gap-1 rounded-zone border border-surf-edge bg-surf-section p-3.5"
            >
              <Skeleton className="size-4" />
              <SkeletonLine width="60%" className="text-body-sm" />
              <SkeletonLine width="85%" className="text-caption" />
            </div>
          ))}
        </div>
        <SkeletonLine width="5rem" className="mt-3 text-caption" />
        <div className="grid grid-cols-2 gap-3">
          {[0, 1].map((card) => (
            <div
              key={card}
              className="overflow-hidden rounded-zone border border-surf-edge bg-surf-section"
            >
              <div className="grid grid-cols-5 gap-1.5 px-2.5 pt-2.5">
                {[0, 1, 2, 3, 4].map((thumb) => (
                  <Skeleton key={thumb} className="aspect-square rounded-lg" />
                ))}
              </div>
              <div className="grid gap-1.5 p-3">
                <SkeletonLine width="55%" className="text-body-sm" />
                <SkeletonLine width="40%" className="text-caption" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="grid gap-3">
        <SkeletonSideCard widths={["90%", "70%"]} />
        <SkeletonSideCard widths={["86%", "64%"]} />
        <SkeletonSideCard widths={["90%", "70%", "82%", "64%", "76%"]} />
      </div>
    </div>
  );
}

function HomeWithoutData({
  firstName,
  query,
}: {
  firstName: string;
  query: Parameters<typeof failedToLoad>[0] & { error: unknown };
}) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const forbidden = query.error instanceof ApiError && query.error.kind === "forbidden";
  return (
    <main className="grid content-start gap-(--density-page-gap) px-8 pt-5.5 pb-4.5 pl-7">
      <PageHeader
        title={
          <>
            {greeting(now())}, {firstName}
          </>
        }
        lead={formatLongDay(now())}
      />
      {forbidden ? (
        <InlineState
          aria-label={t`No workspace yet`}
          role="region"
          icon="info"
          className="max-w-2xl"
          title={<Trans>You are not in a workspace yet</Trans>}
          action={
            <Button onClick={() => void goTo("/setup")}>
              <Trans>Set up a workspace</Trans>
            </Button>
          }
        >
          <Trans>
            Your projects, tasks and slides show here once you join one. Open the invitation from
            your email, or set up a workspace of your own.
          </Trans>
        </InlineState>
      ) : failedToLoad(query) ? (
        <LoadFailed
          aria-label={t`Home did not load`}
          title={<Trans>Your home could not load</Trans>}
          detail={<Trans>Nothing is lost. Try again, or open My work from the sidebar.</Trans>}
          queries={[query]}
        />
      ) : (
        <HomeSkeletonBody label={t`Loading your home`} />
      )}
    </main>
  );
}

export function HomeScreen() {
  const { t } = useLingui();

  const me = okData(useGetMe().data);
  useWorklistLive(me?.user_id);
  const homeQuery = useGetMyHome();
  const home = okData(homeQuery.data);
  const checklist = okData(useGetMyChecklist().data);
  const counts = okData(useGetNotificationCounts().data);
  const projects = okData(useListProjects().data) ?? [];
  const goTo = useGoTo();
  const queryClient = useQueryClient();
  const tried = useTried();
  const layersQuery = useGetMySettingLayers();
  const layers = okData(layersQuery.data);
  const saveLayers = useSetMySettingLayers({
    mutation: {
      onSuccess: () =>
        void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() }),
    },
  });
  if (me === undefined || layersQuery.isPending) {
    return (
      <main className="grid content-start gap-(--density-page-gap) px-8 pt-5.5 pb-4.5 pl-7">
        <PageHeaderSkeleton />
        <HomeSkeletonBody label={t`Loading your home`} />
      </main>
    );
  }
  const firstName = greetingName(me);
  if (home === undefined) {
    return <HomeWithoutData firstName={firstName} query={homeQuery} />;
  }
  const canPost =
    me.workspaces.find((workspace) => workspace.tenant_id === me.active_tenant_id)?.admin_rights ??
    false;
  const checklistSteps = stepsWithTried(checklist?.steps ?? [], tried);
  const firstWeek =
    checklist !== undefined &&
    checklistShows({
      serverHidden: checklist.hidden,
      personalHidden: layers?.personal.getting_started_hidden === true,
      steps: checklistSteps,
    });
  const layout = homeLayoutFor(
    resolveSetting("home_layout", {
      lab: layers?.lab ?? { values: {}, locked: [] },
      personal: layers?.personal ?? {},
      device: {},
    }).value,
    me.workspaces.find((workspace) => workspace.tenant_id === me.active_tenant_id)?.role,
  );
  const inProgress = home.tasks.filter((task) => task.status === "in-review").length;
  const mentions = (counts?.kinds ?? [])
    .filter((kind) => kind.kind === "mention" || kind.kind === "reply")
    .reduce((sum, kind) => sum + kind.unread, 0);
  const today = now();
  const summary = firstWeek
    ? t`your sample project is ready`
    : [
        t`${plural(inProgress, "task")} in progress`,
        mentions > 0 ? plural(mentions, "mention") : null,
        home.resume?.due_on
          ? t`${shortName(home.resume)} due ${formatWeekday(home.resume.due_on)}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");
  const membersOf = (id: string) => projects.find((project) => project.id === id)?.members ?? [];
  const main: Record<HomeBlock, ReactNode> = {
    continue: (
      <>
        <SectionHeading>
          {firstWeek ? t`Start here` : t`Continue where you left off`}
        </SectionHeading>
        {home.resume ? (
          <ResumeHero resume={home.resume} />
        ) : firstWeek && checklist?.sample_project ? (
          <SampleHero sample={checklist.sample_project} />
        ) : (
          <p className="text-body-sm text-fg-dim">
            <Trans>Nothing in progress. Start something</Trans>{" "}
            {homeBlocks[layout].indexOf("start") > homeBlocks[layout].indexOf("continue")
              ? t`below`
              : t`above`}
            .
          </p>
        )}
      </>
    ),
    start: (
      <>
        <SectionHeading>
          <Trans>Start something</Trans>
        </SectionHeading>
        <QuickActions slidesWithoutResults={home.slides_without_results} />
      </>
    ),
    projects: (
      <>
        <div className="flex items-center justify-between">
          <SectionHeading>
            <Trans>Projects</Trans>
          </SectionHeading>
          {canCreateProjects(me) ? (
            <TextLink onClick={() => void goTo(destinations.newProject())}>
              <Trans>New project</Trans>
            </TextLink>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {home.projects.map((project) => (
            <ProjectCard key={project.id} project={project} members={membersOf(project.id)} />
          ))}
        </div>
      </>
    ),
  };
  const side: Record<SideBlock, ReactNode> = {
    week: <ThisWeek week={home.week} />,
    tasks: <ComingUp tasks={home.tasks} projects={home.projects} />,
  };
  return (
    <main className="grid content-start gap-(--density-page-gap) px-8 pt-5.5 pb-4.5 pl-7">
      <PageHeader
        title={
          firstWeek ? t`Welcome to Parfocal, ${firstName}` : `${greeting(today)}, ${firstName}`
        }
        lead={
          <>
            {formatLongDay(today)} · {summary}
          </>
        }
      />
      <TourOffer />
      <div className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-6">
        <div className="grid gap-3">
          {homeBlocks[layout].map((block, index) => (
            <div key={block} className={`grid gap-3 ${index > 0 ? "mt-3" : ""}`}>
              {main[block]}
            </div>
          ))}
        </div>
        <aside className="grid gap-3">
          {firstWeek && checklist ? (
            <ChecklistCard
              steps={checklistSteps}
              hiding={saveLayers.isPending}
              onHide={() =>
                saveLayers.mutate({ data: { values: { getting_started_hidden: true } } })
              }
            />
          ) : (
            sideBlocks[layout].map((block) => <Fragment key={block}>{side[block]}</Fragment>)
          )}
          <ActivityCard />
          <Announcements items={home.announcements} firstWeek={firstWeek} canPost={canPost} />
        </aside>
      </div>
    </main>
  );
}
