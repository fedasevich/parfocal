import { useLingui } from "@lingui/react/macro";
import { CellsPanel } from "@parfocal/ui/components/cells-panel";
import { GalleryTile } from "@parfocal/ui/components/gallery-tile";
import { type UIEvent, useEffect, useMemo, useRef, useState } from "react";
import { useSharedSmartServices } from "../../aiseg/shared-smart-services.ts";
import type { SmartOpenRequest } from "../../aiseg/smart-services.ts";
import { stripColumns } from "../../screens/review/cells-grid.tsx";
import { stateHex } from "../stain/stain-rules.ts";
import type { PagedCells, ViewerEngine } from "../viewer-engine.ts";
import { type CellPictures, cellPictures, pictureHalf } from "./cell-pictures.ts";
import { useCellOutline } from "./use-cell-outline.ts";
import type { CountSession } from "./use-count-session.ts";
import type { CountToolset } from "./use-count-tools.ts";

const tilesAtOnce = stripColumns * 8;
const nearEndPx = 120;

function CellTile({
  cell,
  current,
  pictures,
  session,
  paged,
  half,
  onPick,
}: {
  cell: number;
  current: boolean;
  pictures: CellPictures | null;
  session: CountSession;
  paged: PagedCells;
  half: number;
  onPick: () => void;
}) {
  const { t } = useLingui();
  const { ring } = useCellOutline(cell, session, paged);
  const row = session.rowOf(cell);
  const x = paged.summary.x[row] ?? 0;
  const y = paged.summary.y[row] ?? 0;
  const [picture, setPicture] = useState<string | null | undefined>(() => pictures?.known(cell));
  useEffect(() => {
    if (pictures === null) return;
    let gone = false;
    void pictures.of(cell, x, y).then((url) => {
      if (!gone) setPicture(url);
    });
    return () => {
      gone = true;
    };
  }, [pictures, cell, x, y]);
  const points =
    ring === null
      ? ""
      : Array.from({ length: ring.length >> 1 }, (_, at) =>
          [ring[at * 2], ring[at * 2 + 1]].join(),
        ).join(" ");
  return (
    <GalleryTile
      size={40}
      objectId={t`Cell ${cell}`}
      label={t`Undefined`}
      state={current ? "current" : "to-check"}
      picture={picture === undefined ? "loading" : picture === null ? "missing" : "ready"}
      image={picture ?? undefined}
      imageSize="cover"
      imagePosition="center"
      data-cell={cell}
      onClick={onPick}
      outline={
        <svg
          aria-hidden="true"
          className="absolute inset-0 size-full"
          viewBox={`${x - half} ${y - half} ${half * 2} ${half * 2}`}
        >
          <polygon
            points={points}
            fill="none"
            stroke={stateHex.undefined}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      }
    />
  );
}

export function CountCellsGrid({
  engine,
  slideId,
  open,
  tools,
  session,
  paged,
  onClose,
}: {
  engine: ViewerEngine;
  slideId: string;
  open: () => Promise<SmartOpenRequest>;
  tools: CountToolset;
  session: CountSession;
  paged: PagedCells;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const loader = useSharedSmartServices();
  const [folded, setFolded] = useState(false);
  const [shown, setShown] = useState(tilesAtOnce);
  const frame = useRef<HTMLDivElement>(null);
  const latestOpen = useRef(open);
  latestOpen.current = open;
  const slide = engine.getSlide();
  const half = pictureHalf(slide?.micronsPerPixel);
  const [pictures, setPictures] = useState<CellPictures | null>(null);
  useEffect(() => {
    const from = engine.getSlide();
    if (loader === null || from === null) return;
    const made = cellPictures(
      loader({
        slide: { width: from.width, height: from.height },
        slideId,
        open: () => latestOpen.current(),
      }),
      pictureHalf(from.micronsPerPixel),
    );
    setPictures(made);
    return () => made.close();
  }, [loader, engine, slideId]);
  const cells = session.counted?.open ?? [];
  const current = typeof tools.only === "number" ? tools.only : null;
  const at = useMemo(() => (current === null ? -1 : cells.indexOf(current)), [cells, current]);
  const last = Math.max(shown, at + stripColumns);
  useEffect(() => {
    if (at < 0) return;
    frame.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [at]);
  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLElement)) return;
    const { scrollTop, clientHeight, scrollHeight } = event.target;
    if (scrollHeight - scrollTop - clientHeight < nearEndPx && last < cells.length)
      setShown(last + tilesAtOnce);
  };
  return (
    <div
      ref={frame}
      data-count-control=""
      data-testid="count-cells-grid"
      data-cells={cells.length}
      onScrollCapture={onScroll}
      className="absolute bottom-18 left-1/2 z-10 flex max-h-[min(46%,22rem)] w-fit max-w-[calc(100%-2rem)] -translate-x-1/2 flex-col"
    >
      <CellsPanel
        heading={t`Undefined cells`}
        amount={cells.length.toLocaleString("en-GB")}
        listLabel={t`Undefined cells`}
        decided={0}
        total={cells.length}
        answerKeys={[]}
        canAgreeRest={false}
        stepKeys={{ next: "knext", previous: "kprev" }}
        folded={folded}
        onFoldChange={setFolded}
        onClose={onClose}
        columns={stripColumns}
      >
        {cells.slice(0, last).map((cell) => (
          <CellTile
            key={cell}
            cell={cell}
            current={cell === current}
            pictures={pictures}
            session={session}
            paged={paged}
            half={half}
            onPick={() => tools.goTo(cell)}
          />
        ))}
      </CellsPanel>
    </div>
  );
}
