import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { ToolRail, ToolRailGroup } from "@parfocal/ui/components/tool-rail-button";
import { useEffect, useRef, useState } from "react";
import { useNarrowScreen } from "../screens/review/use-narrow-screen.ts";
import type { RailTool } from "../screens/review/viewer-frame.tsx";
import { type CompareToggle, StageCompareButton } from "./stage-compare.tsx";
import { useStageOpenState } from "./stage-open-state.tsx";
import { StageRailButton } from "./stage-rail-button.tsx";
import { stageToolOf } from "./stage-tools.ts";

type StageRailProps = {
  rail: readonly (readonly RailTool[])[];
  tool: string;
  onTool: (next: string | null) => void;
  compareToggle: CompareToggle | undefined;
};

const groupKey = (group: readonly RailTool[]) => group.map((item) => item.tool).join("-");

const noRail: StageRailProps["rail"] = [];

function useShownRail(props: StageRailProps): StageRailProps {
  const { rail } = useStageOpenState();
  return rail ? props : { ...props, rail: noRail, compareToggle: undefined };
}

function buttons(group: readonly RailTool[], props: StageRailProps, dock: boolean) {
  return group.map((item) => (
    <StageRailButton
      key={item.tool}
      item={item}
      tool={props.tool}
      dock={dock}
      onTool={props.onTool}
    />
  ));
}

function SmallScreenRail(props: StageRailProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && !rail.current?.contains(event.target)) setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);
  const chosen = props.rail.flat().find((item) => stageToolOf(item.tool) === props.tool);
  const name = chosen?.label ?? t`Pan`;
  const pick = (next: string | null) => {
    setOpen(false);
    props.onTool(next);
  };
  return (
    <div ref={rail} className="contents">
      <ToolRail>
        <Button
          variant={open ? "secondary" : "primary"}
          size="icon"
          data-slot="tool-rail-button"
          aria-expanded={open}
          aria-label={open ? t`Close the tools` : t`Tools, ${name} is on`}
          onClick={() => setOpen((now) => !now)}
        >
          <Icon name={open ? "close" : (chosen?.icon ?? "hand")} size="md" />
        </Button>
        {open ? (
          <>
            {props.rail.map((group) => (
              <ToolRailGroup key={groupKey(group)}>
                {buttons(group, { ...props, onTool: pick }, false)}
              </ToolRailGroup>
            ))}
            {props.compareToggle ? <StageCompareButton toggle={props.compareToggle} /> : null}
          </>
        ) : null}
      </ToolRail>
    </div>
  );
}

export function StageSideRail(given: StageRailProps) {
  const props = useShownRail(given);
  const narrow = useNarrowScreen();
  if (narrow && props === given) return <SmallScreenRail {...props} />;
  return (
    <ToolRail className="justify-between">
      <div className="grid gap-1">
        {props.rail.map((group) => (
          <ToolRailGroup key={groupKey(group)}>{buttons(group, props, false)}</ToolRailGroup>
        ))}
      </div>
      {props.compareToggle ? (
        <ToolRailGroup>
          <StageCompareButton toggle={props.compareToggle} />
        </ToolRailGroup>
      ) : null}
    </ToolRail>
  );
}

export function StageDockTools(given: StageRailProps) {
  const props = useShownRail(given);
  if (props !== given) return null;
  return (
    <div
      data-slot="stage-tools"
      data-theme="dark"
      className="absolute bottom-3.5 left-1/2 z-6 flex -translate-x-1/2 items-center gap-0.5 rounded-zone border border-line bg-chrome p-1.25 text-fg shadow-pop"
    >
      {props.rail.map((group) => (
        <div
          key={groupKey(group)}
          className="flex gap-0.5 border-r border-line px-1 last:border-r-0"
        >
          {buttons(group, props, true)}
        </div>
      ))}
      {props.compareToggle ? (
        <div className="flex px-1">
          <StageCompareButton toggle={props.compareToggle} />
        </div>
      ) : null}
    </div>
  );
}
