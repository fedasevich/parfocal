import { HttpResponse, http, type RequestHandler } from "msw";
import type {
  AllStainMarks,
  AssignedTask,
  CountEdit,
  CountEditChange,
  CountEditDraft,
  CountSubmission,
  FinishedCount,
  Mark,
  MyStatus,
  MyTask,
  ReviewTaskDetail,
  StainCount,
  StainCountChange,
  StainMarkChanges,
  StainMarks,
  State,
  TaskChange,
  TaskCountState,
  TaskDeletion,
  TaskStates,
} from "../generated/api.ts";
import { cellsInside, fakeCountAgreement, fakeCountTable, outlineInside } from "./count-numbers.ts";
import {
  changeCountTask,
  countKey,
  countTaskOf,
  countTasks,
  type FakeCount,
  fakeCountRefusal,
  freshCount,
  ownerOf,
  readCounts,
  removeCountTask,
  setFakeCountRefusal,
  submittedAtOf,
  writeCounts,
} from "./count-store.ts";
import { fakeSetCellCount } from "./fake-set-cells.ts";
import { type PersonKey, people, projects } from "./scenario.ts";
import { fakeView } from "./view.ts";

const refused = (code: string, title: string, status: number) =>
  HttpResponse.json(
    { type: `https://parfocal.eu/problems/${code}`, title, status, code },
    { status, headers: { "content-type": "application/problem+json" } },
  );

const submittedAnswer = () =>
  refused("count-submitted", "This count is submitted. A project owner can open it again", 409);
const notAssigned = () =>
  refused("not-assigned", "Only the people assigned to this slide count it", 403);
const hiddenAnswer = () =>
  refused("other-count-hidden", "Other counts stay hidden until everyone has submitted", 403);
const stillOpen = () =>
  refused("counts-still-open", "Not everyone has submitted their count of this slide", 409);

const me = () => people[fakeView().viewer].id;

type Named = { taskId: string; slideId: string };
type Seat = {
  task: ReviewTaskDetail;
  slide: ReviewTaskDetail["slides"][number];
  own: boolean;
  assigned: boolean;
  waiting: string[];
};

const seatOf = ({ taskId, slideId }: Named): Seat | null => {
  const task = countTaskOf(taskId);
  const slide = task?.slides.find((item) => item.slide_id === slideId);
  if (task === undefined || slide === undefined) return null;
  return {
    task,
    slide,
    own: task.count?.way === "own",
    assigned: slide.reviewer_ids.includes(me()),
    waiting: slide.reviewer_ids.filter((id) => submittedAtOf(task, slideId, id) === null),
  };
};

const gone = () => refused("not-found", "Not found", 404);

const storedCount = ({ task, slide }: Seat, owner: string): FakeCount =>
  readCounts().counts[countKey(task.id, slide.slide_id, owner)] ??
  freshCount(task.count ?? { way: "together" });

const keep = ({ task, slide }: Seat, owner: string, next: FakeCount): FakeCount => {
  writeCounts((store) => ({
    ...store,
    counts: { ...store.counts, [countKey(task.id, slide.slide_id, owner)]: next },
  }));
  return next;
};

const toCount = (count: FakeCount): StainCount => ({
  revision: count.revision,
  rules: count.rules,
  changed_by_user_id: count.changedBy,
  changed_at: count.changedAt,
  locked_at: count.submittedAt,
  locked_by_user_id: count.submittedBy,
});

const isOwner = (task: ReviewTaskDetail) =>
  projects.some((project) => project.id === task.project_id && project.owner === fakeView().viewer);

const stateOf = (seat: Seat, wanted: string | null): TaskCountState => {
  const { task, slide, own, assigned, waiting } = seat;
  const whose = own ? (wanted ?? (assigned ? me() : null)) : null;
  const count =
    own && whose === null
      ? freshCount(task.count ?? { way: "own" })
      : storedCount(seat, whose ?? "shared");
  const status = readCounts().status[slide.result_set_id ?? ""] ?? null;
  return {
    status,
    measured: status === "ready" ? fakeSetCellCount : null,
    cells: fakeSetCellCount,
    brown_outside: status === "ready" ? 0.08 : null,
    count: toCount(count),
    can_change: assigned && count.submittedAt === null && (!own || whose === me()),
    can_lock: isOwner(task),
    can_measure: assigned,
    count_hidden: false,
    way: own ? "own" : "together",
    result_set_id: slide.result_set_id ?? "",
    user_id: whose,
    submitted_at: count.submittedAt,
    submitted_by: count.submittedBy,
    waiting_for: waiting,
    people: slide.reviewer_ids.map((id) => ({
      user_id: id,
      submitted_at: submittedAtOf(task, slide.slide_id, id),
    })),
    inside: task.only_inside ?? null,
    not_countable: count.notCountable,
  };
};

type Answer = Response | Promise<Response>;

const wantedOf = (request: Request) => new URL(request.url).searchParams.get("user_id");

const reading =
  (answer: (seat: Seat, count: FakeCount, request: Request) => Answer) =>
  ({ params, request }: { params: Named; request: Request }): Answer => {
    const seat = seatOf(params);
    if (seat === null) return gone();
    const wanted = wantedOf(request);
    if (seat.own && wanted !== null && wanted !== me() && seat.waiting.length > 0)
      return hiddenAnswer();
    const whose = seat.own ? (wanted ?? (seat.assigned ? me() : null)) : "shared";
    if (whose === null) return stillOpen();
    return answer(seat, storedCount(seat, whose), request);
  };

const writing =
  <Body>(answer: (seat: Seat, owner: string, count: FakeCount, body: Body) => Answer) =>
  async ({ params, request }: { params: Named; request: Request }): Promise<Response> => {
    const seat = seatOf(params);
    if (seat === null) return gone();
    if (seat.task.withdrawn_at)
      return refused(
        "task-withdrawn",
        "The task was withdrawn. There is nothing left to decide",
        409,
      );
    if (!seat.assigned) return notAssigned();
    if (fakeCountRefusal() === "failed")
      return refused("server-error", "Something went wrong on our side", 500);
    const owner = ownerOf(seat.task, me());
    const count = storedCount(seat, owner);
    if (count.submittedAt !== null) return submittedAnswer();
    const text = await request.text();
    return answer(seat, owner, count, (text === "" ? null : JSON.parse(text)) as Body);
  };

const now = () => new Date().toISOString();

const base = "*/api/review-tasks/:taskId/slides/:slideId/count";

const marksOf = (count: FakeCount): AllStainMarks => {
  const cells = (wanted: Mark) =>
    count.marks
      .filter(({ mark }) => mark === wanted)
      .map(({ cell }) => cell)
      .sort((a, b) => a - b);
  return {
    negative: cells("negative"),
    undefined: cells("undefined"),
    positive: cells("positive"),
    left_out: cells("left-out"),
  };
};

const changeRules = writing<StainCountChange>((seat, owner, count, change) => {
  if (fakeCountRefusal() === "stale") {
    setFakeCountRefusal(null);
    keep(seat, owner, {
      ...count,
      revision: count.revision + 1,
      rules: { ...count.rules, cutoffs: [0.3] },
      changedBy: people.SM.id,
      changedAt: now(),
    });
    return refused("stain-count-changed", "Someone else changed this count. Load it again", 409);
  }
  if (change.revision !== count.revision)
    return refused("stain-count-changed", "Someone else changed this count. Load it again", 409);
  const next = keep(seat, owner, {
    ...count,
    revision: count.revision + 1,
    rules: { ...count.rules, ...change.rules },
    changedBy: me(),
    changedAt: now(),
  });
  return HttpResponse.json(toCount(next));
});

const changeMarks = writing<StainMarkChanges>((seat, owner, count, { marks }) => {
  const kept = new Map(count.marks.map((mark) => [mark.cell, mark]));
  const before: StainMarks = {
    marks: marks.map(({ cell }) => ({ cell, mark: kept.get(cell)?.mark ?? null })),
  };
  for (const { cell, mark } of marks) {
    if (mark === null) kept.delete(cell);
    else kept.set(cell, { cell, mark, by: me(), at: now() });
  }
  keep(seat, owner, { ...count, marks: [...kept.values()] });
  return HttpResponse.json(before);
});

const addEdit = writing<CountEditDraft>((seat, owner, count, draft) => {
  const hides = draft.hides ?? [];
  if (count.edits.some((edit) => edit.hides.some((cell) => hides.includes(cell))))
    return refused("cell-already-edited", "One of these cells is already merged or reshaped", 409);
  const edit: CountEdit = {
    id: crypto.randomUUID(),
    kind: draft.kind,
    outline: draft.outline,
    hides,
    state: draft.state,
    darkness: null,
    inside: outlineInside(seat.task, draft.outline),
    by: me(),
    at: now(),
  };
  keep(seat, owner, { ...count, edits: [...count.edits, edit] });
  return HttpResponse.json(edit, { status: 201 });
});

const listEdits = reading((seat, count) => {
  const answer = HttpResponse.json(count.edits);
  if (count.edits.some((edit) => edit.darkness === null)) {
    const measured = count.edits.map((edit) => ({
      ...edit,
      darkness: edit.darkness ?? (edit.state === "positive" ? 0.42 : 0.08),
    }));
    const entry = Object.entries(readCounts().counts).find(
      ([key, item]) =>
        key.startsWith(countKey(seat.task.id, seat.slide.slide_id, "")) &&
        item.edits[0]?.id === count.edits[0]?.id,
    );
    if (entry) keep(seat, entry[0].split("/")[2] ?? "shared", { ...count, edits: measured });
  }
  return answer;
});

const submit = writing<CountSubmission>((seat, owner, count, body) => {
  const { first, ...rest } = {
    ...count,
    submittedAt: now(),
    submittedBy: me(),
    notCountable: body.not_countable ?? null,
  };
  keep(seat, owner, { ...rest, first: first ?? rest });
  const next = seatOf({ taskId: seat.task.id, slideId: seat.slide.slide_id });
  return HttpResponse.json(stateOf(next ?? seat, null));
});

const reopen = ({ params, request }: { params: Named; request: Request }): Response => {
  const seat = seatOf(params);
  if (seat === null) return gone();
  if (!isOwner(seat.task))
    return refused("project-owners-only", "Only an owner of this project changes it", 403);
  const wanted = wantedOf(request);
  const owner = seat.own ? (wanted ?? (seat.assigned ? me() : null)) : "shared";
  if (owner === null) return refused("name-a-person", "Say whose count to open again", 400);
  const count = storedCount(seat, owner);
  if (count.submittedAt === null)
    return refused("count-not-submitted", "This count is not submitted", 409);
  keep(seat, owner, { ...count, submittedAt: null, submittedBy: null, notCountable: null });
  return HttpResponse.json(stateOf(seatOf(params) ?? seat, null));
};

const csvHead =
  "slide,person,region,positive,negative,undefined,positive_percent,lowest_percent,highest_percent";

const csvOf = async (seat: Seat, counts: [string, FakeCount][]) => {
  const percent = (share: number | null | undefined) =>
    share == null ? "" : (100 * share).toFixed(2);
  const rows = await Promise.all(
    counts.map(async ([person, count]) => {
      const table = await fakeCountTable(seat.task, count);
      return [table.whole, ...table.regions].map((row) =>
        [
          table.slide_label,
          person,
          row.object ?? "whole slide",
          row.positive,
          row.negative,
          row.undefined,
          percent(row.positive_share),
          percent(row.share_low),
          percent(row.share_high),
        ].join(","),
      );
    }),
  );
  return new HttpResponse([csvHead, ...rows.flat(), ""].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="Demo-slide-stained-cells.csv"',
    },
  });
};

const personOf = (id: string): string =>
  (Object.keys(people) as PersonKey[]).map((key) => people[key]).find((item) => item.id === id)
    ?.name ?? "";

const downloadTable = ({ params, request }: { params: Named; request: Request }): Answer => {
  const seat = seatOf(params);
  if (seat === null) return gone();
  if (!seat.own) return csvOf(seat, [["", storedCount(seat, "shared")]]);
  const wanted = wantedOf(request);
  if (seat.waiting.length > 0) {
    if (wanted !== null && wanted !== me()) return hiddenAnswer();
    if (!seat.assigned) return stillOpen();
    return csvOf(seat, [[personOf(me()), storedCount(seat, me())]]);
  }
  const whose = wanted === null ? seat.slide.reviewer_ids : [wanted];
  return csvOf(
    seat,
    whose.map((id) => [personOf(id), storedCount(seat, id)]),
  );
};

export const toCountStates = (task: ReviewTaskDetail): TaskStates => ({
  task_id: task.id,
  signed_off_at: null,
  left_open: 0,
  slides: task.slides.map((slide) => {
    const reviewers = slide.reviewer_ids.map((id) => {
      const at = submittedAtOf(task, slide.slide_id, id);
      const worked =
        readCounts().counts[countKey(task.id, slide.slide_id, ownerOf(task, id))] !== undefined;
      const state: State = at !== null ? "submitted" : worked ? "in-review" : "assigned";
      return { user_id: id, state, submitted_at: at };
    });
    const state: State = reviewers.every((item) => item.submitted_at !== null)
      ? "submitted"
      : reviewers.some((item) => item.state !== "assigned")
        ? "in-review"
        : "assigned";
    return { slide_id: slide.slide_id, state, reviewers };
  }),
});

const progressOf = (task: ReviewTaskDetail, userId: string) => {
  const mine = task.slides.filter((slide) => slide.reviewer_ids.includes(userId));
  const open = mine.filter((slide) => submittedAtOf(task, slide.slide_id, userId) === null);
  const worked = mine.some(
    (slide) =>
      readCounts().counts[countKey(task.id, slide.slide_id, ownerOf(task, userId))] !== undefined,
  );
  const status: MyStatus = open.length === 0 ? "submitted" : worked ? "in-review" : "not-started";
  return { assigned: mine.length, open, status };
};

const projectRefOf = (projectId: string) => {
  const project = projects.find((item) => item.id === projectId);
  return { id: projectId, code: project?.code ?? "", name: project?.name ?? "" };
};

export const countTasksOf = (viewer: PersonKey): MyTask[] =>
  countTasks()
    .filter((task) => !task.withdrawn_at)
    .filter((task) => task.slides.some((slide) => slide.reviewer_ids.includes(people[viewer].id)))
    .map((task) => {
      const { assigned, open, status } = progressOf(task, people[viewer].id);
      return {
        id: task.id,
        code: task.code,
        name: task.name,
        description: task.description ?? null,
        kind: "count",
        project: projectRefOf(task.project_id),
        scope: "whole-slide",
        scopes: ["whole-slide"],
        due_on: task.due_on,
        blinded: task.count?.way === "own",
        start_mode: "viewer",
        slides_submitted: assigned - open.length,
        slides_assigned: assigned,
        decisions: 0,
        status,
        next_slide_id: open[0]?.slide_id ?? null,
        created_by_user_id: task.created_by_user_id,
      };
    });

export const countTasksGivenBy = (viewer: PersonKey): AssignedTask[] =>
  countTasks()
    .filter((task) => task.created_by_user_id === people[viewer].id)
    .map((task) => {
      const reviewers = [...new Set(task.slides.flatMap((slide) => slide.reviewer_ids))].map(
        (id) => {
          const { assigned, open, status } = progressOf(task, id);
          return {
            user_id: id,
            slides_submitted: assigned - open.length,
            slides_assigned: assigned,
            state: status,
          };
        },
      );
      const status = reviewers.every((item) => item.state === "submitted")
        ? "submitted"
        : reviewers.every((item) => item.state === "not-started")
          ? "not-started"
          : "in-review";
      return {
        id: task.id,
        code: task.code,
        name: task.name,
        kind: "count",
        project: projectRefOf(task.project_id),
        due_on: task.due_on,
        status,
        open_disagreements: 0,
        reviewers,
      };
    });

type CountedSlide = ReviewTaskDetail["slides"][number];

const finishedCounts = (setId: string): Promise<FinishedCount[]> =>
  finishedWhere((_task, slide) => slide.result_set_id === setId);

const finishedWhere = (
  wanted: (task: ReviewTaskDetail, slide: CountedSlide) => boolean,
): Promise<FinishedCount[]> => {
  const found = countTasks().flatMap((task) =>
    task.slides
      .filter((slide) => wanted(task, slide))
      .flatMap((slide) => {
        const own = task.count?.way === "own";
        const open = slide.reviewer_ids.some(
          (id) => submittedAtOf(task, slide.slide_id, id) === null,
        );
        if (open) return [];
        return (own ? slide.reviewer_ids : ["shared"]).flatMap((owner) => {
          const count = readCounts().counts[countKey(task.id, slide.slide_id, owner)];
          const submittedAt = count?.submittedAt;
          if (count === undefined || !submittedAt) return [];
          return [
            fakeCountTable(task, count).then(({ whole }) => ({
              task_id: task.id,
              task_code: task.code,
              task_name: task.name,
              way: own ? ("own" as const) : ("together" as const),
              user_id: own ? owner : null,
              submitted_at: submittedAt,
              not_countable: count.notCountable,
              positive: whole.positive,
              negative: whole.negative,
              undefined: whole.undefined,
              positive_share: whole.positive_share,
              share_low: whole.share_low ?? null,
              share_high: whole.share_high ?? null,
            })),
          ];
        });
      }),
  );
  return Promise.all(found);
};

export const finishedSlidesOf = async (taskId: string) => {
  const task = countTaskOf(taskId);
  return Promise.all(
    (task?.slides ?? []).map(async (slide) => ({
      slideId: slide.slide_id,
      counts: await finishedWhere(
        (item, placed) => item.id === taskId && placed.slide_id === slide.slide_id,
      ),
    })),
  );
};

const holdsOwnOpen = (setId: string) =>
  countTasks().some(
    (task) =>
      task.count?.way === "own" &&
      task.slides.some(
        (slide) =>
          slide.result_set_id === setId &&
          slide.reviewer_ids.includes(me()) &&
          submittedAtOf(task, slide.slide_id, me()) === null,
      ),
  );

const changeTask = async ({
  params,
  request,
}: {
  params: { taskId: string };
  request: Request;
}) => {
  const task = countTaskOf(params.taskId);
  if (task === undefined) return undefined;
  const change = (await request.json()) as TaskChange;
  if (change.kind != null && change.kind !== "count")
    return refused("count-kind-fixed", "A counting task keeps its type", 409);
  const settings = task.count;
  if (change.count && settings) {
    const wanted = {
      way: change.count.way ?? settings.way,
      cutoff: change.count.cutoff ?? settings.cutoff ?? 0.2,
      undefined: change.count.undefined ?? settings.undefined ?? 0.03,
    };
    const differs =
      wanted.way !== settings.way ||
      wanted.cutoff !== settings.cutoff ||
      wanted.undefined !== settings.undefined;
    if (differs && settings.started)
      return refused("count-started", "Someone has started counting, so this stays as it is", 409);
    changeCountTask(task.id, { count: { ...wanted, started: false } });
  }
  changeCountTask(task.id, {
    ...(change.name == null ? {} : { name: change.name }),
    ...(change.description === undefined ? {} : { description: change.description }),
    ...(change.due_on === undefined ? {} : { due_on: change.due_on }),
    ...(change.only_inside === undefined ? {} : { only_inside: change.only_inside }),
    last_changed_at: now(),
  });
  return HttpResponse.json(countTaskOf(task.id));
};

const withdrawnAs =
  (withdrawn: boolean) =>
  ({ params }: { params: { taskId: string } }) => {
    if (countTaskOf(params.taskId) === undefined) return undefined;
    changeCountTask(params.taskId, {
      withdrawn_at: withdrawn ? now() : null,
      withdrawn_by_user_id: withdrawn ? me() : null,
    });
    return HttpResponse.json(countTaskOf(params.taskId));
  };

const deletionOf = ({ params }: { params: { taskId: string } }) => {
  const task = countTaskOf(params.taskId);
  if (task === undefined) return undefined;
  const body: TaskDeletion = {
    decisions: 0,
    reviewers: task.reviewer_count,
    slides: task.slides.length,
  };
  return HttpResponse.json(body);
};

const removeTask = ({ params }: { params: { taskId: string } }) => {
  if (countTaskOf(params.taskId) === undefined) return undefined;
  removeCountTask(params.taskId);
  return new HttpResponse(null, { status: 204 });
};

export const countTaskHandlers = (): RequestHandler[] => [
  http.get<{ taskId: string }>("*/api/review-tasks/:taskId", ({ params }) => {
    const task = countTaskOf(params.taskId);
    return task === undefined ? undefined : HttpResponse.json(task);
  }),
  http.patch<{ taskId: string }>("*/api/review-tasks/:taskId", changeTask),
  http.delete<{ taskId: string }>("*/api/review-tasks/:taskId", removeTask),
  http.get<{ taskId: string }>("*/api/review-tasks/:taskId/deletion", deletionOf),
  http.post<{ taskId: string }>("*/api/review-tasks/:taskId/withdraw", withdrawnAs(true)),
  http.post<{ taskId: string }>("*/api/review-tasks/:taskId/restore", withdrawnAs(false)),
  http.get<{ taskId: string }>("*/api/review-tasks/:taskId/states", ({ params }) => {
    const task = countTaskOf(params.taskId);
    return task === undefined ? undefined : HttpResponse.json(toCountStates(task));
  }),
  http.get<Named>(base, ({ params, request }) => {
    const seat = seatOf(params);
    if (seat === null) return gone();
    const wanted = wantedOf(request);
    if (seat.own && wanted !== null && wanted !== me() && seat.waiting.length > 0)
      return hiddenAnswer();
    const answer = HttpResponse.json(stateOf(seat, wanted));
    const setId = seat.slide.result_set_id ?? "";
    if (readCounts().status[setId] === "queued")
      writeCounts((store) => ({ ...store, status: { ...store.status, [setId]: "ready" } }));
    return answer;
  }),
  http.post<Named>(`${base}/measure`, ({ params }) => {
    const seat = seatOf(params);
    if (seat === null) return gone();
    const setId = seat.slide.result_set_id ?? "";
    writeCounts((store) => ({
      ...store,
      status: { ...store.status, [setId]: store.status[setId] ?? "queued" },
    }));
    return HttpResponse.json(stateOf(seat, null), { status: 202 });
  }),
  http.put<Named>(`${base}/rules`, changeRules),
  http.get<Named>(
    `${base}/marks`,
    reading((_, count) => HttpResponse.json(marksOf(count))),
  ),
  http.put<Named>(`${base}/marks`, changeMarks),
  http.get<Named & { cell: string }>(`${base}/cells/:cell`, ({ params, request }) =>
    reading((_, count) => {
      const cell = Number(params.cell);
      const found = count.marks.find((item) => item.cell === cell);
      return HttpResponse.json({
        cell,
        mark: found?.mark ?? null,
        marked_by: found?.by ?? null,
        marked_at: found?.at ?? null,
      });
    })({ params, request }),
  ),
  http.get<Named>(`${base}/inside`, ({ params }) => {
    const seat = seatOf(params);
    return seat === null ? gone() : HttpResponse.json({ cells: cellsInside(seat.task) });
  }),
  http.get<Named>(`${base}/edits`, listEdits),
  http.post<Named>(`${base}/edits`, addEdit),
  http.patch<Named & { editId: string }>(`${base}/edits/:editId`, ({ params, request }) =>
    writing<CountEditChange>((seat, owner, count, { state }) => {
      const found = count.edits.find((edit) => edit.id === params.editId);
      if (found === undefined) return gone();
      const next = { ...found, state, by: me(), at: now() };
      keep(seat, owner, {
        ...count,
        edits: count.edits.map((edit) => (edit.id === next.id ? next : edit)),
      });
      return HttpResponse.json(next);
    })({ params, request }),
  ),
  http.delete<Named & { editId: string }>(`${base}/edits/:editId`, ({ params, request }) =>
    writing<null>((seat, owner, count) => {
      const edits = count.edits.filter((edit) => edit.id !== params.editId);
      if (edits.length === count.edits.length) return gone();
      keep(seat, owner, { ...count, edits });
      return new HttpResponse(null, { status: 204 });
    })({ params, request }),
  ),
  http.post<Named>(`${base}/submit`, submit),
  http.post<Named>(`${base}/reopen`, reopen),
  http.get<Named>(
    `${base}/table`,
    reading(async (seat, count) => HttpResponse.json(await fakeCountTable(seat.task, count))),
  ),
  http.get<Named>(`${base}/table.csv`, downloadTable),
  http.get<Named>(`${base}/agreement`, async ({ params }) => {
    const seat = seatOf(params);
    if (seat === null) return gone();
    if (!seat.own)
      return refused("count-is-shared", "A shared count has nobody to compare with", 409);
    if (seat.waiting.length > 0) return stillOpen();
    const counts = seat.slide.reviewer_ids.map((userId) => {
      const count = storedCount(seat, userId);
      return { userId, count: count.first ?? count };
    });
    return HttpResponse.json(await fakeCountAgreement(seat.task, counts));
  }),
  http.get<{ resultSetId: string }>(
    "*/api/result-sets/:resultSetId/stain/finished-counts",
    async ({ params }) =>
      HttpResponse.json(
        holdsOwnOpen(params.resultSetId) ? [] : await finishedCounts(params.resultSetId),
      ),
  ),
];
