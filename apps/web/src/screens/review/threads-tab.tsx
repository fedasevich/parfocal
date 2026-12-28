import { type Thread, useListThreads } from "@parfocal/api-client";
import { anchorWords } from "../../annotations/anchor-words.ts";
import { okData } from "../placeholder.tsx";

type LayerNameOf = (key: string) => string | undefined;

const noLayerName: LayerNameOf = () => undefined;

export const anchorLabel = (thread: Thread, layerName: LayerNameOf = noLayerName) =>
  anchorWords(thread.anchor, layerName).label;

export const anchorKind = (thread: Thread, layerName: LayerNameOf = noLayerName) =>
  anchorWords(thread.anchor, layerName).kind;

export const useSlideThreads = (taskId: string, slideId: string) =>
  okData(useListThreads(taskId, slideId, undefined, { query: { enabled: slideId !== "" } }).data) ??
  [];

export const openThreadCount = (threads: Thread[]) =>
  threads.filter((thread) => thread.resolved_at === null).length;

export const openThreadsWarning = (count: number, where: string) =>
  count === 0
    ? undefined
    : `${count} open thread${count === 1 ? "" : "s"} on ${where}. You can still submit.`;

export const useOpenThreadsWarning = (taskId: string, slideId: string) =>
  openThreadsWarning(openThreadCount(useSlideThreads(taskId, slideId)), "this slide");
