import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  cancelNudge,
  getListTeamWorkloadQueryKey,
  nudgeReviewer,
  reassignSlides,
  type TeamReviewer,
  type TeamTask,
  type TeamWorkload,
  undoReassignment,
  useGetMe,
  useGetReviewTask,
  useListAvailability,
  useListReviewerWorkload,
  useListTeamWorkload,
} from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import type { PersonInfo } from "@parfocal/ui/components/person";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { Skeleton, SkeletonLine } from "@parfocal/ui/components/skeleton";
import { SkeletonZones } from "@parfocal/ui/components/skeleton-layouts";
import { TabCount, Tabs, TabsList, TabsTrigger } from "@parfocal/ui/components/tabs";
import { FilterChip } from "@parfocal/ui/components/tag";
import {
  ConfirmInButton,
  NudgeModal,
  PersonBlock,
  PersonTaskLine,
  ReassignModal,
  type ReassignWhat,
  type ReviewerStatus,
  statusWords,
  TeamNoMatch,
} from "@parfocal/ui/components/team";
import type { TokenItem } from "@parfocal/ui/components/token-field";
import { UndoToast } from "@parfocal/ui/components/undo-toast";
import { Zones } from "@parfocal/ui/components/zone";
import { useBusy } from "@parfocal/ui/hooks/use-busy";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import { useCanStartTask } from "../../viewer/start-task-with-slide.tsx";
import { andJoin, formatDayMonth, parseDay } from "../format.ts";
import { TaskTimingPanel } from "../kpi/task-timing-panel.tsx";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import { type DeletableTask, DeleteTaskModal } from "../project/delete-task-modal.tsx";
import { TaskDetailsDrawer } from "../project/task-details-drawer.tsx";
import { TaskRowMenu } from "../project/task-row-menu.tsx";
import { type TeamSearch, type TeamSort, type TeamState, teamState } from "./scenes.ts";
import {
  behindRows,
  dueText,
  firstName,
  headerLine,
  matchLoads,
  mostBehind,
  nudgeAllQuestion,
  nudgeMessage,
  nudgeTarget,
  type PersonLoad,
  personDetail,
  personLoads,
  projectLine,
  reassignTarget,
  reviewerDetail,
  sortLoads,
} from "./team-text.ts";

type Change = Partial<Pick<TeamSearch, "tab" | "project" | "reviewer" | "status" | "sort">>;

const statusChoices: ReviewerStatus[] = ["behind", "not-started", "on-track", "away", "done"];

type Modal =
  | { kind: "nudge"; taskId: string; userId: string; message: string }
  | {
      kind: "reassign";
      taskId: string;
      fromId: string;
      to: string | null;
      what: ReassignWhat;
      note: string;
    };

type Shown = { id: number; message: ReactNode; undo: () => Promise<unknown> };

const unknownPerson: PersonInfo = { name: "Unknown reviewer", initials: "?", color: "#64748b" };

export function TeamScreen({
  search,
  change,
}: {
  search: TeamSearch;
  change: (next: Change) => void;
}) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const teamQuery = useListTeamWorkload();
  const team = okData(teamQuery.data);
  const state = teamState(search, team);
  const people = usePeople();
  const me = okData(useGetMe().data)?.user_id;
  const workloadQuery = useListReviewerWorkload();
  const availabilityQuery = useListAvailability();
  const workload = okData(workloadQuery.data) ?? [];
  const availability = okData(availabilityQuery.data) ?? [];
  const peopleSettled = !workloadQuery.isPending && !availabilityQuery.isPending;
  const [modal, setModal] = useState<Modal | null>(null);
  const [asking, setAsking] = useState(false);
  const [nudging, runNudge] = useBusy();
  const [reassigning, runReassign] = useBusy();
  const [shown, setShown] = useState<Shown | null>(null);
  const [detailsOf, setDetailsOf] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DeletableTask | null>(null);
  const [seeded, setSeeded] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const person = (userId: string) => people(userId) ?? unknownPerson;
  const refresh = () => queryClient.invalidateQueries({ queryKey: getListTeamWorkloadQueryKey() });
  const taskOf = (taskId: string) => team?.open.find((task) => task.id === taskId);
  const rowOf = (task: TeamTask | undefined, userId: string) =>
    task?.reviewers.find((row) => row.user_id === userId);

  const nudgeFor = (task: TeamTask, row: TeamReviewer, asOf: string): Modal => ({
    kind: "nudge",
    taskId: task.id,
    userId: row.user_id,
    message: nudgeMessage(person(row.user_id).name, task, row, asOf),
  });

  const leastLoaded = (task: TeamTask, fromId: string) =>
    [...workload]
      .filter(
        (item) =>
          item.user_id !== fromId &&
          !task.reviewers.some((row) => row.user_id === item.user_id) &&
          !availability.some((absence) => absence.user_id === item.user_id),
      )
      .sort((a, b) => a.open_tasks - b.open_tasks)[0]?.user_id ?? null;

  const sceneKey = team && peopleSettled ? `${state.scene ?? ""}|${team.as_of}` : null;
  useEffect(() => {
    if (!team || sceneKey === null || sceneKey === seeded) return;
    setSeeded(sceneKey);
    const first = team.open.find((task) => task.id === state.task) ?? team.open[0];
    const behind = rowOf(first, state.focus ?? "") ?? (first ? mostBehind(first) : undefined);
    if (!first || !behind) return;
    if (state.scene === "nudge") setModal(nudgeFor(first, behind, team.as_of));
    if (state.scene === "reassign" || state.scene === "partial") {
      const partial = state.scene === "partial";
      setModal({
        kind: "reassign",
        taskId: first.id,
        fromId: behind.user_id,
        to: partial ? leastLoaded(first, behind.user_id) : null,
        what: partial ? "all" : "rest",
        note: "",
      });
    }
  });

  if (search.scene === "done") return <Navigate to="/my-work" replace />;

  if (!team) {
    return (
      <main className="flex min-h-0 flex-1 flex-col gap-(--density-flow-gap) px-8 pt-5.5 pb-4.5 pl-7">
        <header>
          <h1 className="m-0 text-page-title font-semibold tracking-[-0.01em] text-fg">
            <Trans>Team</Trans>
          </h1>
          <SkeletonLine width="18rem" className="mt-0.75 text-body-sm leading-[1.45]" />
        </header>
        <Tabs value="people">
          <TabsList variant="page">
            <TabsTrigger value="people" disabled>
              <Trans>People</Trans>
            </TabsTrigger>
            <TabsTrigger value="timing" disabled>
              <Trans>Timing</Trans>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div aria-hidden="true" className="grid gap-2.5">
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-72" />
            <Skeleton className="h-7 w-27" />
            <Skeleton className="h-7 w-30" />
          </div>
          <div className="flex items-center gap-1.5">
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-7 w-24" />
          </div>
        </div>
        <SkeletonZones label={t`Loading Team`} count={2} columns={1} fields={2} />
      </main>
    );
  }

  const show = (message: ReactNode, undo: () => Promise<unknown>) =>
    setShown({ id: Date.now(), message, undo });

  const sendNudge = async (task: TeamTask, userId: string, message: string) => {
    const sent = await nudgeReviewer(task.id, { user_id: userId, message });
    return sent.status === 201 ? sent.data : null;
  };

  const onSendNudge = async () => {
    if (modal?.kind !== "nudge") return;
    const task = taskOf(modal.taskId);
    if (!task) return;
    const sent = await sendNudge(task, modal.userId, modal.message);
    setModal(null);
    await refresh();
    if (!sent) return;
    show(t`Nudge sent to ${person(modal.userId).name}`, async () => {
      await cancelNudge(task.id, sent.id);
      await refresh();
    });
  };

  const onNudgeAll = async () => {
    const list = behindRows(team.open);
    const sent = await Promise.all(
      list.map(({ task, row }) =>
        sendNudge(task, row.user_id, nudgeMessage(person(row.user_id).name, task, row, team.as_of)),
      ),
    );
    await refresh();
    const names = [...new Set(list.map(({ row }) => person(row.user_id).name))];
    show(t`Nudge sent to ${andJoin(names)}`, async () => {
      await Promise.all(
        sent.flatMap((nudge) => (nudge ? [cancelNudge(nudge.task_id, nudge.id)] : [])),
      );
      await refresh();
    });
  };

  const onReassign = async () => {
    if (modal?.kind !== "reassign" || modal.to === null) return;
    const task = taskOf(modal.taskId);
    const to = modal.to;
    if (!task) return;
    const moved = await reassignSlides(task.id, {
      from_user_id: modal.fromId,
      to_user_id: to,
      what: modal.what === "all" ? "all" : "not-started",
      note: modal.note.trim() || null,
    });
    setModal(null);
    await refresh();
    if (moved.status !== 201) return;
    show(
      t`${moved.data.slides_moved} slides of ${task.code} moved to ${person(to).name}. Both are told by email.`,
      async () => {
        await undoReassignment(task.id, moved.data.id);
        await refresh();
      },
    );
  };

  const pool = team.open;
  const projects = [...new Map(pool.map((task) => [task.project.id, task.project])).values()];
  const reviewerIds = [
    ...new Set(pool.flatMap((task) => task.reviewers.map((row) => row.user_id))),
  ];
  const inProject = pool.filter((task) => !state.project || task.project.id === state.project);
  const allLoads = personLoads(pool, team.as_of);
  const nameOf = (userId: string) => person(userId).name;
  const searched = matchLoads(personLoads(inProject, team.as_of, state.reviewer), query, nameOf);
  const statusCount = (status: ReviewerStatus) =>
    searched.filter((load) => load.status === status).length;
  const loads = sortLoads(
    searched.filter((load) => !state.status || load.status === state.status),
    state.sort,
    nameOf,
  );
  const filtered = Boolean(state.project || state.reviewer || state.status || query.trim());
  const clear = () => {
    setQuery("");
    change({ project: undefined, reviewer: undefined, status: undefined });
  };

  const behind = behindRows(team.open);
  const behindNames = [...new Set(behind.map(({ row }) => firstName(person(row.user_id).name)))];
  const anyBehind = team.open.some((task) => task.reviewers.some((row) => row.status === "behind"));

  const modalTask = modal ? taskOf(modal.taskId) : undefined;
  const modalRow = modal
    ? rowOf(modalTask, modal.kind === "nudge" ? modal.userId : modal.fromId)
    : undefined;

  const candidates: TokenItem[] =
    modal?.kind === "reassign" && modalTask
      ? workload.map((item) => {
          const info = person(item.user_id);
          const absence = availability.find((entry) => entry.user_id === item.user_id);
          const dim =
            item.user_id === modal.fromId
              ? t`Has these slides now`
              : modalTask.reviewers.some((row) => row.user_id === item.user_id)
                ? t`Reviews this task`
                : undefined;
          return {
            id: item.user_id,
            name: info.name,
            person: info,
            ...(info.role ? { sub: info.role } : {}),
            ...(dim ? { dim } : {}),
            ...(absence?.until && !dim
              ? {
                  end: t`Away until ${formatDayMonth(parseDay(absence.until))}`,
                  endTone: "warn" as const,
                }
              : {}),
          };
        })
      : [];
  const pickedAbsence =
    modal?.kind === "reassign" && modal.to
      ? availability.find((entry) => entry.user_id === modal.to)
      : undefined;

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-(--density-flow-gap) px-8 pt-5.5 pb-4.5 pl-7">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-page-title font-semibold tracking-[-0.01em] text-fg">
            <Trans>Team</Trans>
          </h1>
          <p className="mt-0.75 mb-0 text-body-sm leading-[1.45] text-fg-dim">
            <Trans>Who is reviewing what · {headerLine(team)}</Trans>
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {state.tab === "people" ? (
            <ConfirmInButton
              label={t`Nudge all behind`}
              question={nudgeAllQuestion(behindNames, behind.length)}
              confirm="Yes, nudge"
              asking={asking}
              onAskingChange={setAsking}
              onConfirm={() => void onNudgeAll()}
              disabled={behind.length === 0}
              title={
                behind.length
                  ? t`Nudges ${andJoin(behindNames)}`
                  : anyBehind
                    ? t`Everyone behind was nudged`
                    : t`Nobody is behind right now`
              }
            />
          ) : null}
        </div>
      </header>
      <Tabs
        value={state.tab}
        onValueChange={(value) => {
          setAsking(false);
          setQuery("");
          change({
            tab: value as TeamState["tab"],
            project: undefined,
            reviewer: undefined,
            status: undefined,
          });
        }}
      >
        <TabsList variant="page" data-tour="team-tabs">
          <TabsTrigger value="people">
            <Trans>People</Trans>
            <TabCount>{allLoads.length}</TabCount>
          </TabsTrigger>
          <TabsTrigger value="timing" data-testid="team-timing-tab">
            <Icon name="clock" />
            <Trans>Timing</Trans>
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {state.tab === "timing" ? (
        <div className="min-h-0 flex-1 overflow-auto pb-2">
          <TaskTimingPanel />
        </div>
      ) : (
        <>
          <div className="grid flex-none gap-2.5" data-testid="team-toolbar">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-72 max-w-full">
                <Icon
                  name="search"
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-faint"
                />
                <Input
                  type="search"
                  aria-label={t`Search people, tasks or projects`}
                  placeholder={t`Search people, tasks or projects`}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-7 pl-8 text-caption"
                />
              </div>
              <FilterSelect
                label={t`Project`}
                value={state.project}
                options={projects.map((project) => ({ value: project.id, label: project.name }))}
                onChange={(project) => change({ project })}
              />
              <FilterSelect
                label={t`Person`}
                value={state.reviewer}
                options={reviewerIds.map((userId) => ({
                  value: userId,
                  label: person(userId).name,
                }))}
                onChange={(reviewer) => change({ reviewer })}
              />
              <span className="flex-1" />
              <SortSelect value={state.sort} onChange={(sort) => change({ sort })} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {statusChoices.map((status) => {
                const count = statusCount(status);
                if (count === 0 && state.status !== status) return null;
                return (
                  <FilterChip
                    key={status}
                    pressed={state.status === status}
                    onPressedChange={(on) => change({ status: on ? status : undefined })}
                    data-testid={`team-status-${status}`}
                  >
                    {statusWords[status]} <span className="font-mono tabular-nums">{count}</span>
                  </FilterChip>
                );
              })}
              <span className="ml-auto text-caption whitespace-nowrap text-fg-faint">
                {filtered ? (
                  <Trans>
                    {loads.length} of {allLoads.length} people
                  </Trans>
                ) : (
                  <Trans>{allLoads.length} people</Trans>
                )}
              </span>
              {filtered ? (
                <button
                  type="button"
                  onClick={clear}
                  className="cursor-pointer border-0 bg-transparent p-0 text-body-sm font-medium whitespace-nowrap text-accent hover:underline"
                >
                  <Trans>Clear filters</Trans>
                </button>
              ) : null}
            </div>
          </div>
          <Zones className="min-h-0 flex-1 overflow-auto pb-2">
            {loads.length === 0 ? (
              <TeamNoMatch onClear={clear}>{t`No person matches these filters.`}</TeamNoMatch>
            ) : (
              loads.map((load) => (
                <PersonLoadBlock
                  key={load.userId}
                  load={load}
                  team={team}
                  state={state}
                  me={me}
                  person={person}
                  onNudge={(task, row) => setModal(nudgeFor(task, row, team.as_of))}
                  onReassign={(task, row) =>
                    setModal({
                      kind: "reassign",
                      taskId: task.id,
                      fromId: row.user_id,
                      to: null,
                      what: "rest",
                      note: "",
                    })
                  }
                  onDetails={(taskId) => setDetailsOf(taskId)}
                  onDelete={(deletable) => setDeleting(deletable)}
                />
              ))
            )}
          </Zones>
        </>
      )}
      {modal?.kind === "nudge" && modalTask && modalRow ? (
        <NudgeModal
          open
          onOpenChange={(open) => {
            if (!open) setModal(null);
          }}
          subtitle={`${modalTask.code} · ${modalTask.name}`}
          person={person(modalRow.user_id)}
          done={modalRow.slides_done}
          of={modalRow.slides_assigned}
          message={modal.message}
          onMessageChange={(message) => setModal({ ...modal, message })}
          sending={nudging}
          onSend={() => void runNudge(onSendNudge)}
        />
      ) : null}
      {modal?.kind === "reassign" && modalTask && modalRow ? (
        <ReassignModal
          open
          onOpenChange={(open) => {
            if (!open) setModal(null);
          }}
          subtitle={`${modalTask.code} · ${modalTask.name}`}
          from={person(modalRow.user_id)}
          done={modalRow.slides_done}
          of={modalRow.slides_assigned}
          candidates={candidates}
          to={modal.to}
          onToChange={(to) => setModal({ ...modal, to })}
          toWarning={
            modal.to && pickedAbsence?.until
              ? t`${person(modal.to).name} is away until ${formatDayMonth(parseDay(pickedAbsence.until))}. The slides wait until then.`
              : undefined
          }
          what={modal.what}
          onWhatChange={(what) => setModal({ ...modal, what })}
          note={modal.note}
          onNoteChange={(note) => setModal({ ...modal, note })}
          reassigning={reassigning}
          onReassign={() => void runReassign(onReassign)}
        />
      ) : null}
      {deleting ? (
        <DeleteTaskModal
          task={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(gone) => {
            setDeleting(null);
            void refresh();
            showUndoToast({ message: t`${gone.code} was deleted` });
          }}
        />
      ) : null}
      {detailsOf ? (
        <TeamTaskDetailsDrawer taskId={detailsOf} onClose={() => setDetailsOf(null)} />
      ) : null}
      {shown ? (
        <div className="pointer-events-none fixed inset-x-0 top-14.5 z-60 flex justify-center">
          <div className="pointer-events-auto">
            <UndoToast
              key={shown.id}
              message={shown.message}
              onUndo={() => void shown.undo()}
              onExpire={() => setShown(null)}
            />
          </div>
        </div>
      ) : null}
    </main>
  );
}

function PersonLoadBlock({
  load,
  team,
  state,
  me,
  person,
  onNudge,
  onReassign,
  onDetails,
  onDelete,
}: {
  load: PersonLoad;
  team: TeamWorkload;
  state: TeamState;
  me: string | undefined;
  person: (userId: string) => PersonInfo;
  onNudge: (task: TeamTask, row: TeamReviewer) => void;
  onReassign: (task: TeamTask, row: TeamReviewer) => void;
  onDetails: (taskId: string) => void;
  onDelete: (deletable: DeletableTask) => void;
}) {
  const { t } = useLingui();

  const info = person(load.userId);
  const you = load.userId === me;
  const linked = load.tasks.some(({ task }) => task.id === state.task);
  const focused = linked && (state.focus === undefined || state.focus === load.userId);
  const [picked, setPicked] = useState<boolean | null>(null);
  const expanded = picked ?? focused;
  const nudge = you ? undefined : nudgeTarget(load);
  const reassign = reassignTarget(load);

  return (
    <PersonBlock
      person={info}
      you={you}
      done={load.done}
      of={load.assigned}
      status={load.status}
      detail={personDetail(load)}
      taskCount={load.tasks.length}
      highlight={focused && state.focus === load.userId}
      expanded={expanded}
      onToggle={() => setPicked(!expanded)}
      nudgeTitle={nudge ? t`Nudges ${firstName(info.name)} about ${nudge.task.code}` : undefined}
      onNudge={nudge ? () => onNudge(nudge.task, nudge.row) : undefined}
      onReassign={reassign ? () => onReassign(reassign.task, reassign.row) : undefined}
      aria-label={info.name}
    >
      {load.tasks.map(({ task, row }) => {
        const due = dueText(task, team.as_of);
        return (
          <PersonTaskLine
            key={task.id}
            code={task.code}
            title={task.name}
            project={projectLine(task)}
            due={due.due}
            dueIn={due.dueIn}
            overdue={due.overdue}
            done={row.slides_done}
            of={row.slides_assigned}
            last={reviewerDetail(row, team.as_of)}
            status={row.status}
            nudged={row.nudged_at !== null}
            highlight={state.task === task.id && (state.focus === undefined || focused)}
            menu={
              <TeamTaskLineMenu
                task={task}
                onNudge={
                  row.status !== "done" && row.status !== "away" && row.nudged_at === null && !you
                    ? () => onNudge(task, row)
                    : undefined
                }
                onReassign={row.status === "done" ? undefined : () => onReassign(task, row)}
                onDetails={() => onDetails(task.id)}
                onDelete={onDelete}
              />
            }
            hint={
              row.status === "away"
                ? t`${task.code} waits for ${firstName(info.name)}. Reassign if it cannot.`
                : undefined
            }
            aria-label={`${task.code} · ${task.name}`}
          />
        );
      })}
    </PersonBlock>
  );
}

function TeamTaskLineMenu({
  task,
  onNudge,
  onReassign,
  onDetails,
  onDelete,
}: {
  task: TeamTask;
  onNudge: (() => void) | undefined;
  onReassign: (() => void) | undefined;
  onDetails: () => void;
  onDelete: (deletable: DeletableTask) => void;
}) {
  const navigate = useNavigate();
  const detail = okData(useGetReviewTask(task.id).data);
  const mayManage = useCanStartTask(task.project.id, false);
  const firstSlide = detail?.slides[0]?.slide_id;
  const review = detail?.kind !== "annotate";
  return (
    <TaskRowMenu
      taskId={task.id}
      projectId={task.project.id}
      code={task.code}
      review={review}
      signedOff={false}
      firstSlide={firstSlide}
      testId="team-task-menu"
      onDetails={onDetails}
      onNudge={mayManage ? onNudge : undefined}
      onReassign={mayManage ? onReassign : undefined}
      onEdit={
        mayManage
          ? () => void navigate({ to: "/tasks/$taskId/edit", params: { taskId: task.id } })
          : undefined
      }
      onDelete={
        mayManage
          ? () =>
              onDelete({
                id: task.id,
                code: task.code,
                name: task.name,
                projectId: task.project.id,
              })
          : undefined
      }
    />
  );
}

function TeamTaskDetailsDrawer({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const detail = okData(useGetReviewTask(taskId).data);
  const mayManage = useCanStartTask(detail?.project_id ?? "", false);
  if (!detail) return null;
  return <TaskDetailsDrawer task={detail} mayManage={mayManage} onClose={onClose} />;
}

const allValue = "all";

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: { value: string; label: string }[];
  onChange: (value: string | undefined) => void;
}) {
  const current = options.find((option) => option.value === value);
  return (
    <Select
      value={value ?? allValue}
      onValueChange={(next) =>
        onChange(next === allValue || next === null ? undefined : String(next))
      }
    >
      <SelectTrigger size="sm" aria-label={label}>
        <SelectValue>
          {label}: {current?.label ?? "all"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        <SelectItem value={allValue}>all</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const sortChoices = lazySortLabels();

function lazySortLabels() {
  return [
    { value: "attention", label: () => t`Needs attention first` },
    { value: "left", label: () => t`Most slides left` },
    { value: "name", label: () => t`Name` },
  ] as const;
}

function SortSelect({
  value,
  onChange,
}: {
  value: TeamSort;
  onChange: (value: TeamSort | undefined) => void;
}) {
  const { t } = useLingui();
  const current = sortChoices.find((choice) => choice.value === value) ?? sortChoices[0];
  return (
    <Select
      value={value}
      onValueChange={(next) => onChange(next === "attention" || next === null ? undefined : next)}
    >
      <SelectTrigger size="sm" aria-label={t`Sort people`}>
        <SelectValue>{current.label()}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        {sortChoices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label()}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
