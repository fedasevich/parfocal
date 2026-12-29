type Waiting = {
  readonly status: () => {
    readonly waiting: number;
    readonly conflicts?: number | readonly unknown[];
  };
  readonly subscribe: (listener: () => void) => () => void;
};

type Page = Pick<Window, "addEventListener" | "removeEventListener">;

const stopLeaving = (event: Event) => event.preventDefault();

export function warnOnLeave(page: Page = window): () => void {
  page.addEventListener("beforeunload", stopLeaving);
  return () => page.removeEventListener("beforeunload", stopLeaving);
}

export function warnWhileUnsaved(queue: Waiting, page: Page = window): () => void {
  let left = false;
  let warning = false;
  const warn = (event: Event) => stopLeaving(event);
  const look = () => {
    const { waiting, conflicts = 0 } = queue.status();
    const open = typeof conflicts === "number" ? conflicts : conflicts.length;
    const unsaved = waiting > 0 || (!left && open > 0);
    if (unsaved !== warning) {
      if (unsaved) page.addEventListener("beforeunload", warn);
      else page.removeEventListener("beforeunload", warn);
      warning = unsaved;
    }
    if (left && !unsaved) stop();
  };
  const stop = queue.subscribe(look);
  look();
  return () => {
    left = true;
    look();
  };
}

type Outcomes = {
  readonly status: () => {
    readonly waiting: number;
    readonly conflicts: number;
    readonly refused: number;
  };
  readonly subscribe: Waiting["subscribe"];
};

export function tellAfterLeaving(queue: Outcomes, tell: () => void): () => void {
  return () => {
    const known = queue.status().refused;
    const look = () => {
      const { waiting, conflicts, refused } = queue.status();
      const lost = conflicts > 0 || refused > known;
      if (lost || waiting === 0) stop();
      if (lost) tell();
    };
    const stop = queue.subscribe(look);
    look();
  };
}
