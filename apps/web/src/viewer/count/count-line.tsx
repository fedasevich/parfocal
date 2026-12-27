import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { IntoTopStack } from "@parfocal/ui/components/top-stack";
import type { ReactNode } from "react";
import { useStateNames } from "../stain/state-names.ts";
import { CellRing } from "./cell-ring.tsx";
import { type CountTool, keyOfMark, markNames } from "./count-tools.ts";
import type { CountToolset } from "./use-count-tools.ts";

const icons: Readonly<Record<CountTool, IconName>> = {
  "count-select": "select",
  "count-loop": "free",
  "count-add": "plus",
  "count-merge": "merge",
  "count-reshape": "reshape",
};

function Stop({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-fg-dim">
      <Keycap size="sm" action="esc" keys="Esc" />
      {children}
    </span>
  );
}

function Setting() {
  const names = useStateNames();
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {markNames.map((mark) => (
        <span key={mark} className="inline-flex items-center gap-1">
          <CellRing state={mark} className="size-3.5" />
          {names[mark]}
          <Keycap size="sm" action={keyOfMark[mark]} />
        </span>
      ))}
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
  const names = useStateNames();
  const { tool, selected, asked, reshaping, note, hiding } = tools;
  const toolNames: Readonly<Record<CountTool, string>> = {
    "count-select": t`Select`,
    "count-loop": t`Loop`,
    "count-add": t`Add a cell`,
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
          {(["positive", "negative"] as const).map((state) => (
            <Button key={state} size="xs" onClick={() => tools.commit(asked, state)}>
              <CellRing state={state} byHand className="size-4" />
              {names[state]}
              <Keycap size="sm" action={keyOfMark[state]} />
            </Button>
          ))}
          <Stop>
            <Trans>drops it</Trans>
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
        <Trans>Click a cell or drag a box</Trans>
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
        {canChange ? <Setting /> : null}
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
          <Icon name={icons[tool]} size="sm" />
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
