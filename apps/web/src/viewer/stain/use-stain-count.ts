import { useLingui } from "@lingui/react/macro";
import {
  getGetCellStainFileUrl,
  getGetCellStainQueryKey,
  getGetStainTableQueryKey,
  getListStainMarksQueryKey,
  type StainMark,
  useChangeStainCount,
  useChangeStainMarks,
  useGetCellStain,
  useListStainMarks,
  useLockStainCount,
  useMeasureCellStain,
} from "@parfocal/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";
import { okData } from "../../screens/placeholder.tsx";
import { showUndoToast } from "../../shell/undo-toasts.tsx";
import {
  brownWeights,
  type CellStain,
  type CountRules,
  cellDarkness,
  cellStateIndexes,
  decodePfc,
  fetchBytes,
  type PagedCells,
  readCellStain,
  rowOfNumber,
  type StainMarkName,
  type StainNumbers,
  stainNumbers,
} from "../viewer-engine.ts";
import { marksOf, rulesOf, sameRules, savedRules } from "./stain-rules.ts";
import { useStateNames } from "./state-names.ts";

const pollMs = 2000;
const marksPerRequest = 5000;

const sameOrigin: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: "same-origin" });

export type CountedCells = {
  readonly darkness: Float64Array;
  readonly states: Uint8Array;
  readonly numbers: StainNumbers;
  readonly stain: CellStain;
};

export function useStainCount(setId: string, paged: PagedCells | null, open: boolean) {
  const { t } = useLingui();
  const names = useStateNames();
  const client = useQueryClient();
  const state = okData(
    useGetCellStain(setId, {
      query: {
        enabled: open,
        refetchInterval: (query) =>
          okData(query.state.data)?.status === "queued" ? pollMs : false,
      },
    }).data,
  );
  const ready = open && state?.status === "ready";
  const file = useQuery({
    queryKey: ["cell-stain-file", setId],
    enabled: ready,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }) =>
      readCellStain(
        await decodePfc(await fetchBytes(getGetCellStainFileUrl(setId), sameOrigin, signal)),
      ),
  });
  const kept = okData(useListStainMarks(setId, { query: { enabled: ready } }).data);
  const marks = useMemo(() => marksOf(kept), [kept]);
  const saved = useMemo(() => (state ? rulesOf(state.count.rules) : null), [state]);
  const [draft, setDraft] = useState<CountRules | null>(null);
  const rules = draft ?? saved;
  const latest = useRef(rules);
  latest.current = rules;
  const wanted = useRef<CountRules | null>(null);
  const saving = useRef(false);
  const [earlier, setEarlier] = useState<readonly CountRules[]>([]);
  const measure = useMeasureCellStain();
  const change = useChangeStainCount();
  const mark = useChangeStainMarks();
  const lock = useLockStainCount();
  const reload = useCallback(
    () =>
      Promise.all([
        client.invalidateQueries({ queryKey: getGetCellStainQueryKey(setId) }),
        client.invalidateQueries({ queryKey: getGetStainTableQueryKey(setId) }),
      ]),
    [client, setId],
  );
  const reloadMarks = useCallback(
    () =>
      Promise.all([
        client.invalidateQueries({ queryKey: getListStainMarksQueryKey(setId) }),
        client.invalidateQueries({ queryKey: getGetStainTableQueryKey(setId) }),
      ]),
    [client, setId],
  );
  const move = useCallback((next: CountRules) => {
    latest.current = next;
    setDraft(next);
  }, []);
  const persist = async () => {
    if (saving.current || state === undefined || saved === null) return;
    saving.current = true;
    let kept = saved;
    let revision = state.count.revision;
    try {
      while (wanted.current !== null && !sameRules(wanted.current, kept)) {
        const next = wanted.current;
        const answer = await change.mutateAsync({
          resultSetId: setId,
          data: { revision, rules: savedRules(next) },
        });
        revision = okData(answer)?.revision ?? revision + 1;
        kept = next;
        if (sameRules(wanted.current, kept)) await reload();
      }
    } catch {
      showUndoToast({ message: t`The cutoff was not saved. Someone else may have changed it.` });
      wanted.current = null;
      setEarlier([]);
      setDraft(null);
      await reload();
    }
    saving.current = false;
    setDraft((now) => (now !== null && sameRules(now, kept) ? null : now));
  };
  const settle = () => {
    const next = latest.current;
    const before = wanted.current ?? saved;
    if (next === null || before === null || sameRules(next, before)) return;
    setEarlier((steps) => [...steps, before]);
    wanted.current = next;
    void persist();
  };
  const undo = () => {
    const back = earlier.at(-1);
    if (back === undefined) return;
    setEarlier((steps) => steps.slice(0, -1));
    move(back);
    wanted.current = back;
    void persist();
  };
  const sendMarks = async (marks: readonly StainMark[]): Promise<StainMark[]> => {
    const before: StainMark[] = [];
    for (let from = 0; from < marks.length; from += marksPerRequest) {
      const answer = await mark.mutateAsync({
        resultSetId: setId,
        data: { marks: marks.slice(from, from + marksPerRequest) },
      });
      before.push(...(okData(answer)?.marks ?? []));
    }
    return before;
  };
  const markCells = async (
    cells: readonly number[],
    wantedMark: StainMarkName | null,
  ): Promise<boolean> => {
    if (cells.length === 0) return false;
    try {
      const before = await sendMarks(cells.map((cell) => ({ cell, mark: wantedMark })));
      await reloadMarks();
      showUndoToast({
        message:
          wantedMark === null
            ? t`The cutoff decides cell ${cells[0] ?? 0} again`
            : cells.length === 1
              ? t`Cell ${cells[0] ?? 0} set to ${names[wantedMark]}`
              : t`${cells.length} cells set to ${names[wantedMark]}`,
        undo: () => {
          sendMarks(before)
            .then(reloadMarks)
            .catch(() => showUndoToast({ message: t`The change could not be undone` }));
        },
      });
      return true;
    } catch {
      showUndoToast({ message: t`The cells were not changed. Try again.` });
      return false;
    }
  };
  const weights = useMemo(
    () => (rules === null ? null : brownWeights(rules.hematoxylin, rules.dab)),
    [rules],
  );
  const weightsKey = weights?.join() ?? "";
  const darkness = useMemo(() => {
    const parts = weightsKey.split(",").map(Number);
    if (file.data === undefined || parts.length !== 3) return null;
    return cellDarkness(file.data, [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0]);
  }, [file.data, weightsKey]);
  const counted = useMemo((): CountedCells | null => {
    if (darkness === null || rules === null || paged === null || file.data === undefined)
      return null;
    if (darkness.length !== paged.summary.count) return null;
    const states = cellStateIndexes(
      darkness,
      paged.summary.classIndex,
      marks,
      (cell) => rowOfNumber(paged.summary, cell),
      rules,
    );
    return {
      darkness,
      states,
      numbers: stainNumbers(states, rules.cutoffs.length === 3),
      stain: file.data,
    };
  }, [darkness, rules, paged, marks, file.data]);
  return {
    state,
    rules,
    counted,
    marks,
    failedToLoad: file.isError,
    canUndo: earlier.length > 0,
    asking: measure.isPending,
    saving: change.isPending,
    locking: lock.isPending,
    measuring: measure.isPending || state?.status === "queued",
    ask: () => void measure.mutateAsync({ resultSetId: setId }).finally(() => void reload()),
    setLocked: (locked: boolean) =>
      void lock.mutateAsync({ resultSetId: setId, data: { locked } }).finally(() => void reload()),
    move,
    settle,
    undo,
    markCells,
    rowOf: (cell: number) => (paged === null ? -1 : rowOfNumber(paged.summary, cell)),
  };
}

export type StainCountView = ReturnType<typeof useStainCount>;
