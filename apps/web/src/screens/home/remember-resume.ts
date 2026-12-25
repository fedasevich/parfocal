import {
  ApiError,
  getGetMyHomeQueryKey,
  type ResumeChange,
  setMyResume,
} from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";

export const resumeWriteDelayMs = 400;

export const placeWriteDelayMs = 5000;

const refused = new Set<string>();

export function resumeKey(change: ResumeChange) {
  const camera = change.camera;
  return [
    change.task_id,
    change.slide_id,
    change.mode,
    change.object_id ?? "",
    camera ? [camera.x, camera.y, camera.z].map((value) => value.toFixed(4)).join(",") : "",
  ].join("|");
}

function send(change: ResumeChange, onSaved: () => void) {
  const place = `${change.task_id}|${change.slide_id}`;
  if (refused.has(place)) return;
  setMyResume(change, { keepalive: true }).then(onSaved, (error: unknown) => {
    if (error instanceof ApiError && error.status === 404) refused.add(place);
  });
}

type ResumePlace = NonNullable<ResumeChange["camera"]>;

export function useRememberResume(
  change: ResumeChange | null,
): (slideId: string, place: ResumePlace) => void {
  const queryClient = useQueryClient();
  const latest = useRef<ResumeChange | null>(null);
  const moved = useRef<{ readonly slideId: string; readonly place: ResumePlace } | null>(null);
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; at: number } | null>(null);
  const key = change?.task_id && change.slide_id ? resumeKey(change) : null;
  latest.current = key === null ? null : change;
  const write = useCallback((onSaved: () => void) => {
    if (pending.current === null) return;
    clearTimeout(pending.current.timer);
    pending.current = null;
    const now = latest.current;
    if (now === null) return;
    const place = moved.current?.slideId === now.slide_id ? moved.current.place : now.camera;
    send({ ...now, camera: place ?? null }, onSaved);
  }, []);
  const schedule = useCallback(
    (delay: number) => {
      const at = Date.now() + delay;
      if (pending.current !== null) {
        if (pending.current.at <= at) return;
        clearTimeout(pending.current.timer);
      }
      const timer = setTimeout(
        () =>
          write(() => {
            void queryClient.invalidateQueries({
              queryKey: getGetMyHomeQueryKey(),
              refetchType: "none",
            });
          }),
        delay,
      );
      pending.current = { timer, at };
    },
    [queryClient, write],
  );
  useEffect(() => {
    if (key !== null) schedule(resumeWriteDelayMs);
  }, [key, schedule]);
  useEffect(() => {
    const flush = () => write(() => undefined);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [write]);
  return useCallback(
    (slideId: string, place: ResumePlace) => {
      if (latest.current?.slide_id !== slideId) return;
      moved.current = { slideId, place };
      schedule(placeWriteDelayMs);
    },
    [schedule],
  );
}
