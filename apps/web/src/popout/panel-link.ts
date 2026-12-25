import { useListDecisions } from "@parfocal/api-client";
import { useEffect, useRef } from "react";
import { okData } from "../screens/placeholder.tsx";

type PanelMessage =
  | { type: "hello" }
  | { type: "bye" }
  | { type: "object"; object: string }
  | { type: "decisions" };

const channelName = (taskId: string, slideId: string) => `parfocal-panel:${taskId}:${slideId}`;

export function PanelLink({
  taskId,
  slideId,
  object,
  panelOnly,
  onObject,
  onPanelClosed,
}: {
  taskId: string;
  slideId: string;
  object: string | null;
  panelOnly: boolean;
  onObject: (object: string) => void;
  onPanelClosed: () => void;
}) {
  const decisions = useListDecisions(taskId, slideId);
  const listed = okData(decisions.data);
  const answers =
    listed === undefined
      ? null
      : listed
          .map((item) => [item.object, item.answer, item.note, ...item.reasons].join("\n"))
          .sort()
          .join("\n\n");
  const latest = useRef({ object, onObject, onPanelClosed, refetch: decisions.refetch });
  latest.current = { object, onObject, onPanelClosed, refetch: decisions.refetch };
  const channel = useRef<BroadcastChannel | null>(null);
  const known = useRef(object);

  useEffect(() => {
    const opened = new BroadcastChannel(channelName(taskId, slideId));
    const send = (message: PanelMessage) => opened.postMessage(message);
    channel.current = opened;
    opened.onmessage = (event: MessageEvent<PanelMessage>) => {
      const now = latest.current;
      const message = event.data;
      if (message.type === "hello" && now.object !== null) {
        send({ type: "object", object: now.object });
      }
      if (message.type === "bye" && !panelOnly) now.onPanelClosed();
      if (message.type === "decisions") void now.refetch();
      if (message.type === "object" && message.object !== now.object) {
        known.current = message.object;
        now.onObject(message.object);
      }
    };
    const leave = () => send({ type: "bye" });
    if (panelOnly) {
      send({ type: "hello" });
      window.addEventListener("pagehide", leave);
    }
    return () => {
      window.removeEventListener("pagehide", leave);
      opened.close();
      channel.current = null;
    };
  }, [taskId, slideId, panelOnly]);

  useEffect(() => {
    if (object === null || object === known.current) return;
    known.current = object;
    channel.current?.postMessage({ type: "object", object } satisfies PanelMessage);
  }, [object]);

  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (answers === null || answers === sent.current) return;
    const first = sent.current === null;
    sent.current = answers;
    if (!first) channel.current?.postMessage({ type: "decisions" } satisfies PanelMessage);
  }, [answers]);

  return null;
}
