import { useLingui } from "@lingui/react/macro";
import { useGetReviewTask } from "@parfocal/api-client";
import type { DisplaySettings } from "@parfocal/ui/components/display-panel";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { Slider } from "@parfocal/ui/components/slider";
import { Zone, Zones } from "@parfocal/ui/components/zone";
import { useCallback, useMemo, useState } from "react";
import { okData } from "../screens/placeholder.tsx";
import { taskDisplayView } from "../screens/review/display-model.ts";
import { DisplayTab, myDisplaySettings } from "../screens/review/display-tab.tsx";
import { useDisplayChoice, useShiftPresetKeys } from "../screens/review/use-display-choice.ts";
import { useMyDisplay } from "../screens/review/use-my-display.ts";
import { SavePresetModal } from "../screens/viewer/save-preset-modal.tsx";
import {
  type ClassPalette,
  type ColormapChoice,
  chooseDisplayDefault,
  fillOpacityRange,
  heatmapOpacityRange,
  personalPanelValues,
  useDisplayDefaults,
} from "../shell/display-defaults.ts";
import { useLabDecisionCutoff } from "../shell/resolved-settings.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import { DockCard, type InspectorSection } from "./inspector-slots.tsx";
import { type OutlineModeChoice, outlineModeChoices, outlineModeLabels } from "./outline-mode.ts";

type SlotPlacer = (section: InspectorSection, node: HTMLElement | null) => void;

export function useStageDisplay(taskId: string | undefined): DisplaySettings {
  const my = useMyDisplay(taskId);
  const labCutoff = useLabDecisionCutoff();
  const defaults = useDisplayDefaults();
  return useMemo(
    () => myDisplaySettings(my, labCutoff, personalPanelValues(defaults)),
    [my, labCutoff, defaults],
  );
}

function useSlots(onSlot: SlotPlacer) {
  const sets = useCallback((node: HTMLDivElement | null) => onSlot("sets", node), [onSlot]);
  const ai = useCallback((node: HTMLDivElement | null) => onSlot("ai", node), [onSlot]);
  return {
    resultSets: (
      <div ref={sets} data-testid="display-result-sets" className="grid gap-2 empty:hidden" />
    ),
    aiExtras: <div ref={ai} data-testid="display-ai-extras" className="grid gap-2 empty:hidden" />,
  };
}

function TaskDisplay({
  taskId,
  slideLabel,
  onSlot,
}: {
  taskId: string;
  slideLabel: string;
  onSlot: SlotPlacer;
}) {
  const myDisplay = useMyDisplay(taskId);
  const task = okData(useGetReviewTask(taskId).data);
  const taskCode = task?.code ?? "";
  const display = useMemo(
    () => (myDisplay ? taskDisplayView(myDisplay, taskCode) : undefined),
    [myDisplay, taskCode],
  );
  const choice = useDisplayChoice({ taskId, display, myDisplay });
  useShiftPresetKeys(display, choice);
  const [saving, setSaving] = useState(false);
  const slots = useSlots(onSlot);
  return (
    <>
      <DisplayTab
        display={display}
        preset={choice.preset}
        extraLocks={[]}
        viewer
        drawn={task?.drawn ?? false}
        changed={choice.changed}
        saveBlocked={choice.save.reason}
        onSave={choice.saveChanges}
        onPresetPick={choice.pick}
        onSaveAs={() => setSaving(true)}
        overrides={choice.overrides}
        onSettingChange={choice.change}
        {...slots}
      />
      <SavePresetModal
        open={saving}
        slideLabel={slideLabel}
        taskCode={taskCode || "this task"}
        taken={(display?.presets ?? []).map((item) => item.name)}
        onClose={() => setSaving(false)}
        onSave={async (name, scope) => {
          const result = await choice.saveAs(name, scope);
          if (result.status === "saved") {
            setSaving(false);
            showUndoToast({
              message: `Preset ${name} saved.`,
              ...(result.undo ? { undo: result.undo } : {}),
            });
          }
          return result.status;
        }}
      />
    </>
  );
}

function LookSlider({
  label,
  value,
  range,
  testId,
  onChange,
}: {
  label: string;
  value: number;
  range: { min: number; max: number; step: number };
  testId: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-1">
      <span className="text-caption font-semibold text-fg-dim">{label}</span>
      <div className="flex items-center gap-3">
        <Slider
          className="min-w-0 flex-1"
          value={value}
          min={range.min}
          max={range.max}
          step={range.step}
          getAriaLabel={() => label}
          onValueChange={(next: number | readonly number[]) =>
            onChange(typeof next === "number" ? next : (next[0] ?? value))
          }
        />
        <span className="w-10 shrink-0 text-right font-mono text-body-sm" data-testid={testId}>
          {value}%
        </span>
      </div>
    </div>
  );
}

function LookChoice<T extends string>({
  label,
  value,
  pairs,
  onChange,
}: {
  label: string;
  value: T;
  pairs: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="grid gap-1">
      <span className="text-caption font-semibold text-fg-dim">{label}</span>
      <SegmentedControl
        aria-label={label}
        value={value}
        onValueChange={(next) => {
          const picked = pairs.find(([choice]) => choice === next);
          if (picked) onChange(picked[0]);
        }}
        options={pairs.map(([choice, text]) => ({ value: choice, label: text }))}
      />
    </div>
  );
}

function PersonalLook() {
  const { t } = useLingui();
  const defaults = useDisplayDefaults();
  return (
    <Zone
      title={t`How things look`}
      sub={t`Saved for you on this device. A task can set its own.`}
      data-testid="display-look"
    >
      <LookSlider
        label={t`Object opacity`}
        value={defaults.fillOpacity}
        range={fillOpacityRange}
        testId="look-object-opacity"
        onChange={(value) => chooseDisplayDefault("fillOpacity", value)}
      />
      <LookSlider
        label={t`Heatmap opacity`}
        value={defaults.heatmapOpacity}
        range={heatmapOpacityRange}
        testId="look-heatmap-opacity"
        onChange={(value) => chooseDisplayDefault("heatmapOpacity", value)}
      />
      <LookChoice<ColormapChoice>
        label={t`Heatmap colors`}
        value={defaults.colormap}
        pairs={[
          ["viridis", t`Viridis`],
          ["inferno", t`Inferno`],
          ["turbo", t`Turbo`],
        ]}
        onChange={(value) => chooseDisplayDefault("colormap", value)}
      />
      <LookChoice<ClassPalette>
        label={t`Class colors`}
        value={defaults.classPalette}
        pairs={[
          ["standard", t`Standard`],
          ["safe", t`Color-blind safe`],
        ]}
        onChange={(value) => chooseDisplayDefault("classPalette", value)}
      />
    </Zone>
  );
}

function SlotsOnly({ onSlot }: { onSlot: SlotPlacer }) {
  const { t } = useLingui();
  const slots = useSlots(onSlot);
  return (
    <Zones>
      <Zone
        title={t`Result sets`}
        sub={t`AI results on this slide. Switch one on to draw it.`}
        className="has-[[data-testid=display-result-sets]:empty]:hidden"
        data-testid="display-sets-group"
      >
        {slots.resultSets}
      </Zone>
      <Zone
        title={t`Maps on this view`}
        sub={t`Colour the tissue by AI score, or paint your own map.`}
        className="has-[[data-testid=display-ai-extras]:empty]:hidden"
        data-testid="display-maps-group"
      >
        {slots.aiExtras}
      </Zone>
      <PersonalLook />
    </Zones>
  );
}

export function StageDisplay({
  taskId,
  slideLabel,
  onSlot,
}: {
  taskId: string | null;
  slideLabel: string;
  onSlot: SlotPlacer;
}) {
  return (
    <section data-testid="stage-display">
      {taskId === null ? (
        <SlotsOnly onSlot={onSlot} />
      ) : (
        <TaskDisplay taskId={taskId} slideLabel={slideLabel} onSlot={onSlot} />
      )}
    </section>
  );
}

export function OutlineModeCard({
  mode,
  onMode,
}: {
  mode: OutlineModeChoice;
  onMode: (next: OutlineModeChoice) => void;
}) {
  const { t } = useLingui();
  return (
    <DockCard section="display" order={8}>
      <SegmentedControl
        aria-label={t`Outline display`}
        value={mode}
        onValueChange={(next) => onMode(next as OutlineModeChoice)}
        options={outlineModeChoices.map((choice) => ({
          value: choice,
          label: outlineModeLabels[choice],
        }))}
      />
    </DockCard>
  );
}
