import { useLingui } from "@lingui/react/macro";
import {
  getGetCellStainFileUrl,
  getGetCellStainQueryKey,
  getListStainMarksQueryKey,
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

const pollMs = 2000;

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
  const measure = useMeasureCellStain();
  const change = useChangeStainCount();
  const mark = useChangeStainMarks();
  const lock = useLockStainCount();
  const reload = useCallback(
    () => client.invalidateQueries({ queryKey: getGetCellStainQueryKey(setId) }),
    [client, setId],
  );
  const move = useCallback((next: CountRules) => {
    latest.current = next;
    setDraft(next);
  }, []);
  const save = async (next: CountRules, before: CountRules | null) => {
    if (state === undefined) return;
    try {
      await change.mutateAsync({
        resultSetId: setId,
        data: { revision: state.count.revision, rules: savedRules(next) },
      });
      if (before !== null) setUndoable(before);
    } catch {
      showUndoToast({ message: t`The cutoff was not saved. Someone else may have changed it.` });
    }
    await reload();
    setDraft((now) => (now !== null && sameRules(now, next) ? null : now));
  };
  const [undoable, setUndoable] = useState<CountRules | null>(null);
  const settle = () => {
    const next = latest.current;
    if (next === null || saved === null || sameRules(next, saved)) return setDraft(null);
    void save(next, saved);
  };
  const undo = () => {
    if (undoable === null) return;
    setUndoable(null);
    move(undoable);
    void save(undoable, null);
  };
  const markCells = async (
    cells: readonly number[],
    wanted: StainMarkName | null,
  ): Promise<void> => {
    if (cells.length === 0) return;
    try {
      const answer = await mark.mutateAsync({
        resultSetId: setId,
        data: { marks: cells.map((cell) => ({ cell, mark: wanted })) },
      });
      const before = okData(answer)?.marks ?? [];
      await client.invalidateQueries({ queryKey: getListStainMarksQueryKey(setId) });
      showUndoToast({
        message:
          cells.length === 1 ? t`Cell ${cells[0] ?? 0} changed` : t`${cells.length} cells changed`,
        undo: () => {
          mark
            .mutateAsync({ resultSetId: setId, data: { marks: before } })
            .then(() => client.invalidateQueries({ queryKey: getListStainMarksQueryKey(setId) }))
            .catch(() => showUndoToast({ message: t`The change could not be undone` }));
        },
      });
    } catch {
      showUndoToast({ message: t`The cells were not changed. Try again.` });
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
    canUndo: undoable !== null,
    measuring: measure.isPending || state?.status === "queued",
    ask: () => void measure.mutateAsync({ resultSetId: setId }).finally(() => void reload()),
    setLocked: (locked: boolean) =>
      void lock.mutateAsync({ resultSetId: setId, data: { locked } }).finally(() => void reload()),
    move,
    settle,
    undo,
    markCells,
  };
}

export type StainCountView = ReturnType<typeof useStainCount>;
