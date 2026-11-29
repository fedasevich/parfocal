import { useLingui } from "@lingui/react/macro";
import { SidePanel } from "@parfocal/ui/components/side-panel";
import { type ReactNode, useCallback } from "react";
import { InspectorDock } from "../screens/review/inspector-dock.tsx";
import {
  type InspectorLayout,
  type InspectorLayoutChange,
  inspectorDefaultWidth,
} from "../screens/review/inspector-layout.ts";
import { type ViewerTab, viewerTabs } from "../screens/viewer/viewer-scenes.ts";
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
  opinion: ReactNode;
  onSlot: (section: InspectorSection, node: HTMLElement | null) => void;
};

export type StageInspectorLink = {
  readonly guided?: boolean;
  readonly tab: ViewerTab | undefined;
  readonly tabs: readonly ViewerTab[];
  readonly onTab: (tab: ViewerTab) => void;
  readonly counts?: StageTabCounts;
  readonly comments: ReactNode;
  readonly opinion: ReactNode;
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
  opinion,
  onSlot,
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
    opinion: t`Opinion`,
  };
  const objectsTab = {
    value: "objects",
    label: labels.objects,
    ...(counts.objects && !guided ? { count: counts.objects } : {}),
    body: <div ref={objectsRef} data-testid="inspector-objects" className={slotClass} />,
    foot: <div ref={footRef} data-foot-slot="" data-testid="inspector-objects-foot" />,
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
  const opinionTab = { value: "opinion", label: labels.opinion, body: opinion };
  const byValue = {
    objects: objectsTab,
    display: displayTab,
    comments: commentsTab,
    opinion: opinionTab,
  };
  return (
    <InspectorDock
      layout={layout}
      onLayout={onLayout}
      panning={panning}
      tabLabel={labels[tab]}
      tabCount={counts[tab]}
    >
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
    </InspectorDock>
  );
}
