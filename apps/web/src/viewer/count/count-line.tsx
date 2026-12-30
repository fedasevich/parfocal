import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { IntoTopStack } from "@parfocal/ui/components/top-stack";
import type { ReactNode } from "react";
import { ContextExtrasSlot } from "../../annotations/context-extras.tsx";
import type { CountTool } from "./count-tools.ts";
import { ToolGlyph } from "./tool-glyph.tsx";
import type { CountToolset } from "./use-count-tools.ts";

function Stop({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-fg-dim">
      <Keycap size="sm" action="esc" keys="Esc" />
      {children}
    </span>
  );
}

export function CountLine({
  tools,
  canChange,
  locked,
  place,
}: {
  tools: CountToolset;
  canChange: boolean;
  locked: boolean;
  place: { readonly at: number; readonly of: number } | null;
}) {
  const { t } = useLingui();
  const { tool, selected, asked, reshaping, note, hiding } = tools;
  const toolNames: Readonly<Record<CountTool, string>> = {
    "count-select": t`Select`,
    "count-hand": t`Pan`,
    "count-loop": t`Loop`,
    "count-click": t`One click`,
    "count-add": t`Draw a cell`,
    "count-merge": t`Merge`,
    "count-reshape": t`Reshape`,
  };
  const count = selected.size;
  const body = (() => {
    if (hiding) return <Trans>Outlines are hidden while you hold the key</Trans>;
    if (asked !== null)
      return (
        <>
          <span>
            <Trans>Is this cell positive or negative?</Trans>
          </span>
          <Stop>
            <Trans>drops it</Trans>
          </Stop>
        </>
      );
    if (tool === "count-hand")
      return (
        <>
          <Trans>Drag to move the slide</Trans>
          <Stop>
            <Trans>stops</Trans>
          </Stop>
        </>
      );
    if (tool === "count-loop" && count === 0)
      return (
        <>
          <Trans>Draw around cells to select them</Trans>
          <Stop>
            <Trans>stops</Trans>
          </Stop>
        </>
      );
    if (tool === "count-click")
      return (
        <>
          <Trans>Click the middle of a missed cell</Trans>
          <Stop>
            <Trans>stops</Trans>
          </Stop>
          <ContextExtrasSlot />
        </>
      );
    if (tool === "count-add")
      return (
        <>
          <Trans>Draw around a missed cell</Trans>
          <Stop>
            <Trans>stops</Trans>
          </Stop>
        </>
      );
    if (tool === "count-merge")
      return (
        <>
          {count < 2 ? (
            <Trans>Click the parts of one cell</Trans>
          ) : (
            <Button size="xs" onClick={tools.merge}>
              <Trans>Merge {count} cells</Trans>
              <Keycap size="sm" action="kstep" />
            </Button>
          )}
          <Stop>
            <Trans>stops</Trans>
          </Stop>
        </>
      );
    if (tool === "count-reshape")
      return reshaping === null ? (
        <>
          <Trans>Click the cell to reshape</Trans>
          <Stop>
            <Trans>stops</Trans>
          </Stop>
        </>
      ) : (
        <>
          <Trans>Drag the points</Trans>
          <Button size="xs" disabled={!reshaping.changed} onClick={() => tools.keepReshaped()}>
            <Trans>Keep the outline</Trans>
            <Keycap size="sm" action="kstep" />
          </Button>
          <Stop>
            <Trans>drops it</Trans>
          </Stop>
        </>
      );
    if (count === 0)
      return locked ? (
        <Trans>This count is locked. Click a cell to see its details</Trans>
      ) : canChange ? (
        <Trans>Click a cell, or hold Shift and drag a box</Trans>
      ) : (
        <Trans>Click a cell to see its details</Trans>
      );
    return (
      <>
        <span className="tabular-nums" data-testid="count-selected">
          {place !== null ? (
            <Trans>
              Undefined cell {place.at} of {place.of}
            </Trans>
          ) : count === 1 ? (
            <Trans>1 cell selected</Trans>
          ) : (
            <Trans>{count.toLocaleString("en-GB")} cells selected</Trans>
          )}
        </span>
        <Stop>{tool === "count-loop" ? <Trans>stops</Trans> : <Trans>clears</Trans>}</Stop>
      </>
    );
  })();
  return (
    <IntoTopStack order="bar">
      <div
        data-theme="dark"
        data-count-control=""
        data-testid="count-line"
        data-tool={tool}
        className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[10px] border border-line bg-chrome py-1.5 pr-3 pl-2.5 text-body-sm text-fg shadow-pop"
      >
        <strong className="inline-flex items-center gap-1.5 font-semibold">
          <ToolGlyph tool={tool} small />
          {toolNames[tool]}
        </strong>
        {body}
        <span role="status" data-testid="count-note" className="text-fg-dim empty:hidden">
          {note}
        </span>
      </div>
    </IntoTopStack>
  );
}
