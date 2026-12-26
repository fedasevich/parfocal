import { Trans, useLingui } from "@lingui/react/macro";
import type { Thread } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { StageCard } from "@parfocal/ui/components/viewer-tools";
import type { SlideArea } from "@parfocal/viewer-engine";
import { useEffect, useState } from "react";
import { useEscRegistry } from "../keys/esc-owner.tsx";
import { useDraftText } from "../session/kept-drafts.ts";
import { slideToScreen } from "../viewer/viewer-engine.ts";
import { anchorWords } from "./anchor-words.ts";
import type { DraftIds } from "./comment-drafts.ts";
import { ContextExtra } from "./context-extras.tsx";
import { markOnStage, spacedMarks } from "./mark-spacing.ts";
import type { Point } from "./polygon-draft.ts";
import type { StageRect } from "./stage-size.ts";

const menuRoom = { width: 260, height: 56 };

type MenuPlace = {
  readonly left?: number;
  readonly right?: number;
  readonly top?: number;
  readonly bottom?: number;
};

type Camera = Parameters<typeof slideToScreen>[0];

export type AnchorMark = { readonly thread: Thread; readonly point: Point };

export function AnchorMarks({
  marks,
  camera,
  rect,
  layerName,
  initials,
  openId,
  onOpen,
}: {
  marks: readonly AnchorMark[];
  camera: Camera;
  rect: StageRect;
  openId: string | null;
  layerName: (key: string) => string | undefined;
  initials: (thread: Thread) => string;
  onOpen: (thread: Thread) => void;
}) {
  const { t } = useLingui();
  return (
    <>
      {spacedMarks(
        marks.map(({ thread, point }) => ({ thread, at: slideToScreen(camera, rect, point) })),
      ).map(({ thread, at }) => {
        const words = anchorWords(thread.anchor, layerName);
        const mark = initials(thread);
        return (
          <button
            key={thread.id}
            type="button"
            data-slot="comment-anchor"
            data-thread={thread.id}
            data-kind={thread.anchor.kind}
            data-anchor={words.label}
            aria-expanded={thread.id === openId}
            aria-label={t`${mark}, comment on ${words.label}: ${thread.title}`}
            title={`${words.label} · ${thread.title}`}
            className="pointer-events-auto absolute z-10 grid h-6 min-w-6 -translate-y-full cursor-pointer place-items-center rounded-full rounded-bl-none border-2 border-accent-fill bg-chrome px-1 font-semibold text-caption text-accent shadow-md hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent focus-visible:outline-solid aria-expanded:bg-accent-fill aria-expanded:text-on-accent"
            style={{
              left: at.x,
              top: at.y,
              visibility: markOnStage(at, rect) ? undefined : "hidden",
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onOpen(thread)}
          >
            {mark}
          </button>
        );
      })}
    </>
  );
}

export function DraftMark({
  owner,
  ids,
  label,
  at,
  rect,
  open,
  onOpen,
}: {
  owner: string | undefined;
  ids: DraftIds;
  label: string;
  at: Point;
  rect: StageRect;
  open: boolean;
  onOpen: () => void;
}) {
  const { t } = useLingui();
  const text = useDraftText(owner, ids.id);
  const earlier = useDraftText(owner, ids.earlier ?? ids.id);
  if (open || (text === "" && earlier === "")) return null;
  return (
    <span
      data-slot="comment-draft"
      className="absolute z-10 -translate-x-full -translate-y-full"
      style={{
        left: at.x,
        top: at.y,
        visibility: markOnStage(at, rect) ? undefined : "hidden",
      }}
    >
      <Button
        size="icon-sm"
        data-testid="comment-draft-mark"
        aria-label={t`Your draft on ${label}, not sent`}
        title={t`Your draft on ${label}, not sent`}
        className="pointer-events-auto rounded-full rounded-br-none border-2 border-accent-fill border-dashed bg-chrome text-accent shadow-md hover:bg-accent-soft"
        onClick={onOpen}
      >
        <Icon name="pen" size="xs" />
      </Button>
    </span>
  );
}

export function AnchorOutline({
  area,
  camera,
  rect,
}: {
  area: SlideArea | null;
  camera: Camera;
  rect: StageRect;
}) {
  if (area === null || (area.width === 0 && area.height === 0)) return null;
  const from = slideToScreen(camera, rect, { x: area.x, y: area.y });
  const to = slideToScreen(camera, rect, {
    x: area.x + area.width,
    y: area.y + area.height,
  });
  return (
    <span
      data-testid="comment-anchor-outline"
      aria-hidden
      className="absolute rounded-sm border-2 border-accent border-dashed bg-accent-soft/20"
      style={{
        left: from.x - 3,
        top: from.y - 3,
        width: to.x - from.x + 6,
        height: to.y - from.y + 6,
      }}
    />
  );
}

export function SelectionComment({
  stage,
  count,
  label,
  onComment,
}: {
  stage: HTMLElement;
  count: number;
  label?: string | undefined;
  onComment: () => void;
}) {
  const { t } = useLingui();
  const [menu, setMenu] = useState<MenuPlace | null>(null);
  const escRegistry = useEscRegistry();
  useEffect(() => {
    if (count === 0) {
      setMenu(null);
      return;
    }
    const open = (event: MouseEvent) => {
      event.preventDefault();
      const box = stage.getBoundingClientRect();
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      setMenu({
        ...(x + menuRoom.width > box.width ? { right: box.width - x } : { left: x }),
        ...(y + menuRoom.height > box.height ? { bottom: box.height - y } : { top: y }),
      });
    };
    stage.addEventListener("contextmenu", open);
    return () => stage.removeEventListener("contextmenu", open);
  }, [stage, count]);
  const menuOpen = menu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    return escRegistry?.add("overlay", { open: () => true, peel: () => setMenu(null) });
  }, [escRegistry, menuOpen]);
  useEffect(() => {
    if (menu === null) return;
    const away = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-testid="stage-menu"]')) {
        return;
      }
      setMenu(null);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [menu]);
  if (count === 0) return null;
  const words =
    label ?? (count === 1 ? t`Comment on the selected object` : t`Comment on ${count} objects`);
  return (
    <>
      <ContextExtra>
        <Button size="xs" data-testid="context-comment" onClick={onComment}>
          <Trans>Comment</Trans>
        </Button>
      </ContextExtra>
      {menu === null ? null : (
        <StageCard
          role="menu"
          data-testid="stage-menu"
          className="pointer-events-auto absolute z-20 grid min-w-48 p-1"
          style={menu}
        >
          <Button
            variant="ghost"
            size="sm"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              onComment();
            }}
            className="justify-start text-body-sm font-normal text-fg"
          >
            {words}
          </Button>
        </StageCard>
      )}
    </>
  );
}
