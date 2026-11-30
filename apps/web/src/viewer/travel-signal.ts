import { useCallback, useSyncExternalStore } from "react";
import type { TravelState } from "./travel.ts";

export type ShownTravel = TravelState & { label: string };

type Channel = { value: ShownTravel | null; listeners: Set<() => void> };

const channels = new WeakMap<object, Channel>();

function channelOf(engine: object): Channel {
  const known = channels.get(engine);
  if (known) return known;
  const made: Channel = { value: null, listeners: new Set() };
  channels.set(engine, made);
  return made;
}

export function showTravel(engine: object, value: ShownTravel | null) {
  const channel = channelOf(engine);
  if (channel.value === value) return;
  channel.value = value;
  for (const listener of channel.listeners) listener();
}

export function useShownTravel(engine: object): ShownTravel | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      const channel = channelOf(engine);
      channel.listeners.add(listener);
      return () => channel.listeners.delete(listener);
    },
    [engine],
  );
  const get = useCallback(() => channelOf(engine).value, [engine]);
  return useSyncExternalStore(subscribe, get);
}
