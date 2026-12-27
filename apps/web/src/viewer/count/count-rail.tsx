import { useLingui } from "@lingui/react/macro";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { ToolRail, ToolRailButton, ToolRailGroup } from "@parfocal/ui/components/tool-rail-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@parfocal/ui/components/tooltip";
import { cn } from "@parfocal/ui/lib/utils";
import { DockCard } from "../inspector-slots.tsx";
import { useStateNames } from "../stain/state-names.ts";
import type { StainMarkName } from "../viewer-engine.ts";
import { CellRing } from "./cell-ring.tsx";
import { type CountTool, keyOfMark, markNames } from "./count-tools.ts";
import type { CountToolset } from "./use-count-tools.ts";

export type SaveState = "saving" | "saved" | "failed" | "locked" | "viewing";

const saveIcons: Readonly<Record<SaveState, IconName>> = {
  saving: "retry",
  saved: "check",
  failed: "warn",
  locked: "lock",
  viewing: "eye",
};

export function useSaveWords(): Readonly<Record<SaveState, string>> {
  const { t } = useLingui();
  return {
    saving: t`Saving`,
    saved: t`Saved`,
    failed: t`Not saved`,
    locked: t`Locked`,
    viewing: t`View only`,
  };
}

const compact = "[@media(max-height:760px)]:size-7.5";

export function CountRail({
  tools,
  canChange,
  undoable,
  open,
  save,
}: {
  tools: CountToolset;
  canChange: boolean;
  undoable: boolean;
  open: number;
  save: SaveState;
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const saveWords = useSaveWords();
  const { tool, selected, asked } = tools;
  const canSet = (mark: StainMarkName) =>
    canChange && (asked === null ? selected.size > 0 : mark === "positive" || mark === "negative");
  const toolButton = (
    name: CountTool,
    icon: IconName,
    label: string,
    action: string,
    hint: string,
  ) => (
    <ToolRailButton
      icon={icon}
      label={label}
      action={action}
      hint={hint}
      data-tool={name}
      className={compact}
      disabled={name !== "count-select" && !canChange}
      pressed={tool === name}
      onPressedChange={() => tools.pickTool(name)}
    />
  );
  return (
    <DockCard section="rail">
      <ToolRail
        aria-label={t`Counting tools`}
        className="h-full justify-between overflow-y-auto [scrollbar-width:none]"
        data-testid="count-rail"
      >
        <div className="grid gap-1">
          <ToolRailGroup>
            {toolButton(
              "count-select",
              "select",
              t`Select`,
              "kselect",
              t`Click a cell or drag a box. Shift adds to the selection.`,
            )}
            {toolButton("count-loop", "free", t`Loop`, "kloop", t`Draw around the cells you want.`)}
          </ToolRailGroup>
          <ToolRailGroup>
            {markNames.map((mark) => (
              <ToolRailButton
                key={mark}
                icon="marker"
                glyph={<CellRing state={mark} />}
                label={names[mark]}
                action={keyOfMark[mark]}
                hint={
                  canChange
                    ? canSet(mark)
                      ? t`Sets the selected cells.`
                      : asked === null
                        ? t`Select cells first.`
                        : t`An added cell is positive or negative.`
                    : t`This count cannot be changed.`
                }
                data-mark={mark}
                className={compact}
                aria-disabled={!canSet(mark) || undefined}
                pressed={false}
                onPressedChange={() => tools.setState(mark)}
              />
            ))}
          </ToolRailGroup>
          <ToolRailGroup>
            {toolButton("count-add", "plus", t`Add a cell`, "kadd", t`Draw around a missed cell.`)}
            {toolButton(
              "count-merge",
              "merge",
              t`Merge cells`,
              "kmerge",
              t`Click the parts of one cell, then press Enter.`,
            )}
            {toolButton(
              "count-reshape",
              "reshape",
              t`Reshape a cell`,
              "kreshape",
              t`Drag the points of its outline.`,
            )}
          </ToolRailGroup>
          <ToolRailGroup>
            <ToolRailButton
              icon="next"
              label={t`Next undefined cell`}
              action="knext"
              className={compact}
              disabled={open === 0}
              pressed={false}
              onPressedChange={() => tools.walk(1)}
            />
            <ToolRailButton
              icon="undo"
              label={t`Undo`}
              action="undo"
              className={compact}
              disabled={!canChange || !undoable}
              pressed={false}
              onPressedChange={tools.undo}
            />
          </ToolRailGroup>
        </div>
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                role="status"
                aria-label={saveWords[save]}
                data-testid="count-save"
                data-save={save}
                className={cn(
                  "grid w-full shrink-0 justify-items-center gap-0.5 py-1 text-label text-fg-dim",
                  save === "failed" && "text-warn",
                )}
              />
            }
          >
            <Icon name={saveIcons[save]} size="sm" />
            <span className="text-center leading-tight">{saveWords[save]}</span>
          </TooltipTrigger>
          <TooltipContent side="right">{saveWords[save]}</TooltipContent>
        </Tooltip>
      </ToolRail>
    </DockCard>
  );
}
