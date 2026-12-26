import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { joined, newReviewer, projectWithSlide, uploadStatus } from "./path-steps.ts";
import { call, deleteZitadelUser, field, idOf } from "./support.ts";

interface Question {
  key: string;
  kind: string;
  max?: number;
  options?: string[];
}

function square(x: number, y: number, side: number, objectType: string, score: number) {
  const ring = [
    [x, y],
    [x + side, y],
    [x + side, y + side],
    [x, y + side],
    [x, y],
  ];
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [ring] },
    properties: { objectType, classification: { name: "Tumor" }, score },
  };
}

const cellsFrom = (left: number) =>
  Array.from({ length: 600 }, (_, index) => {
    const column = index % 30;
    const row = Math.floor(index / 30);
    return square(left + column * (12 + row), 80 + row * 30, 8, "cell", (index % 30) / 40 + 0.2);
  });

const regions = [
  [180, 200],
  [450, 200],
  [180, 450],
  [450, 450],
].map(([x = 0, y = 0]) => square(x, y, 180, "annotation", 0.8));

async function uploadResult(
  page: Page,
  projectId: string,
  slideId: string,
  features: object[],
): Promise<string> {
  const result = Buffer.from(JSON.stringify({ type: "FeatureCollection", features }));
  const created = await call(page, "POST", "/api/uploads/s3/multipart", {
    filename: "cells-and-regions.geojson",
    type: "application/geo+json",
    metadata: { project_id: projectId, size: result.length, kind: "result", slide_id: slideId },
  });
  expect(created.status, JSON.stringify(created.json)).toBe(201);
  const uploadId = field(created, "uploadId");
  const key = encodeURIComponent(field(created, "key"));
  const base = `/api/uploads/s3/multipart/${uploadId}`;
  const signed = await call(page, "GET", `${base}/1?key=${key}`);
  expect(signed.status, JSON.stringify(signed.json)).toBe(200);
  const stored = await page.request.put(field(signed, "url"), { data: result });
  expect(stored.status()).toBe(200);
  const etag = (stored.headers().etag ?? "").replaceAll('"', "");
  const done = await call(page, "POST", `${base}/complete?key=${key}`, {
    parts: [{ PartNumber: 1, ETag: etag }],
  });
  expect(done.status, JSON.stringify(done.json)).toBe(200);
  return field(await uploadStatus(page, uploadId), "result_set_id");
}

type Picture = { width: number; height: number };
type Drawing = {
  drawImage(image: Picture, x: number, y: number): void;
  getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray };
};

declare function createImageBitmap(file: Blob): Promise<Picture>;
declare class OffscreenCanvas {
  constructor(width: number, height: number);
  getContext(kind: "2d"): Drawing;
}

const agreeColour = [86, 180, 233];
const splitColour = [230, 159, 0];

const legend = (page: Page) => page.getByTestId("map-legend");
const view = (page: Page, name: string) =>
  page.getByRole("radiogroup", { name: "Ways to show results" }).getByRole("radio", { name });
const divider = (page: Page) => page.getByTestId("swipe-divider");

async function openDisplay(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 45_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await expect(view(page, "Objects only")).toBeVisible();
}

async function switchSetsOn(page: Page, count: number): Promise<void> {
  const toggles = page.getByTestId("result-set-toggle").getByRole("switch");
  await expect(toggles).toHaveCount(count);
  for (const toggle of await toggles.all()) {
    if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
    await expect(toggle).toBeChecked();
  }
}

async function stageShot(page: Page): Promise<Buffer> {
  const box = await page.getByTestId("slide-stage").boundingBox();
  if (box === null) throw new Error("The stage has no box");
  const clip = {
    x: box.x + box.width * 0.2,
    y: box.y + box.height * 0.25,
    width: box.width * 0.4,
    height: box.height * 0.45,
  };
  return page.screenshot({ clip });
}

const stagePicture = async (page: Page): Promise<string> =>
  createHash("sha256")
    .update(await stageShot(page))
    .digest("hex");

async function settledPicture(page: Page): Promise<string> {
  let last = "";
  await expect
    .poll(
      async () => {
        const before = last;
        last = await stagePicture(page);
        return last === before;
      },
      { intervals: [700] },
    )
    .toBe(true);
  return last;
}

async function pixelsOf(page: Page, colour: readonly number[]): Promise<number> {
  const png = (await stageShot(page)).toString("base64");
  return page.evaluate(
    async ([data, wanted]) => {
      const file = await fetch(`data:image/png;base64,${data}`);
      const image = await createImageBitmap(await file.blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
      context.drawImage(image, 0, 0);
      const found = context.getImageData(0, 0, image.width, image.height).data;
      let count = 0;
      for (let at = 0; at < found.length; at += 4) {
        const away = wanted.reduce(
          (sum, part, n) => sum + Math.abs((found[at + n] ?? 0) - part),
          0,
        );
        if (away < 12) count++;
      }
      return count;
    },
    [png, colour] as const,
  );
}

async function visiblyChanged(page: Page, before: Buffer, after: Buffer): Promise<number> {
  return page.evaluate(
    async (pictures) => {
      const [first = [], second = []] = await Promise.all(
        pictures.map(async (data) => {
          const file = await fetch(`data:image/png;base64,${data}`);
          const image = await createImageBitmap(await file.blob());
          const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
          context.drawImage(image, 0, 0);
          return context.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      let count = 0;
      for (let at = 0; at < first.length; at += 4) {
        const away = [0, 1, 2].map((n) => Math.abs((first[at + n] ?? 0) - (second[at + n] ?? 0)));
        if (Math.max(...away) > 32) count++;
      }
      return count;
    },
    [before.toString("base64"), after.toString("base64")],
  );
}

async function mapRedraws(page: Page, name: string, map: string): Promise<void> {
  await view(page, "Objects only").click();
  await expect(legend(page)).toHaveCount(0);
  const before = await settledPicture(page);
  await view(page, name).click();
  await expect(legend(page)).toHaveAttribute("data-map", map);
  await expect(legend(page)).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect.poll(() => stagePicture(page)).not.toBe(before);
}

async function swipeMoves(page: Page, name: string, map: string): Promise<void> {
  await mapRedraws(page, name, map);
  await divider(page).focus();
  await page.keyboard.press("Home");
  await expect(divider(page)).toHaveAttribute("aria-valuenow", "4");
  await settledPicture(page);
  const right = await stageShot(page);
  await page.keyboard.press("End");
  await expect(divider(page)).toHaveAttribute("aria-valuenow", "96");
  await settledPicture(page);
  expect(await visiblyChanged(page, right, await stageShot(page))).toBeGreaterThan(200);
  await page.keyboard.press("Home");
  await settledPicture(page);
  expect(await visiblyChanged(page, right, await stageShot(page))).toBeLessThan(20);
}

async function agreementDraws(page: Page, name: string, map: string): Promise<void> {
  await mapRedraws(page, name, map);
  await expect.poll(() => pixelsOf(page, agreeColour)).toBeGreaterThan(200);
  await expect.poll(() => pixelsOf(page, splitColour)).toBeGreaterThan(100);
}

function fitting(question: Question): unknown {
  if (question.kind === "scale") return question.max;
  if (question.kind === "choice") return question.options?.[0];
  if (question.kind === "yesno") return true;
  return "Fine";
}

async function submitSlide(page: Page, slide: string): Promise<void> {
  const opinion = await call(page, "GET", `${slide}/opinion`);
  const questions = Reflect.get(opinion.json ?? {}, "questions") as Question[];
  const answers = Object.fromEntries(
    questions.map((question) => [question.key, fitting(question)]),
  );
  const answered = await call(page, "PUT", `${slide}/opinion`, { answers });
  expect(answered.status, JSON.stringify(answered.json)).toBe(200);
  const submitted = await call(page, "POST", `${slide}/submit`);
  expect(submitted.status, JSON.stringify(submitted.json)).toBe(200);
}

async function decide(page: Page, slide: string, object: string, agrees: boolean): Promise<void> {
  const decided = await call(page, "PUT", `${slide}/decisions/${object}`, {
    answer: agrees ? "5" : "1",
    note: agrees ? null : "This is no nucleus",
  });
  expect(decided.status, JSON.stringify(decided.json)).toBe(200);
}

test("every map and both swipes draw from uploaded cells and saved decisions", async ({
  page,
  browser,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, slideId } = await projectWithSlide(page, "Maps of uploaded cells");
  const reviewed = await uploadResult(page, projectId, slideId, [...regions, ...cellsFrom(60)]);
  await uploadResult(page, projectId, slideId, cellsFrom(300));
  const address = `/projects/${projectId}/slides/${slideId}`;

  await openDisplay(page, address);
  await switchSetsOn(page, 2);
  await mapRedraws(page, "Cell density", "density");
  await expect(legend(page)).toContainText("Cells per mm²");
  await expect(legend(page)).toContainText(/[1-9][\d,]*\+/);
  await mapRedraws(page, "Confidence map", "confidence");
  await swipeMoves(page, "Swipe between two sets", "swipe");

  const second = await newReviewer("maps");
  const other = await joined(browser, researcher, projectId, second.email, second.secret);
  try {
    const made = await call(page, "POST", `/api/projects/${projectId}/review-tasks`, {
      name: "Maps of a blinded review",
      kind: "review",
      slide_ids: [slideId],
      result_sets: [{ slide_id: slideId, result_set_id: reviewed }],
      reviewer_ids: [researcher.me, other.me],
      split: "everyone",
      scope: { kind: "all-regions" },
      blinded: true,
    });
    expect(made.status, JSON.stringify(made.json)).toBe(201);
    const slide = `/api/review-tasks/${idOf(made)}/slides/${slideId}`;
    const listed = await call(page, "GET", `${slide}/objects`);
    expect(listed.status, JSON.stringify(listed.json)).toBe(200);
    const objects = (Reflect.get(listed.json ?? {}, "objects") as { object: string }[]).map(
      (item) => item.object,
    );
    expect(objects).toHaveLength(4);
    const [first = "", ...rest] = objects;

    const reviewer = other.page;
    const task = `${address}?task=${idOf(made)}&mode=review`;
    await openDisplay(reviewer, task);
    await expect(view(reviewer, "Agreement, AI and reviewed")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await switchSetsOn(reviewer, 1);
    await swipeMoves(reviewer, "Swipe, set under review and others", "swipe-task");
    await expect(legend(reviewer)).toContainText("Left: The set under review");

    await decide(reviewer, slide, first, false);
    for (const object of rest) await decide(reviewer, slide, object, true);
    for (const object of objects) await decide(page, slide, object, true);
    await submitSlide(page, slide);

    await openDisplay(reviewer, task);
    await agreementDraws(reviewer, "Agreement, AI and reviewed", "ai-agreement");
    await expect(legend(reviewer)).toContainText(/AI and reviewer agree\s*3/);
    await expect(legend(reviewer)).toContainText(/AI only, reviewer disagreed\s*1/);
    const between = view(reviewer, "Agreement between reviewers");
    await expect(between).toHaveAttribute("aria-disabled", "true");
    const hidden = await call(reviewer, "GET", `${slide}/result-stats`);
    expect(Reflect.get(hidden.json ?? {}, "reviewers")).toMatchObject({
      user_ids: [],
      objects: [],
    });

    await submitSlide(reviewer, slide);
    await openDisplay(reviewer, task);
    await agreementDraws(reviewer, "Agreement between reviewers", "reviewer-agreement");
    await expect(legend(reviewer)).toContainText(/Same decision\s*3/);
    await expect(legend(reviewer)).toContainText(/Different decisions\s*1/);
  } finally {
    await other.context.close();
    await deleteZitadelUser(second.userId);
  }
});
