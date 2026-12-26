import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { type ReviewEditVersion, useListReviewEditHistory } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import type { ProjectClass } from "@parfocal/ui/components/decision-buttons";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { ObjectIdTag } from "@parfocal/ui/components/tag";
import { cn } from "@parfocal/ui/lib/utils";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { formatSquareMicrons } from "../../measure/length-units.ts";
import { EditIcon, type EditIconName } from "../../viewer/edit-icon.tsx";
import { formatClock } from "../format.ts";
import { usePeople } from "../people.ts";
import { okData } from "../placeholder.tsx";
import {
  areaOfShape,
  byWhom,
  type EditRow,
  type EditShape,
  type EditStep,
  type EditStepKind,
  editRowsOf,
  editStepsOf,
} from "./edit-steps.ts";
import { CardPart } from "./object-card.tsx";
import { formatStamp } from "./object-comments.tsx";

export function useObjectEditHistory(
  taskId: string,
  slideId: string,
  object: string,
): ReviewEditVersion[] {
  const query = useListReviewEditHistory(taskId, slideId, object, undefined, {
    query: { enabled: Boolean(taskId && slideId && object) },
  });
  return okData(query.data) ?? [];
}

const ownIcons: Partial<Record<EditStepKind, EditIconName>> = {
  class: "type",
  split: "split",
  part: "split",
  merged: "merge",
  "merged-into": "merge",
};

const sharedIcons: Partial<Record<EditStepKind, IconName>> = {
  "ai-original": "auto",
  unchanged: "check",
  deleted: "x-circle",
  undeleted: "undo",
  cleared: "undo",
  restored: "undo",
};

function StepIcon({ kind }: { kind: EditStepKind }) {
  const own = ownIcons[kind];
  return own === undefined ? <Icon name={sharedIcons[kind] ?? "poly"} /> : <EditIcon name={own} />;
}

const clockSeconds = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const rowClass =
  "grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] items-start justify-normal gap-x-3 px-2 py-1.5 text-left leading-normal font-normal whitespace-normal text-fg! aria-expanded:not-hover:bg-transparent aria-pressed:bg-accent-soft";

export function ObjectEditHistory({
  object,
  versions,
  classes,
  micronsPerPixel,
  meId,
  blinded,
  drawn = false,
  onPoint,
}: {
  object: string;
  versions: ReviewEditVersion[];
  classes: ProjectClass[];
  micronsPerPixel: number | null;
  meId: string | undefined;
  blinded: boolean;
  drawn?: boolean;
  onPoint: (shape: EditShape) => void;
}) {
  const { t } = useLingui();
  const person = usePeople();
  const listId = useId();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [pinned, setPinned] = useState<string | null>(null);
  const { steps, rows } = useMemo(() => {
    const found = editStepsOf(versions, (id) => classes.find((item) => item.id === id)?.name);
    return { steps: found, rows: editRowsOf(found) };
  }, [versions, classes]);
  const latestPoint = useRef(onPoint);
  latestPoint.current = onPoint;
  useEffect(() => () => latestPoint.current(null), []);
  if (!versions.some((version) => version.change !== "ai-original")) return null;

  const shapeOf = (key: string | null) =>
    steps.find((step) => step.key === key)?.shapeAfter ?? null;
  const point = (step: EditStep | null) => onPoint(step?.shapeAfter ?? shapeOf(pinned));
  const pin = (step: EditStep | null) => {
    setPinned(step?.key ?? null);
    onPoint(step?.shapeAfter ?? null);
  };

  const titleOf = (kind: EditStepKind, version: ReviewEditVersion, count: number): string => {
    const related = version.related.join(", ");
    switch (kind) {
      case "ai-original":
        return drawn ? t`Drawn outline` : t`AI original`;
      case "outline":
        return count === 1
          ? t`Outline changed`
          : plural(count, {
              one: "Outline changed # time",
              other: "Outline changed # times",
            });
      case "class":
        return count === 1
          ? t`Type changed`
          : plural(count, { one: "Type changed # time", other: "Type changed # times" });
      case "reshapedRetyped":
        return count === 1
          ? t`Outline and type changed`
          : plural(count, {
              one: "Outline and type changed # time",
              other: "Outline and type changed # times",
            });
      case "unchanged":
        return count === 1
          ? t`Saved with no change`
          : plural(count, {
              one: "Saved # time with no change",
              other: "Saved # times with no change",
            });
      case "deleted":
        return t`Deleted`;
      case "undeleted":
        return t`No longer deleted`;
      case "cleared":
        return drawn ? t`Back to the drawn outline` : t`Back to the AI original`;
      case "restored":
        return t`Brought back`;
      case "split":
        return t`Split into ${related}`;
      case "part":
        return t`Made by splitting ${related}`;
      case "merged":
        return t`Merged with ${related}`;
      case "merged-into":
        return t`Merged into ${related}`;
    }
  };

  const areaText = (from: EditShape, to: EditShape): string | null => {
    const [before, after] = [areaOfShape(from), areaOfShape(to)];
    if (after === null) return null;
    if (micronsPerPixel === null) {
      if (before === null || before === 0) return null;
      const change = Math.round((after / before - 1) * 100);
      if (change === 0) return t`Area about the same`;
      const size = Math.abs(change);
      return change > 0 ? t`Area ${size}% larger` : t`Area ${size}% smaller`;
    }
    const written = (pixels: number) => formatSquareMicrons(pixels * micronsPerPixel ** 2);
    const now = written(after);
    if (before === null) return t`Area ${now}`;
    const then = written(before);
    return then === now ? t`Area still ${now}` : t`Area ${then} to ${now}`;
  };

  const classText = (from: string | null, to: string | null): string | null => {
    if (to === null) return null;
    return from === null ? to : t`${from} to ${to}`;
  };

  const detailOf = (kind: EditStepKind, first: EditStep, last: EditStep): string[] => {
    const area = areaText(first.shapeBefore, last.shapeAfter);
    const type = classText(first.classBefore, last.classAfter);
    const parts = (() => {
      switch (kind) {
        case "ai-original":
          return [last.classAfter, areaText(null, last.shapeAfter)];
        case "outline":
        case "part":
        case "merged":
          return [area];
        case "class":
          return [type];
        case "reshapedRetyped":
          return [type, area];
        case "unchanged":
        case "deleted":
        case "undeleted":
        case "cleared":
        case "restored":
        case "split":
        case "merged-into":
          return [];
      }
    })();
    return parts.filter((part) => part !== null);
  };

  const whoOf = (version: ReviewEditVersion): string | null => {
    switch (byWhom(version.reviewer_id, meId, blinded)) {
      case "you":
        return t`You`;
      case "named":
        return person(version.reviewer_id)?.name ?? null;
      case "hidden":
      case null:
        return null;
    }
  };

  const whenOf = (row: EditRow): string | null => {
    const [from, to] = [row.first.version.changed_at, row.last.version.changed_at];
    if (from === null || to === null) return null;
    const [start, end] = [formatStamp(from), formatStamp(to)];
    return start === end ? end : t`${start} to ${formatClock(new Date(to))}`;
  };

  const line = (
    title: string,
    kind: EditStepKind,
    first: EditStep,
    last: EditStep,
    when: string | null,
    folded?: boolean,
  ) => {
    const who = whoOf(last.version);
    return (
      <>
        <span className="grid min-w-0 gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-body-sm font-semibold">
            {title}
            {last.version.object === object ? null : (
              <ObjectIdTag>{last.version.object}</ObjectIdTag>
            )}
            {folded === undefined ? null : (
              <span className="inline-flex items-center gap-1 rounded-ctl border border-line-strong bg-chrome px-1.5 text-caption font-medium text-fg">
                {folded ? t`Show each` : t`Hide`}
                <Icon
                  name="down"
                  size="xs"
                  className={cn("motion-safe:transition-transform", folded && "-rotate-90")}
                />
              </span>
            )}
          </span>
          {detailOf(kind, first, last).map((detail) => (
            <span key={detail} className="text-body-sm text-fg-dim tabular-nums">
              {detail}
            </span>
          ))}
        </span>
        {when === null ? null : (
          <span className="grid justify-items-end gap-0.5 pt-px text-caption text-fg-dim tabular-nums">
            <time dateTime={last.version.changed_at ?? undefined}>{when}</time>
            {who === null ? null : <span data-slot="edit-by">{who}</span>}
          </span>
        )}
      </>
    );
  };

  const pointing = (step: EditStep) => ({
    onPointerEnter: () => point(step),
    onPointerLeave: () => point(null),
    onFocus: () => point(step),
    onBlur: () => point(null),
  });

  const single = (step: EditStep, inGroup = false) => {
    const { changed_at: at } = step.version;
    const [lead, ...rest] = detailOf(step.kind, step, step);
    return (
      <Button
        variant="ghost"
        className={rowClass}
        aria-pressed={pinned === step.key}
        title={t`Show this outline on the slide`}
        {...pointing(step)}
        onClick={() => pin(pinned === step.key ? null : step)}
      >
        {inGroup && lead !== undefined ? (
          <>
            <span className="grid min-w-0 gap-0.5 text-body-sm tabular-nums">
              {[lead, ...rest].map((detail) => (
                <span key={detail}>{detail}</span>
              ))}
            </span>
            {at === null ? null : (
              <time
                dateTime={at}
                className="pt-px text-right text-caption text-fg-dim tabular-nums"
              >
                {clockSeconds.format(new Date(at))}
              </time>
            )}
          </>
        ) : (
          line(
            titleOf(step.kind, step.version, 1),
            step.kind,
            step,
            step,
            at === null ? null : formatStamp(at),
          )
        )}
      </Button>
    );
  };

  return (
    <CardPart part="history" label={t`Edit history`} className="gap-1.5">
      <ol data-testid="object-edit-history" className="m-0 grid list-none p-0">
        {rows.map((row, index) => {
          const count = row.steps.length;
          const title = titleOf(row.kind, row.last.version, count);
          const unfolded = open.has(row.key);
          const inside = `${listId}-${index}`;
          return (
            <li
              key={row.key}
              data-change={row.kind}
              data-count={count}
              className="relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-1.5"
            >
              {index === rows.length - 1 ? null : (
                <span
                  aria-hidden="true"
                  className="absolute top-8 bottom-0 left-3.5 w-px -translate-x-1/2 bg-line-strong"
                />
              )}
              <span
                aria-hidden="true"
                className="mt-1 grid size-7 place-items-center rounded-full border border-line-strong bg-chrome text-fg-dim"
              >
                <StepIcon kind={row.kind} />
              </span>
              <div className="min-w-0 pb-1.5">
                {count === 1 ? (
                  single(row.last)
                ) : (
                  <>
                    <Button
                      variant="ghost"
                      className={rowClass}
                      aria-expanded={unfolded}
                      aria-controls={inside}
                      {...pointing(row.last)}
                      onClick={() => {
                        const next = new Set(open);
                        if (unfolded) next.delete(row.key);
                        else next.add(row.key);
                        setOpen(next);
                        if (unfolded && row.steps.some((step) => step.key === pinned)) pin(null);
                      }}
                    >
                      {line(title, row.kind, row.first, row.last, whenOf(row), !unfolded)}
                    </Button>
                    <ol
                      id={inside}
                      hidden={!unfolded}
                      aria-label={title}
                      className="m-0 list-none p-0 pl-2"
                    >
                      {row.steps.map((step) => (
                        <li key={step.key} data-step={step.kind}>
                          {single(step, true)}
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </CardPart>
  );
}
