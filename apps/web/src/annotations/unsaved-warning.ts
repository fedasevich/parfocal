type Waiting = {
  readonly status: () => { readonly waiting: number };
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
    const unsaved = queue.status().waiting > 0;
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
