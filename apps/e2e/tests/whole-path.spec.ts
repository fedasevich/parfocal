import type { BrowserContext, Page } from "@playwright/test";
import { expect, slowed, test } from "./harness.ts";
import { bounds, joined, newReviewer, projectWithSlide, unzip, uploadCells } from "./path-steps.ts";
import {
  adjudicatorUsername,
  call,
  deleteZitadelUser,
  idOf,
  type Reply,
  signIn,
} from "./support.ts";

test.skip(adjudicatorUsername === "", "The local stack has no adjudicator test user");

type Ring = number[][];

function square(x: number, y: number, side: number): Ring {
  return [
    [x, y],
    [x + side, y],
    [x + side, y + side],
    [x, y + side],
    [x, y],
  ];
}

const selection = { type: "Polygon", coordinates: [square(300, 300, 600)] };

function redrawOf(outline: number[]): { type: "Polygon"; coordinates: Ring[] } {
  const xs = outline.filter((_, index) => index % 2 === 0);
  const ys = outline.filter((_, index) => index % 2 === 1);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const x = Math.round(left + width * 0.6);
  const y = Math.round(top + height * 0.6);
  return { type: "Polygon", coordinates: [square(x, y, Math.ceil(width + height) + 4)] };
}

interface Question {
  key: string;
  kind: string;
  max?: number;
  options?: string[];
}

interface Outline {
  reviewer: string;
  outline: number[];
}

interface Feature {
  geometry: { coordinates: Ring[] };
  properties: {
    parfocal: {
      id: string;
      origin: string;
      author: string | null;
      changed_by: string | null;
      source: string | null;
    };
  };
}

function fitting(question: Question): unknown {
  if (question.kind === "scale") return question.max;
  if (question.kind === "choice") return question.options?.[0];
  if (question.kind === "yesno") return true;
  return "Fine";
}

async function decideAll(page: Page, slide: string, objects: string[]): Promise<void> {
  for (const object of objects) {
    const decided = await call(page, "PUT", `${slide}/decisions/${object}`, { answer: "5" });
    expect(decided.status, JSON.stringify(decided.json)).toBe(200);
  }
}

async function submit(page: Page, slide: string): Promise<void> {
  const first = await call(page, "POST", `${slide}/submit`);
  if (first.status === 200) return;
  expect(first.status, JSON.stringify(first.json)).toBe(409);
  const left = Reflect.get(first.json ?? {}, "current") as { unanswered_questions: string[] };
  const opinion = await call(page, "GET", `${slide}/opinion`);
  const questions = Reflect.get(opinion.json ?? {}, "questions") as Question[];
  const answers = Object.fromEntries(
    questions
      .filter((question) => left.unanswered_questions.includes(question.key))
      .map((question) => [question.key, fitting(question)]),
  );
  const answered = await call(page, "PUT", `${slide}/opinion`, { answers });
  expect(answered.status, JSON.stringify(answered.json)).toBe(200);
  const submitted = await call(page, "POST", `${slide}/submit`);
  expect(submitted.status, JSON.stringify(submitted.json)).toBe(200);
}

test("a slide goes from upload through detection, review, adjudication and sign-off into a frozen dataset", async ({
  page,
  browser,
  researcher,
}) => {
  test.setTimeout(600_000);
  const contexts: BrowserContext[] = [];
  let zitadelUser = "";
  try {
    const { projectId, slideId } = await projectWithSlide(page, "Whole path");

    const detection = await call(page, "POST", `/api/projects/${projectId}/model-runs`, {
      slide_ids: [slideId],
      scope: { kind: "selection", geometry: selection },
      parameters: { tier: { task: "outline", tier: "good" } },
    });
    expect(detection.status, JSON.stringify(detection.json)).toBe(201);
    expect(detection.json).toMatchObject([{ slide_id: slideId, scope: { kind: "selection" } }]);
    const setId = await uploadCells(page, projectId, slideId);

    const second = await newReviewer("path");
    zitadelUser = second.userId;
    const reviewer = await joined(browser, researcher, projectId, second.email, second.secret);
    contexts.push(reviewer.context);
    const adjudicator = await joined(browser, researcher, projectId, adjudicatorUsername);
    contexts.push(adjudicator.context);

    const task = await call(page, "POST", `/api/projects/${projectId}/review-tasks`, {
      name: "Whole path review",
      kind: "review",
      slide_ids: [slideId],
      result_sets: [{ slide_id: slideId, result_set_id: setId }],
      reviewer_ids: [researcher.me, reviewer.me],
      split: "everyone",
      scope: { kind: "random-cells", count: 3 },
      blinded: false,
    });
    expect(task.status, JSON.stringify(task.json)).toBe(201);
    const taskId = idOf(task);
    const taskPath = `/api/review-tasks/${taskId}`;
    const slide = `${taskPath}/slides/${slideId}`;

    let listed: Reply = { status: 0, json: null };
    await expect
      .poll(
        async () => {
          listed = await call(page, "GET", `${slide}/objects`);
          const preparing = Reflect.get(listed.json ?? {}, "order") === "preparing";
          return listed.status === 409 || preparing ? "preparing" : "answered";
        },
        { timeout: 60_000, intervals: [500, 1_000] },
      )
      .toBe("answered");
    expect(listed.status, JSON.stringify(listed.json)).toBe(200);
    const listedObjects = Reflect.get(listed.json ?? {}, "objects") as {
      object: string;
      outline: number[] | null;
    }[];
    const objects = listedObjects.map((item) => item.object);
    expect(objects).toHaveLength(3);
    const target = objects[0] ?? "";
    const redraw = redrawOf(listedObjects[0]?.outline ?? []);
    const start = redraw.coordinates[0]?.[0]?.[0];

    await decideAll(page, slide, objects);
    await decideAll(reviewer.page, slide, objects);
    const redrawn = await call(reviewer.page, "PUT", `${slide}/edits/${target}`, {
      geometry: redraw,
    });
    expect(redrawn.status, JSON.stringify(redrawn.json)).toBe(200);
    await submit(page, slide);
    await submit(reviewer.page, slide);

    const queue = await call(page, "GET", `${taskPath}/disagreement-queue`);
    expect(queue.status, JSON.stringify(queue.json)).toBe(200);
    expect(JSON.stringify(queue.json)).toContain(`"${target}"`);

    const sent = await call(page, "POST", `${taskPath}/disagreements/adjudications`, {
      adjudicator_user_id: adjudicator.me,
      objects: [{ slide_id: slideId, object: target }],
      note: "The outlines differ",
    });
    expect(sent.status, JSON.stringify(sent.json)).toBe(201);

    const mine = await call(adjudicator.page, "GET", `${taskPath}/adjudication`);
    expect(mine.status, JSON.stringify(mine.json)).toBe(200);
    const asked = (
      Reflect.get(mine.json ?? {}, "objects") as { object: string; outlines: Outline[] }[]
    ).find((item) => item.object === target);
    const picked = asked?.outlines.find((item) => Math.round(item.outline[0] ?? 0) === start);
    expect(picked, JSON.stringify(asked)).toBeDefined();
    const settled = await call(
      adjudicator.page,
      "PUT",
      `${taskPath}/adjudication/${slideId}/${target}/outline`,
      { reviewer: picked?.reviewer },
    );
    expect(settled.status, JSON.stringify(settled.json)).toBe(200);
    const decided = await call(
      adjudicator.page,
      "POST",
      `${taskPath}/adjudication/${slideId}/${target}`,
      { raw: "5", note: "The redrawn outline fits" },
    );
    expect(decided.status, JSON.stringify(decided.json)).toBe(200);

    const signer = slowed(await browser.newContext());
    contexts.push(signer);
    const owner = await signer.newPage();
    await signIn(owner, "/");
    const back = await call(owner, "PUT", "/api/me/workspace", { tenant_id: researcher.tenantId });
    expect(back.status, JSON.stringify(back.json)).toBe(200);
    const signed = await call(owner, "POST", `${taskPath}/sign-off`, {});
    expect(signed.status, JSON.stringify(signed.json)).toBe(200);
    expect(Reflect.get(signed.json ?? {}, "signed_off_at")).not.toBeNull();

    await owner.goto(`/tasks/${taskId}/dataset`);
    await expect(owner.getByTestId("dataset-no-versions")).toBeVisible({ timeout: 30_000 });
    await owner.getByTestId("dataset-note").fill("Whole path check");
    await owner.getByTestId("dataset-freeze").click();
    await expect(owner.getByTestId("dataset-version-1")).toBeVisible({ timeout: 30_000 });
    const download = owner.waitForEvent("download");
    await owner.getByTestId("dataset-version-1-download").click();
    const zip = await (await download).path();

    const names = unzip(zip, "-Z1").split("\n").filter(Boolean);
    const layers = names.filter((name) => name.endsWith(".geojson"));
    expect(layers, names.join(", ")).toHaveLength(1);
    const layer = JSON.parse(unzip(zip, "-p", layers[0] ?? "")) as { features: Feature[] };
    const { features } = layer;
    const edited = features.find((item) => item.properties.parfocal.source === target);
    const letters = [researcher.me, reviewer.me].sort();
    const letter = "AB"[letters.indexOf(reviewer.me)];
    expect(edited?.properties.parfocal, JSON.stringify(features)).toMatchObject({
      origin: "ai-edited",
      author: letter,
      changed_by: "C",
      source: target,
    });
    expect(bounds(edited?.geometry.coordinates[0] ?? [])).toEqual(
      bounds(redraw.coordinates[0] ?? []),
    );
    const confirmed = features.filter((item) => item.properties.parfocal.origin === "ai-confirmed");
    expect(confirmed).toHaveLength(2);
  } finally {
    for (const context of contexts) await context.close();
    if (zitadelUser !== "") await deleteZitadelUser(zitadelUser);
  }
});
