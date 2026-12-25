import { expect, type Page, test } from "./a11y.ts";
import { askBlind } from "./blind-task.ts";

test.describe.configure({ timeout: 90_000 });

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";
const slide = `/projects/${p07}/slides/${a1}?as=DH`;

const legend = (page: Page) => page.getByTestId("map-legend");
const view = (page: Page, name: string) =>
  page.getByRole("radiogroup", { name: "Ways to show results" }).getByRole("radio", { name });

async function openDisplay(page: Page, address: string) {
  await page.goto(address);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 45_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await expect(view(page, "Objects only")).toBeVisible();
}

async function colours(page: Page): Promise<number[]> {
  const stage = await page.getByTestId("slide-stage").boundingBox();
  if (stage === null) throw new Error("the stage has no box");
  const clip = {
    x: stage.x + stage.width * 0.2,
    y: stage.y + stage.height * 0.25,
    width: stage.width * 0.4,
    height: stage.height * 0.45,
  };
  const shot = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = new OffscreenCanvas(48, 48);
    const context = canvas.getContext("2d");
    context?.drawImage(image, 0, 0, 48, 48);
    return [...(context?.getImageData(0, 0, 48, 48).data ?? [])];
  }, shot);
}

async function agreeingPixels(page: Page): Promise<number> {
  const shot = (await page.getByTestId("slide-stage").screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context?.drawImage(image, 0, 0);
    const found = context?.getImageData(0, 0, image.width, image.height).data ?? [];
    let count = 0;
    for (let at = 0; at < found.length; at += 4) {
      const away =
        Math.abs((found[at] ?? 0) - 86) +
        Math.abs((found[at + 1] ?? 0) - 180) +
        Math.abs((found[at + 2] ?? 0) - 233);
      if (away < 12) count++;
    }
    return count;
  }, shot);
}

const differ = (a: readonly number[], b: readonly number[]) =>
  a.reduce((sum, value, at) => sum + Math.abs(value - (b[at] ?? 0)), 0) / Math.max(1, a.length);

for (const [name, kind] of [
  ["Confidence map", "confidence"],
  ["Cell density", "density"],
] as const) {
  test(`the ${kind} map colours the slide from the saved cells and goes away again`, async ({
    page,
  }) => {
    await openDisplay(page, slide);
    const before = await colours(page);
    await view(page, name).click();
    await expect(legend(page)).toHaveAttribute("data-map", kind);
    await expect(legend(page)).toHaveAttribute("data-state", "ready");
    await expect.poll(async () => differ(await colours(page), before)).toBeGreaterThan(4);
    await view(page, "Objects only").click();
    await expect(legend(page)).toHaveCount(0);
    await expect.poll(async () => differ(await colours(page), before)).toBeLessThan(1);
  });
}

test("a summary without its scores gives no confidence map", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/cell-summary")) return response;
      const bytes = new Uint8Array(await response.arrayBuffer());
      const text = new TextDecoder("latin1").decode(bytes);
      const length = new DataView(bytes.buffer).getUint32(4, true);
      const head = JSON.parse(text.slice(8, 8 + length)) as object;
      let next = JSON.stringify({ ...head, scores_hidden: true });
      while (next.length % 8 !== 0) next += " ";
      const start = new TextEncoder().encode(next);
      const out = new Uint8Array(8 + start.length + bytes.length - 8 - length);
      out.set(bytes.subarray(0, 4));
      new DataView(out.buffer).setUint32(4, start.length, true);
      out.set(start, 8);
      out.set(bytes.subarray(8 + length), 8 + start.length);
      return new Response(out, { headers: response.headers });
    };
  });
  await openDisplay(page, slide);
  await view(page, "Confidence map").click();
  await expect(legend(page)).toHaveAttribute("data-state", "scores-hidden");
  await expect(legend(page)).toContainText("Your task hides the confidence.");
});

test("a task that hides confidence locks the confidence map", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!response.ok || !/\/my-display$/.test(new URL(url, location.href).pathname)) {
        return response;
      }
      const body = (await response.clone().json()) as {
        task: { defaults?: object; locks?: object };
      };
      body.task.defaults = { ...body.task.defaults, confidence: "hidden" };
      body.task.locks = { ...body.task.locks, confidence: "Read the shapes first" };
      return new Response(JSON.stringify(body), { headers: response.headers });
    };
  });
  await openDisplay(page, `/projects/${p07}/slides/${a1}?task=${rt14}&as=LM`);
  await page.getByTestId("result-set-toggle").getByRole("switch").first().click();
  const locked = view(page, "Confidence map");
  await expect(locked).toHaveAttribute("aria-disabled", "true");
  await locked.click({ force: true });
  await expect(legend(page)).toHaveCount(0);
});

test("the agreement views draw every counted object with its own line", async ({ page }) => {
  await openDisplay(page, `/projects/${p07}/slides/${a1}?task=${rt14}&as=LM`);
  const before = await agreeingPixels(page);
  await view(page, "Agreement, AI and reviewed").click();
  await expect(legend(page)).toHaveAttribute("data-map", "ai-agreement");
  await expect(legend(page).locator('[data-cue="dashed"]')).toHaveCount(1);
  await expect(legend(page).locator('[data-cue="double"]')).toHaveCount(1);
  await expect.poll(async () => (await agreeingPixels(page)) - before).toBeGreaterThan(300);
});

test("the swipe line moves by mouse and by keys and keeps one camera", async ({ page }) => {
  await openDisplay(page, slide);
  const swipe = view(page, "Swipe between two sets");
  const toggles = page.getByTestId("result-set-toggle").getByRole("switch");
  for (const at of [0, 1]) {
    const toggle = toggles.nth(at);
    if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
  }
  await expect(swipe).not.toHaveAttribute("aria-disabled", "true");
  await swipe.click();
  const divider = page.getByTestId("swipe-divider");
  await expect(divider).toHaveAttribute("aria-valuenow", "52");
  const stage = (await page.getByTestId("slide-stage").boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  };
  const middle = stage.y + stage.height * 0.4;
  const grip = await divider.boundingBox();
  await page.mouse.move((grip?.x ?? 0) + 1, middle);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.25, middle, { steps: 8 });
  await page.mouse.up();
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await divider.focus();
  await page.keyboard.press("Home");
  await expect(divider).toHaveAttribute("aria-valuenow", "4");
  await page.waitForTimeout(500);
  const right = await colours(page);
  await page.keyboard.press("End");
  await expect(divider).toHaveAttribute("aria-valuenow", "96");
  await expect.poll(async () => differ(await colours(page), right)).toBeGreaterThan(1);
  await page.keyboard.press("Home");
  await expect.poll(async () => differ(await colours(page), right)).toBeLessThan(0.3);
  await page.keyboard.press("ArrowRight");
  await expect(divider).toHaveAttribute("aria-valuenow", "6");
});

test("a reviewer swipes between the set under review and another set", async ({ page }) => {
  await openDisplay(page, `/projects/${p07}/slides/${a1}?task=${rt14}&as=LM`);
  const swipe = view(page, "Swipe, set under review and others");
  await expect(swipe).toHaveAttribute("aria-disabled", "true");
  const toggle = page.getByTestId("result-set-toggle").getByRole("switch").first();
  if ((await toggle.getAttribute("aria-checked")) !== "true") await toggle.click();
  await expect(swipe).not.toHaveAttribute("aria-disabled", "true");
  await swipe.click();
  await expect(legend(page)).toHaveAttribute("data-map", "swipe-task");
  await expect(legend(page)).toContainText("Left: The set under review");
  await page.getByTestId("swipe-divider").focus();
  await page.keyboard.press("Home");
  await page.waitForTimeout(500);
  const others = await colours(page);
  await view(page, "Objects only").click();
  await expect(legend(page)).toHaveCount(0);
  await expect.poll(async () => differ(await colours(page), others)).toBeGreaterThan(0.5);
});

async function keepReviewersApart(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!response.ok || !/\/result-stats$/.test(new URL(url, location.href).pathname)) {
        return response;
      }
      const stats = (await response.clone().json()) as object;
      const reviewers = { user_ids: [], kappa: null, objects: [] };
      return new Response(JSON.stringify({ ...stats, reviewers }), { headers: response.headers });
    };
  });
}

test("a blinded review swipes without naming or drawing what the task hides", async ({ page }) => {
  await askBlind(page);
  await keepReviewersApart(page);
  await openDisplay(page, `/projects/${p07}/slides/${a1}?task=${rt14}&as=LM`);
  const hiddenName = await page.evaluate(
    async ([task, slideId]) => {
      const read = async (path: string): Promise<unknown> => (await fetch(path)).json();
      const { slides } = (await read(`/api/review-tasks/${task}`)) as {
        slides: { slide_id: string; result_set_id: string }[];
      };
      const own = slides.find((item) => item.slide_id === slideId)?.result_set_id;
      const sets = (await read(`/api/slides/${slideId}/result-sets`)) as {
        id: string;
        name: string;
      }[];
      return sets.find((set) => set.id === own)?.name ?? "";
    },
    [rt14, a1],
  );
  expect(hiddenName).not.toBe("");
  const outlines = page.getByTestId("review-object-outlines");
  await expect(outlines).toHaveAttribute("data-objects", /^[1-9]/);
  const drawn = await outlines.getAttribute("data-objects");
  const taskOnly = await colours(page);
  const toggle = page.getByTestId("result-set-toggle").getByRole("switch").first();
  await toggle.click();
  await expect.poll(async () => differ(await colours(page), taskOnly)).toBeGreaterThan(0.5);

  const asked: string[] = [];
  page.on("request", (request) => {
    if (/\/(review-tasks|result-sets|users)\//.test(request.url())) asked.push(request.url());
  });
  await view(page, "Swipe, set under review and others").click();
  await expect(legend(page)).toContainText("Left: The set under review");
  const views = page.getByTestId("map-views");
  await expect(views).not.toContainText(hiddenName);
  await expect(views).not.toContainText("Simona");
  await expect(view(page, "Agreement between reviewers")).toHaveAttribute("aria-disabled", "true");
  await page.getByTestId("swipe-divider").focus();
  await page.keyboard.press("End");
  await expect.poll(async () => differ(await colours(page), taskOnly)).toBeLessThan(0.3);
  await expect(outlines).toHaveAttribute("data-objects", drawn ?? "");
  expect(asked).toEqual([]);
});
