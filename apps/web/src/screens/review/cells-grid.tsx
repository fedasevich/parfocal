import { useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { CellsPanel } from "@parfocal/ui/components/cells-panel";
import { GalleryTile } from "@parfocal/ui/components/gallery-tile";
import type { ProjectClass } from "@parfocal/ui/lib/decision-answers";
import { mayNotBeNucleus } from "@parfocal/ui/lib/not-a-nucleus";
import type { ComponentProps } from "react";
import { OutlineShape } from "../../annotations/outline-shape.tsx";
import { thumbPathOfRing } from "../../annotations/outline-thumb.ts";
import { useDisplayDefaults } from "../../shell/display-defaults.ts";
import { cellCropUrl } from "../cell-crop-url.ts";
import { reviewTyper } from "./ai-wording.ts";
import { answeredType, typeColour } from "./current-type.ts";
import type { Answer } from "./review-state.ts";
import { cellShapes, hpfSize } from "./slide-geometry.ts";
import { useCropPicture } from "./use-crop-picture.ts";

const tile = 40;

export const stripColumns = 13;
const zoom = 1.4;

export function cropStyle(object: string, size = tile) {
  const cell = cellShapes[object];
  const x = (cell?.x ?? 0) * zoom - size / 2;
  const y = (cell?.y ?? 0) * zoom - size / 2;
  return {
    imagePosition: `${-x}px ${-y}px`,
    imageSize: `${hpfSize.width * zoom}px ${hpfSize.height * zoom}px`,
  };
}

export function CellOutline({ object, colour }: { object: string; colour: string }) {
  const cell = cellShapes[object];
  if (cell === undefined) return null;
  const half = tile / 2 / zoom;
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full"
      viewBox={`${cell.x - half} ${cell.y - half} ${half * 2} ${half * 2}`}
    >
      <path d={cell.path} fill="none" stroke={colour} strokeWidth={1.5 / zoom} />
    </svg>
  );
}

export function CropRing({ colour }: { colour: string }) {
  return (
    <svg aria-hidden="true" className="absolute inset-0 size-full" viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="9" fill="none" stroke={colour} strokeWidth={1.5} />
    </svg>
  );
}

function StripTile({
  crop,
  cell,
  colour,
  ...props
}: { crop: string; cell: ReviewObject; colour: string } & ComponentProps<typeof GalleryTile>) {
  const picture = useCropPicture(crop);
  const shape = picture === "missing" ? thumbPathOfRing(cell.outline) : null;
  return (
    <GalleryTile
      {...props}
      picture={picture}
      image={picture === "ready" ? crop : undefined}
      imagePosition="center"
      imageSize="cover"
      data-crop={cell.number}
      data-hover-cell={cell.object}
      outline={
        shape === null ? (
          <CropRing colour={colour} />
        ) : (
          <span className="absolute inset-0 grid place-items-center" style={{ color: colour }}>
            <OutlineShape path={shape} className="size-7" testId="tile-outline" />
          </span>
        )
      }
    />
  );
}

type CellsGridProps = {
  slideId: string;
  cells: ReviewObject[];
  current: string | undefined;
  answer: (object: string) => Answer | undefined;
  classes: readonly ProjectClass[];
  typeOf?: ((cell: ReviewObject) => string) | undefined;
  answerKeys: string[];
  claimHidden: boolean;
  escUnselects?: boolean;
  readOnly?: boolean;
  folded: boolean;
  confirming: boolean;
  onPick: (object: string) => void;
  onNotNucleus?: ((object: string) => void) | undefined;
  onAgreeRest: () => void;
  onApplyRest: () => void;
  onCancelRest: () => void;
  onFoldChange: (folded: boolean) => void;
  onClose: () => void;
  className?: string;
};

export function CellsGrid({
  slideId,
  cells,
  current,
  answer,
  classes,
  typeOf = (cell) => answeredType(cell, classes, answer(cell.object)),
  answerKeys,
  claimHidden,
  escUnselects = false,
  readOnly = false,
  folded,
  confirming,
  onPick,
  onNotNucleus,
  onAgreeRest,
  onApplyRest,
  onCancelRest,
  onFoldChange,
  onClose,
  className,
}: CellsGridProps) {
  const { t } = useLingui();
  const { classPalette } = useDisplayDefaults();
  const open = cells.filter((cell) => !answer(cell.object));
  return (
    <CellsPanel
      className={className}
      decided={cells.length - open.length}
      total={cells.length}
      answerKeys={answerKeys}
      escUnselects={escUnselects}
      folded={folded}
      confirmRest={confirming ? open.length : undefined}
      canAgreeRest={!claimHidden && !readOnly}
      onAgreeRest={onAgreeRest}
      onApplyRest={onApplyRest}
      onCancelRest={onCancelRest}
      onFoldChange={onFoldChange}
      onClose={onClose}
      columns={stripColumns}
    >
      {cells.map((cell) => {
        const value = answer(cell.object)?.value;
        const type = claimHidden ? cell.class_name : typeOf(cell);
        const typeName = type.toLowerCase();
        const crop = cellCropUrl(slideId, cell.number);
        const flagged =
          !value &&
          mayNotBeNucleus({ detectorScore: cell.detector_score, foreground: cell.foreground });
        return (
          <StripTile
            crop={crop}
            cell={cell}
            colour={claimHidden ? "#ffffff" : typeColour(type, classes, classPalette)}
            key={cell.object}
            size={40}
            objectId={cell.object}
            label={claimHidden ? t`cell` : t`${typeName} cell`}
            state={cell.object === current ? "current" : value ? "done" : "to-check"}
            decision={value ?? "open"}
            ringed={confirming && !value}
            dimmed={confirming && Boolean(value)}
            ai={
              type === cell.class_name
                ? {
                    calls: [{ label: typeName, probability: cell.score }],
                    typer: reviewTyper,
                    wording: claimHidden ? "hidden" : "words",
                  }
                : undefined
            }
            flagged={flagged}
            onFlagAction={flagged && onNotNucleus ? () => onNotNucleus(cell.object) : undefined}
            data-vt-source=""
            data-list-item=""
            tabIndex={-1}
            onClick={() => onPick(cell.object)}
          />
        );
      })}
    </CellsPanel>
  );
}
