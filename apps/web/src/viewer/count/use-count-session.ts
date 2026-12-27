import {
  ApiError,
  addCountEdit,
  type CountEdit,
  changeCountEdit,
  changeTaskCount,
  changeTaskCountMarks,
  getGetCellStainFileUrl,
  getGetTaskCountQueryKey,
  getGetTaskCountTableUrl,
  getListCountEditsQueryKey,
  getListTaskCountMarksQueryKey,
  measureTaskCount,
  removeCountEdit,
  reopenTaskCount,
  type StainMark,
  submitTaskCount,
  type TaskCountState,
  useGetTaskCount,
  useListCellsInside,
  useListCountEdits,
  useListTaskCountMarks,
} from "@parfocal/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { okData } from "../../screens/placeholder.tsx";
import { marksOf, rulesOf, sameRules, savedRules } from "../stain/stain-rules.ts";
import {
  brownWeights,
  type CountRules,
  cellDarkness,
  cellStateIndexes,
  decodePfc,
  fetchBytes,
  numberOfRow,
  type PagedCells,
  readCellStain,
  rowOfNumber,
} from "../viewer-engine.ts";
import { type CountEditItem, countNumbers, hiddenRows, undefinedCells } from "./count-model.ts";
import {
  type Change,
  type CountBase,
  CountStore,
  type CountTransport,
  type SaveProblem,
} from "./count-store.ts";

const pollMs = 2000;
const otherPeopleMs = 30_000;
const marksPerRequest = 5000;
const settleMs = 400;

const sameOrigin: typeof fetch = (input, init) =>
  fetch(input, { ...init, credentials: "same-origin" });

const itemOf = (edit: CountEdit): Omit<CountEditItem, "key"> & { id: string } => ({
  id: edit.id,
  kind: edit.kind,
  outline: edit.outline,
  hides: edit.hides,
  state: edit.state,
  darkness: edit.darkness,
  inside: edit.inside,
  by: edit.by,
  at: edit.at,
});

const listed = (edit: CountEdit): CountEditItem => {
  const { id, ...item } = itemOf(edit);
  return { ...item, key: id };
};

export function problemOf(error: unknown): SaveProblem {
  const code = error instanceof ApiError ? error.problem?.code : undefined;
  if (code === "stain-count-changed") return "stale";
  return code === "count-submitted" ? "locked" : "failed";
}

function transportOf(taskId: string, slideId: string): CountTransport {
  return {
    saveRules: async (revision, rules) => {
      const answer = await changeTaskCount(taskId, slideId, { revision, rules: savedRules(rules) });
      return { revision: okData(answer)?.revision };
    },
    saveMarks: async (marks) => {
      const before: StainMark[] = [];
      for (let from = 0; from < marks.length; from += marksPerRequest) {
        const answer = await changeTaskCountMarks(taskId, slideId, {
          marks: marks.slice(from, from + marksPerRequest),
        });
        before.push(...(okData(answer)?.marks ?? []));
      }
      return { before };
    },
    addEdit: async (draft) => {
      const answer = await addCountEdit(taskId, slideId, {
        ...draft,
        outline: [...draft.outline],
        hides: [...draft.hides],
      });
      if (answer.status !== 201) throw new Error("The new cell came back empty");
      return itemOf(answer.data);
    },
    removeEdit: async (id) => {
      await removeCountEdit(taskId, slideId, id);
    },
    changeEdit: async (id, state) => {
      await changeCountEdit(taskId, slideId, id, { state });
    },
  };
}

const nothing = () => () => {};
const noView = () => null;

export function useCountSession({
  taskId,
  slideId,
  paged,
  onProblem,
}: {
  taskId: string;
  slideId: string;
  paged: PagedCells | null;
  onProblem: (problem: SaveProblem, change: Change, now: TaskCountState | undefined) => void;
}) {
  const client = useQueryClient();
  const [person, setPerson] = useState<string | null>(null);
  const params = useMemo(() => (person === null ? undefined : { user_id: person }), [person]);
  const stateQuery = useGetTaskCount(taskId, slideId, params, {
    query: {
      refetchInterval: (query) => {
        const now = okData(query.state.data);
        if (now?.status === "queued") return pollMs;
        return now?.way === "together" && now.submitted_at === null ? otherPeopleMs : false;
      },
    },
  });
  const state = okData(stateQuery.data);
  const unseen = state?.way === "own" && state.user_id === null;
  const ready = state?.status === "ready" && !unseen;
  const together = state?.way === "together" && state.submitted_at === null;
  const file = useQuery({
    queryKey: ["cell-stain-file", state?.result_set_id],
    enabled: ready,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async ({ signal }) =>
      readCellStain(
        await decodePfc(
          await fetchBytes(getGetCellStainFileUrl(state?.result_set_id ?? ""), sameOrigin, signal),
        ),
      ),
  });
  const marksQuery = useListTaskCountMarks(taskId, slideId, params, {
    query: { enabled: ready, refetchInterval: together ? otherPeopleMs : false },
  });
  const editsQuery = useListCountEdits(taskId, slideId, params, {
    query: {
      enabled: ready,
      refetchInterval: (query) => {
        if (together) return otherPeopleMs;
        const waits = okData(query.state.data)?.some((edit) => edit.darkness === null) === true;
        return waits && state?.submitted_at != null ? pollMs : false;
      },
    },
  });
  const insideQuery = useListCellsInside(taskId, slideId, {
    query: { enabled: ready && state.inside !== null, staleTime: Number.POSITIVE_INFINITY },
  });
  const keptMarks = okData(marksQuery.data);
  const keptEdits = okData(editsQuery.data);
  const base = useMemo((): CountBase | null => {
    if (!ready || keptMarks === undefined || keptEdits === undefined) return null;
    return {
      revision: state.count.revision,
      rules: rulesOf(state.count.rules),
      marks: marksOf(keptMarks),
      edits: keptEdits.map(listed),
    };
  }, [ready, state, keptMarks, keptEdits]);

  const reload = useCallback(
    () =>
      Promise.all([
        client.invalidateQueries({ queryKey: getGetTaskCountQueryKey(taskId, slideId) }),
        client.invalidateQueries({ queryKey: getListTaskCountMarksQueryKey(taskId, slideId) }),
        client.invalidateQueries({ queryKey: getListCountEditsQueryKey(taskId, slideId) }),
        client.invalidateQueries({ queryKey: [getGetTaskCountTableUrl(taskId, slideId)] }),
        client.invalidateQueries({
          predicate: ({ queryKey: [key] }) =>
            typeof key === "string" &&
            key.startsWith(`${getGetTaskCountQueryKey(taskId, slideId)[0]}/cells/`),
        }),
      ]),
    [client, taskId, slideId],
  );
  const latest = useRef({ onProblem, reload, refetch: stateQuery.refetch });
  latest.current = { onProblem, reload, refetch: stateQuery.refetch };
  const [draft, setDraft] = useState<CountRules | null>(null);
  const [store, setStore] = useState<CountStore | null>(null);
  useEffect(() => {
    if (base === null) return;
    if (store !== null) {
      store.setBase(base);
      return;
    }
    setStore(
      new CountStore(base, {
        transport: transportOf(taskId, slideId),
        problemOf,
        onProblem: (problem, change) => {
          setDraft(null);
          void latest.current
            .refetch()
            .then((now) => latest.current.onProblem(problem, change, okData(now.data)));
        },
        onSettled: () => void latest.current.reload(),
      }),
    );
  }, [base, store, taskId, slideId]);
  const view = useSyncExternalStore(store?.subscribe ?? nothing, store?.read ?? noView);

  const rules = draft ?? view?.rules ?? null;
  const drafting = useRef(draft);
  drafting.current = draft;
  const timer = useRef(0);
  const settle = useCallback(() => {
    window.clearTimeout(timer.current);
    const next = drafting.current;
    if (next === null || store === null) return;
    drafting.current = null;
    setDraft(null);
    if (!sameRules(next, store.read().rules)) store.apply({ rules: next });
  }, [store]);
  const move = useCallback((next: CountRules) => {
    drafting.current = next;
    setDraft(next);
  }, []);
  const nudge = useCallback(
    (change: (rules: CountRules) => CountRules) => {
      const now = drafting.current ?? store?.read().rules;
      if (now === undefined) return;
      move(change(now));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(settle, settleMs);
    },
    [store, move, settle],
  );
  useEffect(() => settle, [settle]);

  const weightsKey =
    rules === null ? "" : (brownWeights(rules.hematoxylin, rules.dab)?.join() ?? "");
  const stain = file.data;
  const darkness = useMemo(() => {
    const [red, green, blue] = weightsKey.split(",").map(Number);
    if (stain === undefined || red === undefined || green === undefined || blue === undefined)
      return null;
    return cellDarkness(stain, [red, green, blue]);
  }, [stain, weightsKey]);
  const insideCells = okData(insideQuery.data)?.cells ?? null;
  const insideKnown = state?.inside === null || insideQuery.isSuccess;
  const outside = useMemo(() => {
    if (paged === null || insideCells === null) return [];
    const inside = new Set(insideCells);
    const found: number[] = [];
    for (let row = 0; row < paged.summary.count; row++) {
      const cell = numberOfRow(paged.summary, row);
      if (!inside.has(cell)) found.push(cell);
    }
    return found;
  }, [paged, insideCells]);
  const marks = view?.marks;
  const edits = view?.edits;
  const hidden = useMemo(() => {
    if (paged === null || edits === undefined) return null;
    const { summary } = paged;
    return hiddenRows(summary.count, (cell) => rowOfNumber(summary, cell), edits, outside);
  }, [paged, edits, outside]);
  const states = useMemo(() => {
    if (darkness === null || rules === null || paged === null || marks === undefined) return null;
    const { summary } = paged;
    if (darkness.length !== summary.count) return null;
    return cellStateIndexes(
      darkness,
      summary.classIndex,
      marks,
      (cell) => rowOfNumber(summary, cell),
      rules,
    );
  }, [darkness, rules, paged, marks]);
  const counted = useMemo(() => {
    if (states === null || hidden === null || edits === undefined || rules === null) return null;
    if (darkness === null || stain === undefined || paged === null || !insideKnown) return null;
    const { summary } = paged;
    return {
      states,
      hidden,
      darkness,
      stain,
      numbers: countNumbers({
        states,
        hidden,
        edits,
        graded: rules.cutoffs.length === 3,
        cutoffs: rules.cutoffs,
      }),
      open: undefinedCells(states, hidden, (row) => numberOfRow(summary, row)),
    };
  }, [states, hidden, edits, rules, darkness, stain, paged, insideKnown]);

  const rowOf = useCallback(
    (cell: number) => (paged === null ? -1 : rowOfNumber(paged.summary, cell)),
    [paged],
  );
  const [sending, setSending] = useState<"submit" | "reopen" | "measure" | null>(null);
  const run = async (name: "submit" | "reopen" | "measure", work: () => Promise<unknown>) => {
    setSending(name);
    try {
      await work();
    } finally {
      await reload();
      setSending(null);
    }
  };
  return {
    state,
    unseen,
    failedToLoad: stateQuery.isError || file.isError || marksQuery.isError || editsQuery.isError,
    retrying: stateQuery.isFetching || file.isFetching,
    retry: () => {
      void stateQuery.refetch();
      void file.refetch();
      void reload();
    },
    store,
    view,
    rules,
    counted,
    canChange: state?.can_change === true && state.submitted_at === null,
    person,
    setPerson: (next: string | null) => {
      setStore(null);
      setPerson(next);
    },
    move,
    settle,
    nudge,
    sending,
    measuring: sending === "measure" || state?.status === "queued",
    measure: () => run("measure", () => measureTaskCount(taskId, slideId)),
    submit: (reason: string | null) =>
      run("submit", async () => {
        settle();
        if ((await store?.whenIdle()) === false) throw new Error("the last change was not saved");
        await submitTaskCount(taskId, slideId, { not_countable: reason });
      }),
    reopen: () => run("reopen", () => reopenTaskCount(taskId, slideId, params)),
    rowOf,
    params,
  };
}

export type CountSession = ReturnType<typeof useCountSession>;
