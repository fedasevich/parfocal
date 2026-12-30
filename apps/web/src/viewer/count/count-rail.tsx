import { useLingui } from "@lingui/react/macro";
import { ToolRail, ToolRailButton, ToolRailGroup } from "@parfocal/ui/components/tool-rail-button";
import { DockCard } from "../inspector-slots.tsx";
import type { CountTool } from "./count-tools.ts";
import { ToolGlyph } from "./tool-glyph.tsx";
import type { CountToolset } from "./use-count-tools.ts";

export type SaveState = "saving" | "saved" | "failed" | "locked" | "viewing";

const compact = "[@media(max-height:760px)]:size-7.5";

export function CountRail({
  tools,
  canChange,
  save,
}: {
  tools: CountToolset;
  canChange: boolean;
  save: SaveState;
}) {
  const { t } = useLingui();
  const { tool } = tools;
  const toolButton = (name: CountTool, label: string, action: string, hint: string) => (
    <ToolRailButton
      icon="marker"
      ai={name === "count-click"}
      glyph={<ToolGlyph tool={name} />}
      label={label}
      action={action}
      hint={hint}
      data-tool={name}
      className={compact}
      disabled={name !== "count-select" && name !== "count-hand" && !canChange}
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
        data-save={save}
      >
        <div className="grid gap-1">
          <ToolRailGroup>
            {toolButton(
              "count-select",
              t`Select`,
              "kselect",
              t`Click a cell, or hold Shift to add cells and to drag a box.`,
            )}
            {toolButton("count-hand", t`Pan`, "kpan", t`Drag to move the slide.`)}
            {toolButton("count-loop", t`Loop`, "kloop", t`Draw around the cells you want.`)}
          </ToolRailGroup>
          <ToolRailGroup>
            {toolButton(
              "count-click",
              t`One click`,
              "kclick",
              t`Click a missed cell and the AI outlines it.`,
            )}
            {toolButton("count-add", t`Draw a cell`, "kadd", t`Draw around a missed cell.`)}
            {toolButton(
              "count-merge",
              t`Merge cells`,
              "kmerge",
              t`Click the parts of one cell, then press Enter.`,
            )}
            {toolButton(
              "count-reshape",
              t`Reshape a cell`,
              "kreshape",
              t`Drag the points of its outline.`,
            )}
          </ToolRailGroup>
        </div>
      </ToolRail>
    </DockCard>
  );
}
