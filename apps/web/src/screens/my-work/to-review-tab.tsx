import { plural, t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type InboxItem,
  type MyAdjudication,
  type MyTask,
  type ResumeTarget,
  useGetMyHome,
  useListNotifications,
  useListProjects,
} from "@parfocal/api-client";
import { Banner, EmptyLine } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { SectionHeading } from "@parfocal/ui/components/page-header";
import { PersonAvatar } from "@parfocal/ui/components/person";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { ObjectIdTag, StatusTag } from "@parfocal/ui/components/tag";
import { ZoneButton, ZoneHero } from "@parfocal/ui/components/zone";
import { now } from "../../clock.ts";
import { payloadText } from "../../shell/bell.tsx";
import { destinations } from "../../shell/destinations.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { andJoin, formatDue, percent, relativeTime } from "../format.ts";
import { projectColour } from "../palette.ts";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { useSlideProgress } from "../slide-progress.ts";
import { SlideThumb } from "../slide-thumb.tsx";
import { FinishedSection } from "./finished-section.tsx";
import { PreviewPanel, ThreadsValue, useOpenThreads } from "./parts.tsx";
import { minutesLeft, slidePosition } from "./review-progress.ts";
import { TaskCard } from "./task-card.tsx";
import {
  activeTasks,
  continuePath,
  countStarted,
  heroTaskOf,
  reviewRow,
  startedResume,
  workText,
} from "./to-review-rows.ts";

export { activeTasks };

export const adjudicationKey = (item: MyAdjudication) => `adj-${item.id}`;

const timeLeft = (minutes: number) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return t`about ${rest} min left`;
  return rest === 0 ? t`about ${hours} h left` : t`about ${hours} h ${rest} min left`;
};

function ContinueHero({ task, resume }: { task: MyTask; resume: ResumeTarget }) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const open = () => void goTo(continuePath(task, resume));
  const count = task.kind === "count";
  const minutes = count ? null : minutesLeft(task.slides_submitted, task.slides_assigned);
  return (
    <ZoneHero
      highlight
      className="max-[1240px]:grid-cols-[120px_minmax(0,1fr)]"
      data-vt-source=""
      media={
        <SlideThumb
          slideId={resume.slide_id}
          file={resume.slide_label}
          className="min-h-[150px] size-full"
        />
      }
      title={task.name}
      actions={
        <Button variant="primary" onClick={open}>
          {count ? (
            <Trans>
              Continue counting <Keycap keys="↵" />
            </Trans>
          ) : (
            <Trans>
              Continue reviewing <Keycap keys="↵" />
            </Trans>
          )}
        </Button>
      }
    >
      <p className="m-0">
        <Trans>
          Slide {slidePosition(resume.position, task.slides_assigned)} of {task.slides_assigned}
        </Trans>
        {minutes === null || minutes === 0 ? "" : ` · ${timeLeft(minutes)}`}
        {task.due_on ? t` · due ${formatDue(task.due_on)}` : ""}
      </p>
      <ProgressBar
        value={percent(task.slides_submitted, task.slides_assigned)}
        aria-label={t`${task.slides_submitted} of ${plural(task.slides_assigned, { one: "# slide", other: "# slides" })}`}
      />
    </ZoneHero>
  );
}

function MentionRow({ item }: { item: InboxItem }) {
  const { t } = useLingui();
  const people = usePeople();
  const goTo = useGoTo();
  const actor = people(payloadText(item, "actor_user_id"));
  const objectId = payloadText(item, "object_id") ?? "";
  const quote = payloadText(item, "quote") ?? "";
  const said = quote ? `${quote[0]?.toLowerCase() ?? ""}${quote.slice(1)}` : "";
  const slideLabel = payloadText(item, "slide_label") ?? "";
  return (
    <ZoneButton
      onClick={() => void goTo(item.link)}
      className="grid grid-cols-[26px_1fr] gap-2.5 px-3 py-(--density-item-y) text-body-sm text-fg-dim"
    >
      <PersonAvatar person={actor} size={26} />
      <div>
        <b className="text-fg">{actor?.name ?? t`Someone`}</b>{" "}
        {item.kind === "mention" ? (
          <Trans>mentioned you</Trans>
        ) : (
          <Trans>replied in a thread</Trans>
        )}
        {objectId ? (
          <>
            {" "}
            <Trans>about</Trans> <ObjectIdTag>{objectId}</ObjectIdTag>
          </>
        ) : null}
        {slideLabel ? (
          <>
            {" "}
            <Trans>
              on <span data-phi="">{slideLabel}</span>
            </Trans>
          </>
        ) : null}
        {said ? <>: {said}</> : null}
        <small className="mt-0.75 block text-caption text-fg-dim">
          {relativeTime(new Date(item.created_at), now())}
        </small>
      </div>
    </ZoneButton>
  );
}

function SideColumn({ hasAdjudications }: { hasAdjudications: boolean }) {
  const { t } = useLingui();

  const mentions =
    okData(useListNotifications({ kind: ["mention", "reply"] }).data)?.notifications ?? [];
  return (
    <div className="flex flex-col gap-3">
      <SectionHeading>
        <Trans>Mentions and replies</Trans>
      </SectionHeading>
      {mentions.length > 0 ? (
        mentions.map((item) => <MentionRow key={item.id} item={item} />)
      ) : (
        <span className="text-body-sm text-fg-dim">
          <Trans>Nothing new for you.</Trans>
        </span>
      )}
      <Banner tone="info" inline>
        {hasAdjudications
          ? t`Reviewers stay anonymous to you in the adjudicator view, so each decision is about the tissue.`
          : t`Each slide saves as you go. Nothing is lost if you close the tab or get called away.`}
      </Banner>
    </div>
  );
}

function TaskPreview({
  task,
  resume,
  onClose,
}: {
  task: MyTask;
  resume: ResumeTarget | null;
  onClose: () => void;
}) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const here = startedResume(task, resume);
  const slideId = here?.slide_id ?? task.next_slide_id ?? undefined;
  const progress = useSlideProgress(task.id, slideId);
  const count = task.kind === "count";
  const started = task.slides_submitted > 0 || countStarted(task);
  const startLabel = count
    ? started
      ? t`Continue counting`
      : t`Start counting`
    : started
      ? t`Continue in guided review`
      : t`Start in guided review`;
  const threads = useOpenThreads(here ? slideId : undefined);
  const guided = () =>
    void goTo(here ? continuePath(task, here) : destinations.guided(task.id, slideId));
  return (
    <PreviewPanel
      slideId={slideId}
      title={here ? `${here.slide_label}` : task.code}
      subtitle={task.project.name}
      progress={progress}
      facts={[
        { icon: "users", label: t`Task`, value: `${task.code} · ${task.name}` },
        ...(task.due_on
          ? [{ icon: "calendar" as const, label: "Due", value: formatDue(task.due_on) }]
          : []),
        { icon: "target", label: count ? t`To do` : t`To check`, value: workText(task) },
        {
          icon: "slides",
          label: t`Where`,
          value: here
            ? t`Slide ${slidePosition(here.position, task.slides_assigned)} of ${task.slides_assigned}, folder ${here.folder_name}`
            : countStarted(task)
              ? t`${task.slides_submitted} of ${task.slides_assigned} slides submitted`
              : t`Slide 1 of ${task.slides_assigned}, not started`,
        },
        {
          icon: "comment",
          label: t`Open comments`,
          value: <ThreadsValue anchors={threads.map((thread) => thread.anchor)} />,
        },
      ]}
      about={task.description ?? undefined}
      main={{
        label: startLabel,
        run: guided,
      }}
      full={
        slideId && !count
          ? () => void goTo(destinations.slide(task.project.id, slideId, task.id))
          : undefined
      }
      onClose={onClose}
    />
  );
}

function AdjudicationPreview({ item, onClose }: { item: MyAdjudication; onClose: () => void }) {
  const { t } = useLingui();

  const goTo = useGoTo();
  return (
    <PreviewPanel
      slideId={item.slide_id}
      title={item.slide_label}
      subtitle={item.project.name}
      facts={[
        { icon: "users", label: t`Task`, value: `${item.task_code} · ${item.task_name}` },
        {
          icon: "slides",
          label: t`Where`,
          value: `${andJoin(item.objects)} queued for you`,
        },
      ]}
      main={{
        label: item.decided > 0 ? t`Continue deciding` : t`Start deciding`,
        run: () => void goTo(destinations.adjudicate(item.task_id)),
      }}
      onClose={onClose}
    />
  );
}

export function ToReviewTab({
  tasks,
  adjudications,
  selected,
  onSelect,
}: {
  tasks: MyTask[];
  adjudications: MyAdjudication[];
  selected: string | undefined;
  onSelect: (key: string | undefined) => void;
}) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const people = usePeople();
  const resume = okData(useGetMyHome().data)?.resume ?? null;
  const projects = okData(useListProjects().data) ?? [];
  const colourOf = (id: string) =>
    projectColour(projects.find((project) => project.id === id)?.colour ?? 0);
  const active = activeTasks(tasks);
  const heroTask = heroTaskOf(active, resume);
  const previewTask = active.find((task) => task.id === selected);
  const previewAdjudication = adjudications.find((item) => adjudicationKey(item) === selected);
  const close = () => onSelect(undefined);
  const preview = previewTask ? (
    <TaskPreview task={previewTask} resume={resume} onClose={close} />
  ) : previewAdjudication ? (
    <AdjudicationPreview item={previewAdjudication} onClose={close} />
  ) : null;
  return (
    <div className={`grid gap-6 ${preview ? "grid-cols-[1fr_360px]" : "grid-cols-[1fr_340px]"}`}>
      <div className="flex flex-col gap-3">
        {heroTask && resume ? (
          <>
            <SectionHeading>
              <Trans>Continue where you left off</Trans>
            </SectionHeading>
            <ContinueHero task={heroTask} resume={resume} />
          </>
        ) : null}
        <SectionHeading>
          <Trans>Your tasks</Trans>
        </SectionHeading>
        {active.length === 0 && adjudications.length === 0 ? (
          <EmptyLine>
            <Trans>Nothing to review. New tasks show here.</Trans>
          </EmptyLine>
        ) : (
          <ul aria-label={t`Your tasks`} className="m-0 flex list-none flex-col gap-3 p-0">
            {adjudications.map((item) => {
              const asker = people(item.asked_by_user_id)?.name ?? "the researcher";
              const total = item.objects.length;
              const allDone = item.decided >= total;
              return (
                <TaskCard
                  key={item.id}
                  selected={selected === adjudicationKey(item)}
                  colour={colourOf(item.project.id)}
                  title={plural(total, {
                    one: `Decide # object on ${item.task_code}`,
                    other: `Decide # objects on ${item.task_code}`,
                  })}
                  sub={t`${item.project.name} · asked by ${asker} · ${andJoin(item.objects)} on ${item.slide_label}`}
                  progress={{
                    value: percent(item.decided, total),
                    label: t`${item.decided} of ${plural(total, { one: "# object", other: "# objects" })} decided`,
                  }}
                  tags={
                    <StatusTag tone={allDone ? "ok" : "accent"}>
                      {allDone ? t`All decided` : t`Adjudication`}
                    </StatusTag>
                  }
                  action={{
                    label: allDone ? t`Open` : item.decided > 0 ? t`Continue` : t`Start`,
                    primary: !allDone,
                    run: () => void goTo(destinations.adjudicate(item.task_id)),
                  }}
                  onSelect={() => onSelect(adjudicationKey(item))}
                />
              );
            })}
            {active.map((task) => {
              const row = reviewRow(task, people(task.created_by_user_id)?.name, resume);
              if (!row) return null;
              return (
                <TaskCard
                  key={task.id}
                  selected={selected === task.id}
                  colour={colourOf(task.project.id)}
                  title={row.title}
                  sub={row.sub}
                  description={row.description}
                  progress={row.progress}
                  tags={row.tags.map((tag) => (
                    <StatusTag key={tag.label} tone={tag.tone}>
                      {tag.label}
                    </StatusTag>
                  ))}
                  action={{
                    label: row.action.label,
                    primary: row.action.primary,
                    run: () => void goTo(row.action.path),
                  }}
                  onSelect={() => onSelect(task.id)}
                />
              );
            })}
          </ul>
        )}
        <FinishedSection />
      </div>
      {preview ?? <SideColumn hasAdjudications={adjudications.length > 0} />}
    </div>
  );
}
