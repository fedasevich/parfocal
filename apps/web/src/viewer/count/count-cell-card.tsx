import { Trans, useLingui } from "@lingui/react/macro";
import { useGetCountedCell } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Zone } from "@parfocal/ui/components/zone";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { usePeople } from "../../screens/people.ts";
import { okData } from "../../screens/placeholder.tsx";
import type { ClassPaint } from "../class-paint.ts";
import { DockCard } from "../inspector-slots.tsx";
import { useStateNames } from "../stain/state-names.ts";
import { useScoreHidden } from "../use-score-hidden.ts";
import { cellStates, type PagedCells, type StainMarkName } from "../viewer-engine.ts";
import { CellRing } from "./cell-ring.tsx";
import { type CellRef, cutoffAt, ringArea } from "./count-model.ts";
import { keyOfMark, markNames } from "./count-tools.ts";
import type { CountSession } from "./use-count-session.ts";
import type { CountToolset } from "./use-count-tools.ts";

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });

function Fact({ name, id, children }: { name: ReactNode; id: string; children: ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd className="m-0 text-right text-fg tabular-nums" data-testid={`cell-${id}`}>
        {children}
      </dd>
    </>
  );
}

function StateButtons({ tools, current }: { tools: CountToolset; current: StainMarkName | null }) {
  const { t } = useLingui();
  const names = useStateNames();
  return (
    <fieldset
      aria-label={t`Set the selected cells`}
      className="m-0 grid grid-cols-2 gap-1.5 border-0 p-0"
    >
      {markNames.map((mark) => (
        <Button
          key={mark}
          variant={current === mark ? "selected" : "secondary"}
          aria-pressed={current === mark}
          data-mark={mark}
          onClick={() => tools.setState(mark)}
          className="justify-start gap-1.5 px-2"
        >
          <CellRing state={mark} className="size-4" />
          <span className="flex-1 text-left">{names[mark]}</span>
          <Keycap size="sm" action={keyOfMark[mark]} />
        </Button>
      ))}
    </fieldset>
  );
}

function OneCell({
  cell,
  tools,
  session,
  paged,
  classes,
  micronsPerPixel,
  taskId,
  slideId,
}: {
  cell: CellRef;
  tools: CountToolset;
  session: CountSession;
  paged: PagedCells;
  classes: readonly ClassPaint[];
  micronsPerPixel: number | null;
  taskId: string;
  slideId: string;
}) {
  const { t } = useLingui();
  const names = useStateNames();
  const person = usePeople();
  const scoreHidden = useScoreHidden() || paged.summary.scoresHidden;
  const { view, counted, rules } = session;
  const edit = view?.edits.find((item) => item.key === cell);
  const number = typeof cell === "number" ? cell : 0;
  const mark = view?.marks.get(number);
  const loaded = useQuery({
    queryKey: ["counted-outline", session.state?.result_set_id, number],
    enabled: number > 0,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async () => {
      const found = await paged.cell(number);
      return found === null
        ? null
        : { ring: Array.from(found.ring), classIndex: found.classIndex, score: found.score / 255 };
    },
  }).data;
  const told = okData(
    useGetCountedCell(taskId, slideId, number, session.params, {
      query: { enabled: number > 0 && mark !== undefined && view?.saving === false },
    }).data,
  );
  const state = cellStates[tools.stateOf(cell) ?? -1] ?? null;
  if (state === null || rules === null || counted === null) return null;
  const darkness = edit === undefined ? counted.darkness[session.rowOf(number)] : edit.darkness;
  const measured = darkness !== undefined && darkness !== null && !Number.isNaN(darkness);
  const away = measured ? darkness - cutoffAt(rules) : 0;
  const area = ringArea(edit?.outline ?? loaded?.ring ?? []);
  const by = edit === undefined ? told?.marked_by : edit.by;
  const at = edit === undefined ? told?.marked_at : edit.at;
  const who = person(by)?.name;
  const when = at ? day.format(new Date(at)) : null;
  const doneBy = {
    add: t`Added by hand`,
    merge: t`Merged by hand`,
    reshape: t`Reshaped by hand`,
  };
  const excluded = rules.classesLeftOut.has(loaded?.classIndex ?? -1) && mark === undefined;
  const why =
    edit !== undefined
      ? doneBy[edit.kind]
      : mark !== undefined
        ? t`Set by hand`
        : excluded
          ? t`Its class is left out`
          : t`Set by the cutoff`;
  const byHand = edit !== undefined || mark !== undefined;
  return (
    <>
      <div className="flex items-start gap-2.5">
        <CellRing state={state} byHand={byHand} className="mt-0.5 size-6" />
        <div className="grid min-w-0 flex-1 gap-0.5">
          <strong className="text-body font-semibold text-fg" data-testid="cell-state">
            {names[state]}
          </strong>
          <span className="text-body-sm text-fg-dim" data-testid="cell-why" data-phi="">
            {why}
            {byHand && who !== undefined ? <Trans>, {who}</Trans> : null}
            {byHand && when !== null ? `, ${when}` : null}
          </span>
        </div>
      </div>
      {session.canChange ? (
        <StateButtons tools={tools} current={mark ?? edit?.state ?? null} />
      ) : null}
      {session.canChange && byHand ? (
        <Button
          size="sm"
          variant="ghost"
          className="justify-self-start"
          onClick={tools.letCutoffDecide}
        >
          {edit === undefined ? (
            <Trans>Let the cutoff decide</Trans>
          ) : edit.kind === "add" ? (
            <Trans>Remove this cell</Trans>
          ) : (
            <Trans>Put the first outline back</Trans>
          )}
          <Keycap size="sm" action="kclear" />
        </Button>
      ) : null}
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-body-sm text-fg-dim">
        <Fact id="darkness" name={<Trans>Darkness</Trans>}>
          {measured ? (
            darkness.toFixed(2)
          ) : session.canChange ? (
            <Trans>Measured after submitting</Trans>
          ) : (
            <Trans>Being measured</Trans>
          )}
        </Fact>
        {measured ? (
          <Fact id="distance" name={<Trans>Distance to the cutoff</Trans>}>
            {Math.abs(away) < 0.005 ? (
              <Trans>At the cutoff</Trans>
            ) : away > 0 ? (
              <Trans>{away.toFixed(2)} darker</Trans>
            ) : (
              <Trans>{Math.abs(away).toFixed(2)} lighter</Trans>
            )}
          </Fact>
        ) : null}
        <Fact id="size" name={<Trans>Size</Trans>}>
          {micronsPerPixel === null
            ? t`${Math.round(area).toLocaleString("en-GB")} px²`
            : t`${(area * micronsPerPixel ** 2).toFixed(1)} µm²`}
        </Fact>
        {loaded === null || loaded === undefined ? null : (
          <>
            <Fact id="class" name={<Trans>Class from the model</Trans>}>
              {classes[loaded.classIndex]?.name ?? <Trans>No class</Trans>}
            </Fact>
            {scoreHidden ? null : (
              <Fact id="score" name={<Trans>Score of the model</Trans>}>
                {loaded.score.toFixed(2)}
              </Fact>
            )}
          </>
        )}
        {number > 0 ? (
          <Fact id="number" name={<Trans>Cell number</Trans>}>
            {number}
          </Fact>
        ) : null}
      </dl>
    </>
  );
}

export function CountCellCard(
  props: Omit<Parameters<typeof OneCell>[0], "cell"> & { cell: CellRef | null },
) {
  const { t } = useLingui();
  const { cell, tools, session } = props;
  const many = tools.selected.size;
  if (many === 0 || tools.asked !== null || tools.reshaping !== null) return null;
  return (
    <DockCard section="objects" order={-4}>
      <Zone aria-label={t`Selected cells`} data-testid="count-cell" data-cell={cell ?? ""}>
        {cell === null ? (
          <>
            <strong className="text-body font-semibold text-fg">
              <Trans>{many.toLocaleString("en-GB")} cells selected</Trans>
            </strong>
            {session.canChange ? <StateButtons tools={tools} current={null} /> : null}
          </>
        ) : (
          <OneCell key={cell} {...props} cell={cell} />
        )}
      </Zone>
    </DockCard>
  );
}
