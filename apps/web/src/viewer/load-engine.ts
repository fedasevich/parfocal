import { primeOpening } from "./slide-opening.ts";
import { primeGrant } from "./tile-grant.ts";

export const loadViewerEngine = () => import("./viewer-engine.ts");

const sameOpeningMs = 2_000;
let entered: { readonly slideId: string; readonly at: number } | null = null;

function primeOnce(slideId: string, now = Date.now()): void {
  if (entered?.slideId === slideId && now - entered.at < sameOpeningMs) return;
  entered = { slideId, at: now };
  primeGrant(slideId);
}

export function openSlideEarly(slideId: string, cause: "preload" | "enter" | "stay"): void {
  if (cause === "enter") primeOnce(slideId);
  loadViewerEngine()
    .then((engine) => {
      if (cause === "enter") primeOpening(engine, slideId);
    })
    .catch(() => {});
}
