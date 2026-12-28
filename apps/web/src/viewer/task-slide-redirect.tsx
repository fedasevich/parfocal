import { useLingui } from "@lingui/react/macro";
import {
  getListMyReviewTasksQueryKey,
  type MyTask,
  type ReviewTaskDetail,
  useGetReviewTask,
} from "@parfocal/api-client";
import { Loader } from "@parfocal/ui/components/loader";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { okData } from "../screens/placeholder.tsx";
import type { SlideSearch } from "../search/route-searches.ts";
import { joinedMyTasks, myTasksAskedAhead, slideEntered } from "../session/ask-ahead.ts";
import { NotFoundPage, ServerErrorPage } from "../shell/issue-pages.tsx";
import { slidePath } from "../shell/slide-link.ts";
import { openSlideEarly } from "./load-engine.ts";
import type { LivePlace } from "./old-scenes.ts";
import { refusedByServer } from "./refused-by-server.ts";
import { startingModeOf } from "./viewer-mode.ts";

export function firstOpenSlide(
  task: ReviewTaskDetail | undefined,
  mine: readonly MyTask[] | undefined,
): string | undefined {
  if (task === undefined) return undefined;
  const slides = task.slides.map((slide) => slide.slide_id);
  const next = mine?.find((candidate) => candidate.id === task.id)?.next_slide_id;
  return next && slides.includes(next) ? next : slides[0];
}

export function TaskSlideRedirect({
  taskId,
  slideId,
  place,
}: {
  taskId: string;
  slideId: string | undefined;
  place: LivePlace;
}) {
  const { t } = useLingui();
  const given = useLocation({ select: (location) => location.search }) as Record<string, unknown>;
  const query = useGetReviewTask(taskId);
  const task = okData(query.data);
  const arrived = useLocation({ select: (location) => location.state.__TSR_key ?? "" });
  const [held, setHeld] = useState<string | null>(null);
  if (slideId === undefined && held === null) setHeld(arrived);
  if (slideId !== undefined && held !== null) setHeld(null);
  const visit = held ?? arrived;
  const client = useQueryClient();
  const mine = useQuery({
    queryKey: [...getListMyReviewTasksQueryKey(), "open-slide", taskId, visit],
    queryFn: () => myTasksAskedAhead(() => joinedMyTasks(client)),
    enabled: slideId === undefined,
    staleTime: 0,
    gcTime: 0,
  });
  useEffect(() => {
    if (slideId === undefined) return;
    openSlideEarly(slideId, "enter");
    slideEntered({ slideId, taskId });
  }, [slideId, taskId]);
  const choosing = slideId === undefined && mine.isPending;
  const slide = slideId ?? firstOpenSlide(task, okData(mine.data));
  if (task === undefined && !query.isPending) {
    return refusedByServer(query.error) ? <NotFoundPage /> : <ServerErrorPage />;
  }
  if (task !== undefined && !choosing && slide === undefined) {
    return <Navigate to="/projects/$projectId" params={{ projectId: task.project_id }} replace />;
  }
  if (task === undefined || choosing || slide === undefined) {
    return <Loader label={t`Loading the review`} size="page" />;
  }
  const { slide: _slide, submitted: _submitted, scene: _scene, ...kept } = given;
  const search = Object.fromEntries(
    Object.entries({
      ...place,
      ...kept,
      task: taskId,
      mode: place.mode === "guided" || task.kind === "annotate" ? startingModeOf(task) : place.mode,
      tab: kept["tab"] === "review" ? "objects" : (kept["tab"] ?? place.tab),
    }).filter(([, value]) => value !== undefined),
  ) as unknown as SlideSearch;
  return (
    <Navigate
      to={slidePath}
      params={{ projectId: task.project_id, slideId: slide }}
      search={search}
      replace
    />
  );
}
