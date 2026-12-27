import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Zone } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";
import { DockCard } from "../inspector-slots.tsx";
import { OutsideWarning, ShareHelp } from "../stain/share-parts.tsx";
import { gradeNames } from "../stain/stain-rules.ts";
import { useStateNames } from "../stain/state-names.ts";
import type { CellState } from "../viewer-engine.ts";
import { CellRing } from "./cell-ring.tsx";
import { type CellGroup, type CountNumbers, shareText } from "./count-model.ts";

function GroupRow({
  group,
  shown,
  name,
  cells,
  state,
  byHand = false,
  onGroup,
}: {
  group: CellGroup;
  shown: CellGroup;
  name: string;
  cells: number;
  state: CellState | null;
  byHand?: boolean;
  onGroup: (group: CellGroup) => void;
}) {
  const { t } = useLingui();
  const on = shown === group;
  return (
    <Button
      variant="ghost"
      aria-pressed={on}
      title={on ? t`Show all cells again` : t`Show only these cells`}
      data-testid={`count-${group}`}
      data-cells={cells}
      onClick={() => onGroup(on ? "all" : group)}
      className={cn(
        "group/row flex h-6.5 w-full items-center justify-start gap-2 px-1.5 text-left font-normal text-fg-dim",
        on && "bg-accent-soft text-fg",
        shown !== "all" && !on && "opacity-60",
      )}
    >
      <CellRing state={state} byHand={byHand} className="size-4.5" />
      <span className="flex-1">{name}</span>
      <Icon
        name="eye"
        size="xs"
        className={cn(
          "opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100",
          on && "opacity-100",
        )}
      />
      <span className="tabular-nums text-fg">{cells.toLocaleString("en-GB")}</span>
    </Button>
  );
}

export function CountShare({
  numbers,
  byHand,
  outside,
  inside,
  group,
  onGroup,
}: {
  numbers: CountNumbers;
  byHand: number;
  outside: number;
  inside: readonly string[] | null;
  group: CellGroup;
  onGroup: (group: CellGroup) => void;
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const { counts, hScore } = numbers;
  const total = Object.values(counts).reduce((sum, cells) => sum + cells, 0);
  const row = (name: CellGroup, label: string, cells: number, state: CellState | null) => (
    <GroupRow
      group={name}
      shown={group}
      name={label}
      cells={cells}
      state={state}
      byHand={name === "by-hand"}
      onGroup={onGroup}
    />
  );
  return (
    <DockCard section="objects" order={-6}>
      <Zone
        title={<Trans>Stained cells</Trans>}
        aria-label={t`Stained cells`}
        data-testid="count-share-zone"
        end={<ShareHelp />}
      >
        <div className="grid gap-1">
          <p className="m-0 text-body-sm font-medium text-fg" data-testid="count-scope">
            {inside === null ? (
              <Trans>Result of this task, the whole slide</Trans>
            ) : (
              <Trans>Result of this task, only inside {inside.join(", ")}</Trans>
            )}
          </p>
          <p className="m-0 text-body text-fg" data-testid="count-share">
            {numbers.positiveShare === null ? (
              <Trans>No cells are counted yet.</Trans>
            ) : (
              <>
                <strong className="text-title tabular-nums">
                  {shareText(numbers.positiveShare)}
                </strong>{" "}
                <Trans>positive of {numbers.counted.toLocaleString("en-GB")} counted cells</Trans>
              </>
            )}
          </p>
          {numbers.undefined > 0 && numbers.low !== null ? (
            <p className="m-0 text-body-sm text-fg-dim" data-testid="count-range">
              <Trans>
                {shareText(numbers.low)} to {shareText(numbers.high)} once the undefined cells are
                decided
              </Trans>
            </p>
          ) : null}
          {hScore === null ? null : (
            <p className="m-0 text-body-sm text-fg-dim">
              <Trans>
                H-score{" "}
                <b className="tabular-nums text-fg" data-testid="count-h-score">
                  {Math.round(hScore)}
                </b>{" "}
                of 300
              </Trans>
            </p>
          )}
        </div>
        <OutsideWarning outside={outside} />
        <fieldset
          aria-label={t`Show one group of cells`}
          className="-mx-1.5 my-0 grid gap-0.5 border-0 p-0"
        >
          {row("positive", names.positive, numbers.positive, "positive")}
          {hScore === null ? null : (
            <span className="pb-1 pl-8 text-body-sm tabular-nums text-fg-dim">
              {gradeNames.map((grade) => `${names[grade]} ${counts[grade]}`).join(", ")}
            </span>
          )}
          {row("negative", names.negative, numbers.negative, "negative")}
          {row("undefined", t`Undefined, not counted`, numbers.undefined, "undefined")}
          {row("left-out", names["left-out"], counts["left-out"], "left-out")}
          <span aria-hidden="true" className="mx-1.5 my-1 h-px bg-line" />
          {row("by-hand", t`Set by hand`, byHand, null)}
          {row("by-cutoff", t`Set by the cutoff`, Math.max(0, total - byHand), null)}
        </fieldset>
        {counts.unmeasured > 0 ? (
          <p className="m-0 text-body-sm text-fg-dim">
            <Trans>Not measured: {counts.unmeasured.toLocaleString("en-GB")}</Trans>
          </p>
        ) : null}
      </Zone>
    </DockCard>
  );
}
