import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { SidePanel } from "@parfocal/ui/components/side-panel";
import { type ReactNode, useCallback } from "react";
import type { SmartOpenRequest } from "../aiseg/smart-services.ts";
import { InspectorDock } from "../screens/review/inspector-dock.tsx";
import {
  type InspectorLayout,
  type InspectorLayoutChange,
  inspectorDefaultWidth,
} from "../screens/review/inspector-layout.ts";
import { type ViewerTab, viewerTabs } from "../screens/viewer/viewer-tabs.ts";
import type { InspectorSection } from "./inspector-slots.tsx";
import type { ViewerModule } from "./magnification-control.tsx";
import type { StageTabCounts } from "./stage-tab-counts.ts";
import type { ThreadFocusRequest } from "./thread-focus.tsx";
import type { SlideOverview, ViewerEngine, VivRoute } from "./viewer-engine.ts";

type StageInspectorProps = {
  guided?: boolean;
  layout: InspectorLayout;
  onLayout: (change: InspectorLayoutChange) => void;
  tab: ViewerTab;
  tabs: readonly ViewerTab[];
  onTab: (tab: ViewerTab) => void;
  panning: boolean;
  counts: StageTabCounts;
  comments: ReactNode;
  about?: ReactNode;
  onSlot: (section: InspectorSection, node: HTMLElement | null) => void;
  panelOnly?: boolean;
  onPopOut?: (() => void) | undefined;
};

export type StageInspectorLink = {
  readonly guided?: boolean;
  readonly panelOnly?: boolean;
  readonly onPopOut?: (() => void) | undefined;
  readonly tab: ViewerTab | undefined;
  readonly tabs: readonly ViewerTab[];
  readonly onTab: (tab: ViewerTab) => void;
  readonly counts?: StageTabCounts;
  readonly comments: ReactNode;
  readonly about?: ReactNode;
  readonly focus?: ThreadFocusRequest | null;
  readonly extras?: (session: StageSession) => ReactNode;
};

export type StageSession = {
  readonly engine: ViewerEngine;
  readonly module: ViewerModule;
  readonly overview: (signal?: AbortSignal, wantedWidth?: number) => Promise<SlideOverview | null>;
  readonly armTool: (tool: string) => void;
  readonly releaseTool: () => void;
  readonly tool: string;
  readonly route: VivRoute | null;
  readonly stage: HTMLElement | null;
  readonly open: () => Promise<SmartOpenRequest>;
};

const slotClass = "flex flex-col gap-3";

const isTab = (value: string): value is ViewerTab =>
  (viewerTabs as readonly string[]).includes(value);

export const guidedPanelWidth = 469;

export function StageInspector({
  guided = false,
  layout: chosenLayout,
  onLayout,
  tab,
  tabs,
  onTab,
  panning,
  counts,
  comments,
  about,
  onSlot,
  panelOnly = false,
  onPopOut,
}: StageInspectorProps) {
  const { t } = useLingui();
  const objectsRef = useCallback(
    (node: HTMLDivElement | null) => onSlot("objects", node),
    [onSlot],
  );
  const footRef = useCallback((node: HTMLDivElement | null) => onSlot("foot", node), [onSlot]);
  const displayRef = useCallback(
    (node: HTMLDivElement | null) => onSlot("display", node),
    [onSlot],
  );
  const layout =
    guided && chosenLayout.width === inspectorDefaultWidth
      ? { ...chosenLayout, width: guidedPanelWidth }
      : chosenLayout;
  const labels: Record<ViewerTab, string> = {
    objects: guided ? t`Review` : t`Objects`,
    display: t`Display`,
    comments: t`Comments`,
  };
  const objectsTab = {
    value: "objects",
    label: labels.objects,
    ...(counts.objects && !guided ? { count: counts.objects } : {}),
    body: (
      <>
        {guided && about ? <div>{about}</div> : null}
        <div ref={objectsRef} data-testid="inspector-objects" className={slotClass} />
      </>
    ),
    foot: (
      <div
        ref={footRef}
        data-foot-slot=""
        data-testid="inspector-objects-foot"
        className="flex flex-col gap-2.5"
      />
    ),
  };
  const displayTab = {
    value: "display",
    label: labels.display,
    body: <div ref={displayRef} data-testid="inspector-display" className={slotClass} />,
  };
  const commentsTab = {
    value: "comments",
    label: labels.comments,
    ...(counts.comments ? { count: counts.comments } : {}),
    body: comments,
  };
  const byValue = {
    objects: objectsTab,
    display: displayTab,
    comments: commentsTab,
  };
  const panel = (
    <SidePanel
      data-testid="stage-inspector"
      data-tab={tab}
      data-guided={guided || undefined}
      width={layout.width}
      variant={guided ? "quiet" : "panel"}
      value={tab}
      onValueChange={(next) => {
        if (isTab(next)) onTab(next);
      }}
      tabs={tabs.map((value) => byValue[value])}
    />
  );
  if (panelOnly) {
    return <div className="absolute inset-0 z-40 flex bg-chrome [&>aside]:w-full!">{panel}</div>;
  }
  return (
    <InspectorDock
      layout={layout}
      onLayout={onLayout}
      panning={panning}
      tabLabel={labels[tab]}
      tabCount={counts[tab]}
      titled={false}
    >
      {panel}
      {onPopOut === undefined ? null : (
        <Button
          variant="ghost"
          size="icon-sm"
          className="absolute top-2 right-2 z-10"
          aria-label={t`Open the panel in a second window`}
          title={t`Open the panel in a second window`}
          onClick={onPopOut}
        >
          <Icon name="popout" />
        </Button>
      )}
    </InspectorDock>
  );
}
