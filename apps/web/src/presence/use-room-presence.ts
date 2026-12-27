import {
  RoomClient,
  type RoomMessage,
  type RoomSignal,
  type SocketLike,
} from "@parfocal/edge/room-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readBuildConfig } from "../config.ts";
import { openFakeRoomSocket } from "./fake-room-socket.ts";
import { nextPresence, roomSocketUrl, type Sighting } from "./presence-state.ts";
import { roomAccess } from "./room-access.ts";
import { type Use, whileUsed } from "./while-used.ts";

const fake = readBuildConfig().fakeApi !== "off";
const fakeLifetimeSeconds = 300;
const nobody: ReadonlyMap<string, Sighting> = new Map();

export function useRoomEvents(
  room: string | null,
  me: string | undefined,
  onEvent: (event: RoomMessage) => void,
  onRefetch: () => void = () => undefined,
  onSignal: (signal: RoomSignal) => void = () => undefined,
): (signal: RoomSignal) => boolean {
  const handlers = useRef({ onEvent, onRefetch, onSignal });
  handlers.current = { onEvent, onRefetch, onSignal };
  const live = useRef<RoomClient | null>(null);
  useEffect(() => {
    if (room === null || me === undefined) return;
    let use: Use | null = null;
    const client = new RoomClient({
      url: roomSocketUrl(room, window.location),
      ticket: fake
        ? () => Promise.resolve({ token: me, lifetimeSeconds: fakeLifetimeSeconds })
        : () => roomAccess.ticket(room),
      open: fake
        ? openFakeRoomSocket
        : (url, protocols) => new WebSocket(url, protocols) as unknown as SocketLike,
      refetch: () => handlers.current.onRefetch(),
      onEvent: (event) => handlers.current.onEvent(event),
      onSignal: (signal) => {
        use?.touch();
        handlers.current.onSignal(signal);
      },
    });
    live.current = client;
    use = whileUsed({ start: () => client.start(), stop: () => client.stop() });
    return () => {
      live.current = null;
      use?.end();
    };
  }, [room, me]);
  return useCallback((signal: RoomSignal) => live.current?.send(signal) ?? false, []);
}

export function useRoomPresence(
  room: string | null,
  me: string | undefined,
): ReadonlyMap<string, Sighting> {
  const [held, setHeld] = useState<{ room: string | null; map: ReadonlyMap<string, Sighting> }>({
    room,
    map: nobody,
  });
  useRoomEvents(
    room,
    me,
    (event) =>
      setHeld((previous) => ({
        room,
        map: nextPresence(previous.room === room ? previous.map : nobody, event, me ?? ""),
      })),
    () => setHeld({ room, map: nobody }),
  );
  const present = held.room === room ? held.map : nobody;
  return present;
}
