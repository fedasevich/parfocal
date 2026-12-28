import { holdsPrimedOpening, primeOpening } from "./slide-opening.ts";
import { holdsPrimedGrant, primeGrant } from "./tile-grant.ts";

export const loadViewerEngine = () => import("./viewer-engine.ts");

const sameOpeningMs = 2_000;
let entered: { readonly slideId: string; readonly at: number } | null = null;

export function primeSlide(slideId: string, now = Date.now()): void {
  if (entered?.slideId === slideId && now - entered.at < sameOpeningMs) return;
  if (holdsPrimedGrant(slideId, now) || holdsPrimedOpening(slideId, now)) return;
  entered = { slideId, at: now };
  primeGrant(slideId);
}

export function openSlideEarly(slideId: string, cause: "preload" | "enter" | "stay"): void {
  if (cause === "enter") primeSlide(slideId);
  loadViewerEngine()
    .then((engine) => {
      if (cause === "enter") primeOpening(engine, slideId);
    })
    .catch(() => {});
}
