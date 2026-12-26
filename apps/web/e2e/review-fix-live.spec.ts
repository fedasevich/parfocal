import { expect, type Page, test } from "./a11y.ts";
import { area, ok, realTags, signIn, viewableTask } from "./real.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const rt16 = "00000000-0000-4000-8043-000000000016";
const a1 = "00000000-0000-4000-8005-000000000001";
const disagreeing = /Disagree|Probably not/;

test.use({ viewport: { width: 1440, height: 900 } });

async function openGuided(page: Page, extra = "", task = rt14) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${task}&mode=guided${extra}`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  return panel;
}

async function disagreeOnCurrent(page: Page, panel: ReturnType<Page["getByTestId"]>) {
  const object = (await panel.getAttribute("data-current")) ?? "";
  await page
    .getByRole("group", { name: `Your answer on ${object}` })
    .getByRole("button", { name: disagreeing })
    .first()
    .click();
  await expect(panel.getByText(`You disagree with the AI on ${object}`)).toBeVisible();
  return object;
}

const editRequest = (page: Page, method: string, object: string) =>
  page.waitForRequest(
    (request) =>
      request.method() === method &&
      decodeURIComponent(new URL(request.url()).pathname).endsWith(`/edits/${object}`),
  );

async function zoomOntoCells(page: Page) {
  const box = await page.getByTestId("slide-host").boundingBox();
  if (box === null) throw new Error("the slide host has no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let step = 0; step < 5; step += 1) {
    await page.mouse.wheel(0, -600);
    await page.waitForTimeout(60);
  }
}

async function drawSquare(page: Page) {
  const box = (await page.getByTestId("slide-host").boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  for (const [x, y] of [
    [0.4, 0.4],
    [0.6, 0.4],
    [0.6, 0.6],
    [0.4, 0.6],
  ] as const) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
}

test("a reviewer redraws a region from the live card, sees it over the AI one and undoes it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  const object = await disagreeOnCurrent(page, panel);
  const reason = panel.getByRole("button", { name: "Boundary is off" });
  await reason.click();
  await expect(reason).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-editing", object);
  await panel.getByRole("button", { name: "Draw from scratch" }).click();
  const redraw = panel.getByTestId("shape-edit-bar");
  await expect(redraw).toContainText(`Click around ${object}`);
  await expect(redraw.getByRole("button", { name: "Finish outline" })).toBeDisabled();
  const saved = editRequest(page, "PUT", object);
  await drawSquare(page);
  await expect(page.getByTestId("redraw-vertex")).toHaveCount(4);
  await redraw.getByRole("button", { name: "Finish outline" }).click();
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-points", "4");
  await redraw.getByRole("button", { name: "Done" }).click();
  const body = (await saved).postDataJSON() as {
    class_id: string | null;
    geometry: { type: string; coordinates: number[][][] };
  };
  expect(body.class_id).toBeNull();
  expect(body.geometry.type).toBe("Polygon");
  expect(body.geometry.coordinates[0]).toHaveLength(5);
  const outlines = page.getByTestId("review-object-outlines");
  await expect(outlines).toHaveAttribute("data-reviewed", object);
  await expect(outlines).toHaveAttribute("data-dimmed", object);
  await expect(panel.getByTestId("shape-edit-bar")).toHaveCount(0);
  await panel
    .getByTestId("decision-row")
    .getByRole("button", { name: "Change", exact: true })
    .click();
  await expect(panel.getByTestId("object-edit-history").getByRole("listitem")).toHaveCount(2);

  const cleared = editRequest(page, "DELETE", object);
  await page.getByRole("button", { name: "Undo" }).click();
  await cleared;
  await expect(outlines).toHaveAttribute("data-reviewed", "");
  await expect(outlines).toHaveAttribute("data-dimmed", "");
});

test("a reviewer changes the type of a cell from the live card and keeps its outline", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  await panel.getByRole("button", { name: /cells/i }).first().click();
  await expect(panel).toHaveAttribute("data-current", /C\d+$/);
  const object = await disagreeOnCurrent(page, panel);
  await panel.getByRole("button", { name: "Change the type" }).click();
  const picker = panel.getByTestId("review-type-picker");
  await expect(picker).toContainText(`Pick the right type of ${object}`);
  const saved = editRequest(page, "PUT", object);
  const choice = picker.getByRole("button", { pressed: false }).first();
  await choice.click();
  const body = (await saved).postDataJSON() as { class_id: string | null; geometry: unknown };
  expect(body.class_id).not.toBeNull();
  expect(body.geometry).toBeNull();
  await expect(panel.getByTestId("review-type-picker")).toHaveCount(0);
  await zoomOntoCells(page);
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", object);

  const cells = page.getByTestId("stage-cells-grid");
  await expect(cells).toBeVisible();
  await panel.getByRole("button", { name: "Edit shape" }).click();
  await expect(cells).toHaveCount(0);
  await panel.getByRole("button", { name: "Draw from scratch" }).click();
  await expect(panel.getByTestId("shape-edit-bar")).toContainText(`Click around ${object}`);
  const again = editRequest(page, "PUT", object);
  await drawSquare(page);
  await expect(page.getByTestId("redraw-vertex")).toHaveCount(4);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-points", "4");
  await page.keyboard.press("Enter");
  const merged = await (await again).response();
  const kept = (await merged?.json()) as { class_id: string | null; geometry: unknown };
  expect(kept.class_id).toBe(body.class_id);
  expect(kept.geometry).not.toBeNull();
  await expect(cells).toBeVisible();

  const restored = editRequest(page, "DELETE", object);
  await page.getByRole("button", { name: "Undo" }).last().click();
  await (await restored).response();
  const layer = `/api/review-tasks/${rt14}/slides/${a1}/layer`;
  const edits = await page.evaluate(async (url) => {
    const read = (await (await fetch(url)).json()) as {
      edits: { object: string; class_id: string | null; geometry: unknown }[];
    };
    return read.edits;
  }, layer);
  expect(edits.find((edit) => edit.object === object)).toMatchObject({
    class_id: body.class_id,
    geometry: null,
  });

  await page.reload();
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 25_000,
  });
  await zoomOntoCells(page);
  await expect(page.getByTestId("review-object-outlines")).toHaveAttribute("data-reviewed", object);
});

test("clicks that come faster than the screen draws all become points, and undo takes them back one by one", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const panel = await openGuided(page);
  await disagreeOnCurrent(page, panel);
  await panel.getByRole("button", { name: "Edit shape" }).click();
  await panel.getByRole("button", { name: "Draw from scratch" }).click();
  await expect(page.getByTestId("redraw-layer")).toHaveAttribute("data-points", "0");
  await page.getByTestId("slide-host").evaluate((host) => {
    const box = host.getBoundingClientRect();
    for (const [x, y] of [
      [0.4, 0.4],
      [0.6, 0.4],
      [0.6, 0.6],
      [0.4, 0.6],
    ] as const) {
      const at = {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: box.x + box.width * x,
        clientY: box.y + box.height * y,
      };
      host.dispatchEvent(new PointerEvent("pointerdown", { ...at, buttons: 1 }));
      host.dispatchEvent(new PointerEvent("pointerup", at));
    }
  });
  await expect(page.getByTestId("redraw-vertex")).toHaveCount(4);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("redraw-vertex")).toHaveCount(3);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByTestId("redraw-vertex")).toHaveCount(2);
});

test("a task at the default certainty style opens the reasons and the fix buttons", async ({
  page,
}) => {
  const panel = await openGuided(page, "", rt16);
  await disagreeOnCurrent(page, panel);
  await expect(panel.getByRole("button", { name: "Boundary is off" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Edit shape" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Change the type" })).toBeVisible();
});

test("a read only reviewer sees no fix buttons on the live card", async ({ page }) => {
  const panel = await openGuided(page, "&as=DH");
  await expect(panel.getByRole("button", { name: /Disagree/ })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Edit shape" })).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Change the type" })).toHaveCount(0);
});

test(
  "a redrawn outline from the live card is stored in the reviewed layer",
  realTags(area.review),
  async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page, "/my-work");
    const { project, task, slide } = await viewableTask(page, "review", true);
    await page.goto(`/projects/${project}/slides/${slide}?task=${task}&mode=guided`);
    const panel = page.getByTestId("stage-review-objects");
    await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
    const start = page.getByRole("button", { name: "Got it, start" });
    if (await start.isVisible()) await start.click();
    const object = (await panel.getAttribute("data-current")) ?? "";
    await disagreeOnCurrent(page, panel);
    await panel.getByRole("button", { name: "Edit shape" }).click();
    await panel.getByRole("button", { name: "Draw from scratch" }).click();
    await drawSquare(page);
    await panel.getByRole("button", { name: "Finish outline" }).click();
    await panel.getByTestId("shape-edit-bar").getByRole("button", { name: "Done" }).click();
    const layer = `/api/review-tasks/${task}/slides/${slide}/layer`;
    const reshaped = async () =>
      (await ok<{ edits: { object: string; geometry: unknown }[] }>(page, "GET", layer)).edits.some(
        (edit) => edit.object === object && edit.geometry !== null,
      );
    await expect.poll(reshaped).toBe(true);
  },
);
