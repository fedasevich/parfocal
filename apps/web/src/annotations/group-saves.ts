import type { AnnotationDocument } from "./document.ts";
import type { SaveQueue } from "./save-queue.ts";
import {
  type LayerGroups,
  layerGroupsOf,
  type SavedRemotes,
  versionOfGroups,
} from "./saved-groups.ts";

type Answer = { readonly status: number; readonly data: unknown };

type Write = (body: LayerGroups, version: string | null) => Promise<Answer>;

type ShapeQueue = Pick<SaveQueue<unknown>, "status" | "subscribe">;

export type GroupSaves = {
  known: boolean;
  saved: string | null;
  version: string | null;
  readonly reset: () => void;
  readonly expect: (waiting: boolean) => void;
  readonly status: () => { readonly waiting: number };
  readonly subscribe: (listener: () => void) => () => void;
  readonly unsaved: (body: LayerGroups) => boolean;
  readonly write: (body: LayerGroups, stale?: () => boolean) => Promise<Answer | null>;
  readonly finish: (
    shapes: ShapeQueue,
    document: AnnotationDocument,
    remotes: SavedRemotes,
  ) => Promise<boolean>;
};

const nothingWaits = { waiting: 0 };
const groupsWait = { waiting: 1 };

function allSaved(shapes: ShapeQueue): Promise<void> {
  return new Promise((resolve) => {
    let stop: () => void = () => undefined;
    const look = () => {
      if (shapes.status().waiting > 0) return;
      stop();
      resolve();
    };
    stop = shapes.subscribe(look);
    look();
  });
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createGroupSaves(
  send: Write,
  refusedStatus: (error: unknown) => number | null,
  retryMs: number,
): GroupSaves {
  const listeners = new Set<() => void>();
  let status = nothingWaits;
  let writing: Promise<unknown> = Promise.resolve();

  const expect = (waiting: boolean) => {
    const next = waiting ? groupsWait : nothingWaits;
    if (next === status) return;
    status = next;
    for (const listener of listeners) listener();
  };

  const saves: GroupSaves = {
    known: true,
    saved: null,
    version: null,
    reset: () => {
      saves.known = true;
      saves.saved = null;
      saves.version = null;
      expect(false);
    },
    expect,
    status: () => status,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    unsaved: (body) => {
      const empty = body.groups?.length === 0 && body.items?.length === 0;
      if (saves.known && saves.saved === null && empty) return false;
      return JSON.stringify(body) !== saves.saved;
    },
    write: (body, stale = () => false) => {
      const before = writing;
      const run = async () => {
        await before;
        if (stale()) return null;
        const answer = await send(body, saves.version);
        if (answer.status === 200) {
          saves.saved = JSON.stringify(body);
          saves.version = versionOfGroups(answer.data as LayerGroups);
        }
        return answer;
      };
      const mine = run();
      writing = mine.catch(() => undefined);
      return mine;
    },
    finish: async (shapes, document, remotes) => {
      await allSaved(shapes);
      await writing;
      let kept = true;
      while (saves.known) {
        const body = layerGroupsOf(document, remotes);
        if (!saves.unsaved(body)) break;
        try {
          const answer = await saves.write(body);
          if (answer === null || answer.status < 500) {
            kept = answer?.status === 200;
            break;
          }
        } catch (error) {
          if (refusedStatus(error) !== null) {
            kept = false;
            break;
          }
        }
        await pause(retryMs);
      }
      expect(false);
      return kept;
    },
  };
  return saves;
}
