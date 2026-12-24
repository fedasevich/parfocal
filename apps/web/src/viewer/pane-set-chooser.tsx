import { useLingui } from "@lingui/react/macro";
import { type ResultSet, useListSlideResultSets } from "@parfocal/api-client";
import { Icon } from "@parfocal/ui/components/icon";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import type { PaneSide } from "@parfocal/ui/components/viewer-tools";
import { okData } from "../screens/placeholder.tsx";
import { resultSetName } from "../screens/viewer/result-set-name.ts";
import { paneName } from "../screens/viewer-tools/compare-layout.ts";
import { type PaneSet, readySetsOf, setChoiceOf, setChoiceValue } from "./pane-sets.ts";

export type SetGroup = { readonly slideId: string; readonly slideName: string };

function useReadySets(slideId: string): readonly ResultSet[] {
  return readySetsOf(okData(useListSlideResultSets(slideId).data) ?? []);
}

function countOf(set: ResultSet, t: ReturnType<typeof useLingui>["t"]): string {
  const regions = set.region_count;
  const cells = set.cell_count.toLocaleString("en-GB");
  if (set.region_count > 0 && set.cell_count > 0) return t`${regions} regions, ${cells} cells`;
  if (set.cell_count > 0) return t`${cells} cells`;
  return t`${regions} regions`;
}

function GroupItems({ group, own }: { group: SetGroup; own: boolean }) {
  const { t } = useLingui();
  const sets = useReadySets(group.slideId);
  const slideName = group.slideName;
  if (!own && sets.length === 0) return null;
  return (
    <SelectGroup>
      <SelectLabel>{own ? t`On this slide` : t`From ${slideName}, the left slide`}</SelectLabel>
      {sets.length === 0 ? (
        <SelectItem value={`${group.slideId}|empty`} disabled>
          {t`No ready result sets`}
        </SelectItem>
      ) : (
        sets.map((set) => (
          <SelectItem
            key={set.id}
            value={setChoiceValue({ slideId: group.slideId, setId: set.id })}
          >
            <span data-slot="pane-set-option" className="grid min-w-0 whitespace-normal">
              <span className="break-words">{resultSetName(set.name, set.model_version)}</span>
              <span className="text-caption text-fg-dim">{countOf(set, t)}</span>
            </span>
          </SelectItem>
        ))
      )}
    </SelectGroup>
  );
}

export function PaneSetChooser({
  side,
  live,
  chosen,
  groups,
  onChoose,
}: {
  side: PaneSide;
  live: boolean;
  chosen: PaneSet;
  groups: readonly SetGroup[];
  onChoose: (choice: PaneSet) => void;
}) {
  const { t } = useLingui();
  const name = paneName[side];
  const own = useReadySets(chosen.slideId);
  const set = own.find((candidate) => candidate.id === chosen.setId);
  const none = live ? t`Every result set` : t`No result set`;
  return (
    <Select
      value={setChoiceValue(chosen)}
      onValueChange={(value) => {
        const choice = typeof value === "string" ? setChoiceOf(value) : null;
        if (choice !== null) onChoose(choice);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={t`Result set in the ${name} pane`}
        data-theme="dark"
        data-testid={`pane-set-${side}`}
        className="max-w-64 border-0 bg-chrome text-label text-fg"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Icon name="layers" size="xs" />
        <SelectValue>
          <span className="truncate">
            {set === undefined ? none : resultSetName(set.name, set.model_version)}
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        className="w-max max-w-[min(28rem,calc(100vw-2rem))] min-w-72"
      >
        <SelectGroup>
          <SelectItem value={setChoiceValue({ slideId: chosen.slideId, setId: undefined })}>
            {none}
          </SelectItem>
        </SelectGroup>
        {groups.map((group) => (
          <GroupItems key={group.slideId} group={group} own={group.slideId === chosen.slideId} />
        ))}
      </SelectContent>
    </Select>
  );
}
