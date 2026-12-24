import { CellHoverCard, type HoverCell } from "@parfocal/ui/components/cell-hover-card";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { slideAt } from "../annotations/stage-pointer.ts";
import { type Box, placeHoverCard } from "./cell-hover-place.ts";
import { CellHoverContext, type HoverHit } from "./cell-hover-store.ts";
import { slideToScreen, type ViewerEngine } from "./viewer-engine.ts";

export const hoverRestMs = 250;
const warmMs = 400;
const hoverTools = new Set(["select", "hand"]);

const blockers = [
  '[data-testid="cell-type-bar"]',
  '[data-testid="stage-cells-grid"]',
  '[data-slot="magnification-bar"]',
].join(",");

type Shown = {
  readonly key: string;
  readonly cell: HoverCell;
  readonly box: Box;
  readonly tile: Element | null;
};

const within = (box: DOMRect, frame: DOMRect): Box => ({
  left: box.left - frame.left,
  top: box.top - frame.top,
  right: box.right - frame.left,
  bottom: box.bottom - frame.top,
});

const tileOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest("[data-hover-cell]") : null;

export function CellHoverLayer({ engine, stage }: { engine: ViewerEngine; stage: HTMLElement }) {
  const store = useContext(CellHoverContext);
  const cardId = useId();
  const card = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [spot, setSpot] = useState<{ left: number; top: number; side: string } | null>(null);

  useEffect(() => {
    const area = stage.closest<HTMLElement>('[data-testid="slide-stage"]');
    if (area === null || store === null) return;
    let open: Shown | null = null;
    let waiting: { readonly key: string; readonly timer: number } | null = null;
    let closedAt = Number.NEGATIVE_INFINITY;
    let frame = 0;
    let last: PointerEvent | null = null;
    const put = (next: Shown | null) => {
      if (open === null && next === null) return;
      open = next;
      setShown(next);
    };
    const forget = () => {
      if (waiting !== null) window.clearTimeout(waiting.timer);
      waiting = null;
    };
    const close = (warm: boolean) => {
      forget();
      cancelAnimationFrame(frame);
      frame = 0;
      if (open !== null) closedAt = warm ? performance.now() : Number.NEGATIVE_INFINITY;
      else if (!warm) closedAt = Number.NEGATIVE_INFINITY;
      put(null);
    };
    const closeCold = () => close(false);
    const boxOf = ({ ring }: HoverHit): Box => {
      const camera = engine.getCamera();
      const rect = stage.getBoundingClientRect();
      const around = area.getBoundingClientRect();
      let left = Number.POSITIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      for (let index = 0; index + 1 < ring.length; index += 2) {
        const at = slideToScreen(camera, rect, { x: ring[index] ?? 0, y: ring[index + 1] ?? 0 });
        left = Math.min(left, at.x);
        right = Math.max(right, at.x);
        top = Math.min(top, at.y);
        bottom = Math.max(bottom, at.y);
      }
      const dx = rect.left - around.left;
      const dy = rect.top - around.top;
      return { left: left + dx, top: top + dy, right: right + dx, bottom: bottom + dy };
    };
    const offer = (hit: HoverHit, tile: Element | null, now: boolean) => {
      const next = {
        key: hit.key,
        cell: hit.cell,
        tile,
        box:
          tile === null
            ? boxOf(hit)
            : within(tile.getBoundingClientRect(), area.getBoundingClientRect()),
      };
      if (open?.key === hit.key && open.tile === tile) return;
      if (now || open !== null || performance.now() - closedAt < warmMs) {
        forget();
        put(next);
        return;
      }
      if (waiting?.key === hit.key) return;
      forget();
      waiting = {
        key: hit.key,
        timer: window.setTimeout(() => {
          waiting = null;
          const fresh = store.byKey(hit.key);
          if (fresh !== null) put({ ...next, cell: fresh.cell });
        }, hoverRestMs),
      };
    };
    const look = () => {
      frame = 0;
      const event = last;
      if (event === null) return;
      const tile = tileOf(event.target);
      if (tile !== null) {
        const hit = store.byKey(tile.getAttribute("data-hover-cell") ?? "");
        if (hit === null) close(true);
        else offer(hit, tile, false);
        return;
      }
      const onSlide =
        event.target instanceof Node &&
        stage.contains(event.target) &&
        hoverTools.has(area.dataset["tool"] ?? "") &&
        stage.dataset["pointerClaims"] === undefined;
      const hit = onSlide
        ? store.at(slideAt(engine, stage, event), 1 / 2 ** engine.getCamera().zoom)
        : null;
      if (hit === null) close(true);
      else offer(hit, null, false);
    };
    const move = (event: PointerEvent) => {
      if (event.buttons !== 0 || event.pointerType === "touch") {
        closeCold();
        return;
      }
      last = event;
      if (frame === 0) frame = requestAnimationFrame(look);
    };
    const focus = (event: FocusEvent) => {
      const tile = tileOf(event.target);
      if (tile === null || !tile.matches(":focus-visible")) return;
      const hit = store.byKey(tile.getAttribute("data-hover-cell") ?? "");
      if (hit !== null) offer(hit, tile, true);
    };
    const leave = () => close(true);
    const refresh = () => {
      if (open === null) return;
      const next = store.byKey(open.key);
      if (next === null) closeCold();
      else put({ ...open, cell: next.cell });
    };
    const scrolled = () => {
      const tile = open?.tile ?? null;
      if (open === null || tile === null || tile !== document.activeElement) {
        closeCold();
        return;
      }
      put({ ...open, box: within(tile.getBoundingClientRect(), area.getBoundingClientRect()) });
    };
    const stopCamera = engine.subscribeCamera(closeCold);
    const stopStore = store.subscribe(refresh);
    area.addEventListener("pointermove", move, true);
    area.addEventListener("pointerdown", closeCold, true);
    area.addEventListener("pointerleave", leave);
    area.addEventListener("wheel", closeCold, { capture: true, passive: true });
    area.addEventListener("scroll", scrolled, true);
    area.addEventListener("focusin", focus);
    area.addEventListener("focusout", leave);
    return () => {
      closeCold();
      stopCamera();
      stopStore();
      area.removeEventListener("pointermove", move, true);
      area.removeEventListener("pointerdown", closeCold, true);
      area.removeEventListener("pointerleave", leave);
      area.removeEventListener("wheel", closeCold, true);
      area.removeEventListener("scroll", scrolled, true);
      area.removeEventListener("focusin", focus);
      area.removeEventListener("focusout", leave);
    };
  }, [engine, stage, store]);

  useLayoutEffect(() => {
    const node = card.current;
    const area = stage.closest<HTMLElement>('[data-testid="slide-stage"]');
    if (shown === null || node === null || area === null) return;
    const frame = area.getBoundingClientRect();
    const strip = shown.tile?.closest('[data-testid="stage-cells-grid"]');
    const blocks = [...area.querySelectorAll(blockers)].map((item) =>
      within(item.getBoundingClientRect(), frame),
    );
    setSpot(
      placeHoverCard(
        shown.box,
        { width: node.offsetWidth, height: node.offsetHeight },
        { width: area.clientWidth, height: area.clientHeight },
        blocks,
        strip == null ? null : within(strip.getBoundingClientRect(), frame),
      ),
    );
  }, [shown, stage]);

  const tile = shown?.tile ?? null;
  useEffect(() => {
    if (tile === null) return;
    tile.setAttribute("aria-describedby", cardId);
    return () => tile.removeAttribute("aria-describedby");
  }, [tile, cardId]);

  if (shown === null) return null;
  return (
    <CellHoverCard
      ref={card}
      id={cardId}
      cell={shown.cell}
      data-side={spot?.side}
      className="absolute z-30"
      style={{ left: spot?.left ?? 0, top: spot?.top ?? 0 }}
    />
  );
}
