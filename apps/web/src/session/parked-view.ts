import { z } from "zod";

const storageKey = "parfocal.parked-view";

const parkedView = z.object({
  slideId: z.string(),
  view: z.object({ x: z.number(), y: z.number(), zoom: z.number() }),
  locked: z.boolean(),
});

type Parked = z.infer<typeof parkedView>;

function read(): Parked | null {
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? "null");
    return parkedView.safeParse(kept).data ?? null;
  } catch {
    return null;
  }
}

function write(next: Parked | null) {
  try {
    if (next === null) window.sessionStorage.removeItem(storageKey);
    else window.sessionStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    return;
  }
}

export function parkView(slideId: string, view: Parked["view"]) {
  write({ slideId, view: { x: view.x, y: view.y, zoom: view.zoom }, locked: false });
}

export function keepParkedViewForUnlock() {
  const found = read();
  if (found !== null) write({ ...found, locked: true });
}

export function takeParkedView(slideId: string): Parked["view"] | null {
  const found = read();
  write(null);
  return found?.locked === true && found.slideId === slideId ? found.view : null;
}
