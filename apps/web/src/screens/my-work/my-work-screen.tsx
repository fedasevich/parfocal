import { Trans, useLingui } from "@lingui/react/macro";
import {
  useGetMe,
  useGetMyHome,
  useListMyAdjudications,
  useListMyReviewTasks,
  useListMySlides,
} from "@parfocal/api-client";
import { PageHeader } from "@parfocal/ui/components/page-header";
import { SkeletonRows } from "@parfocal/ui/components/skeleton";
import { SkeletonZone } from "@parfocal/ui/components/skeleton-layouts";
import { TabCount, Tabs, TabsList, TabsTrigger } from "@parfocal/ui/components/tabs";
import { useEffect } from "react";
import { now } from "../../clock.ts";
import { destinations } from "../../shell/destinations.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { useWorklistLive } from "../../worklist-live/use-worklist-live.ts";
import { formatLongDay, plural } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { AllSlidesTab } from "./all-slides-tab.tsx";
import { ignoresListKeys, listMove, onListRow, slideOpenPath } from "./list-keys.ts";
import type { MyWorkState, MyWorkTab } from "./scenes.ts";
import { slideQuery } from "./slide-filters.ts";
import { continuePath, continuesHero, heroPath, openAdjudications } from "./to-review-rows.ts";
import { activeTasks, adjudicationKey, ToReviewTab } from "./to-review-tab.tsx";

type Change = Partial<Omit<MyWorkState, "q" | "filters">> & {
  q?: string | undefined;
  filters?: MyWorkState["filters"];
};

export function MyWorkScreen({
  state,
  change,
}: {
  state: MyWorkState;
  change: (next: Change) => void;
}) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const tasksQuery = useListMyReviewTasks();
  const adjudicationsQuery = useListMyAdjudications();
  const tasks = okData(tasksQuery.data) ?? [];
  const adjudications = openAdjudications(okData(adjudicationsQuery.data) ?? []);
  const slides = okData(useListMySlides(slideQuery(state.filters, state.q)).data)?.slides ?? [];
  const me = okData(useGetMe().data);
  useWorklistLive(me?.user_id);
  const everySlideQuery = useListMySlides();
  const everySlide = okData(everySlideQuery.data)?.slides ?? [];
  const loading =
    state.tab === "review"
      ? tasksQuery.isPending || adjudicationsQuery.isPending
      : everySlideQuery.isPending;
  const active = activeTasks(tasks);
  const needed = state.tab === "review" ? [tasksQuery, adjudicationsQuery] : [everySlideQuery];
  const failed = !loading && needed.some(failedToLoad);
  const resume = okData(useGetMyHome().data)?.resume ?? null;
  const hero = state.tab === "review" ? heroPath(active, resume) : undefined;
  const toReview = active.length + adjudications.length;
  const reviewRows = [
    ...adjudications.map((item) => ({
      key: adjudicationKey(item),
      path: destinations.adjudicate(item.task_id),
    })),
    ...active.map((task) => ({
      key: task.id,
      path: continuePath(task, resume),
    })),
  ];
  const rows =
    state.tab === "all"
      ? slides.map((row) => ({ key: row.id, path: slideOpenPath(row, me?.user_id) }))
      : reviewRows;
  const rowKeys = rows.map((row) => row.key);
  const firstKey = rowKeys[0];
  const wantsPreview = state.scene === "preview" || state.scene === "allpreview";
  useEffect(() => {
    if (wantsPreview && state.sel === undefined && firstKey !== undefined) {
      change({ sel: firstKey });
    }
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || ignoresListKeys(event.target, event.key)) return;
      const move = listMove(event, rowKeys, state.sel);
      if (move === undefined && hero && continuesHero(event, state.sel, onListRow(event.target))) {
        event.preventDefault();
        void goTo(hero);
        return;
      }
      if (move === undefined) return;
      event.preventDefault();
      if (move.kind === "clear") change({ sel: undefined });
      if (move.kind === "select") change({ sel: move.sel });
      if (move.kind === "open") {
        const row = rows.find((candidate) => candidate.key === state.sel);
        if (row) void goTo(row.path);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (state.sel === undefined) return;
    document
      .querySelector(
        "main [aria-selected='true']:not([role='tab']), main [data-list-row][aria-pressed='true']",
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [state.sel]);
  const today = formatLongDay(now());
  const toDecide = adjudications.reduce((sum, item) => sum + item.objects.length - item.decided, 0);
  const toCount = active.filter((task) => task.kind === "count").length;
  const reviewing = active.length - toCount;
  const subtitle = [
    today,
    ...(reviewing > 0 || toCount === 0 ? [t`${plural(reviewing, "task")} to review`] : []),
    ...(toCount > 0 ? [t`${plural(toCount, "task")} to count`] : []),
    ...(toDecide > 0 ? [t`${plural(toDecide, "object")} to decide`] : []),
  ].join(" · ");
  const known = (query: { data: { status: number } | undefined }) => query.data?.status === 200;
  const reviewKnown = known(tasksQuery) && known(adjudicationsQuery);
  const tabLabel = (label: string, count: number | undefined) => (
    <>
      {label}
      {count === undefined ? null : <TabCount>{count}</TabCount>}
    </>
  );
  return (
    <main className="flex min-h-0 flex-col gap-(--density-flow-gap) px-8 pt-5.5 pb-4.5 pl-7">
      <PageHeader title={<Trans>My work</Trans>} lead={reviewKnown ? subtitle : today} />
      <Tabs
        value={state.tab}
        onValueChange={(value) =>
          change({
            tab: value as MyWorkTab,
            sel: undefined,
            scene: value === "review" && state.scene === "anna" ? "anna" : undefined,
          })
        }
      >
        <TabsList variant="page" data-tour="my-work-tabs">
          <TabsTrigger value="review">
            {tabLabel(t`To review`, reviewKnown ? toReview : undefined)}
          </TabsTrigger>
          <TabsTrigger value="all">
            {tabLabel(t`All slides`, known(everySlideQuery) ? slides.length : undefined)}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex min-h-0 flex-col gap-3">
        {loading ? (
          <div
            className={
              state.tab === "review" ? "grid grid-cols-[1fr_340px] items-start gap-6" : "grid"
            }
          >
            <div
              data-testid="work-skeleton-list"
              className="rounded-zone border border-line bg-surf-panel"
            >
              <SkeletonRows label={t`Loading your work`} rows={6} columns={4} />
            </div>
            {state.tab === "review" ? (
              <SkeletonZone data-testid="work-skeleton-side" fields={3} />
            ) : null}
          </div>
        ) : null}
        {failed ? (
          <LoadFailed title={<Trans>Your work could not load</Trans>} queries={needed} />
        ) : null}
        {loading || failed ? null : state.tab === "review" ? (
          <ToReviewTab
            tasks={tasks}
            adjudications={adjudications}
            selected={state.sel}
            onSelect={(sel) => change({ sel })}
          />
        ) : null}
        {!loading && !failed && state.tab === "all" ? (
          <AllSlidesTab
            rows={slides}
            everyRow={everySlide}
            tasks={tasks}
            filters={state.filters}
            onFilters={(filters) => change({ filters, sel: undefined })}
            query={state.q}
            onQuery={(q) => change({ q: q || undefined })}
            selected={state.sel}
            onSelect={(sel) => change({ sel })}
          />
        ) : null}
      </div>
    </main>
  );
}
