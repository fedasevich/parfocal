import { Trans, useLingui } from "@lingui/react/macro";
import { type ResultSet, useGetResultSet } from "@parfocal/api-client";
import { ClassVisibility } from "@parfocal/ui/components/visualize";
import { okData } from "../screens/placeholder.tsx";
import { useClassSwitches } from "./hidden-classes.ts";
import { PercentSlider } from "./percent-slider.tsx";
import { useSetPaints } from "./set-maps.tsx";
import { chooseSetOpacity, setOpacityRange, useSetOpacity } from "./set-opacity.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export function ClassLegend({ engine, set }: { engine: ViewerEngine; set: ResultSet }) {
  const { t } = useLingui();
  const paints = useSetPaints(set.id);
  const detail = okData(useGetResultSet(set.id).data);
  const switches = useClassSwitches(
    engine,
    (detail?.classes ?? []).flatMap((item) => {
      const paint = paints[item.position];
      return paint === undefined
        ? []
        : [{ name: paint.name, color: paint.hex, count: item.object_count }];
    }),
  );
  if (switches.rows.length === 0) return null;
  return (
    <ClassVisibility
      aria-label={t`Classes in ${set.name}`}
      data-testid="class-legend"
      data-set={set.id}
      {...switches}
    />
  );
}

export function SetOpacity({ set }: { set: ResultSet }) {
  const { t } = useLingui();
  const opacity = useSetOpacity(set.id);
  return (
    <div className="flex items-center gap-3 text-caption text-fg-dim">
      <span className="shrink-0">
        <Trans>Opacity</Trans>
      </span>
      <PercentSlider
        label={t`Opacity of ${set.name}`}
        value={opacity}
        range={setOpacityRange}
        testId="result-set-opacity"
        onChange={(next) => chooseSetOpacity(set.id, next)}
      />
    </div>
  );
}
