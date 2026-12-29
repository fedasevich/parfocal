import type { Page } from "@playwright/test";
import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 90_000 });

const addNecrosis = async (page: Page) => {
  await page.goto(`/projects/${p07}?tab=settings&modal=addcls&as=DH`);
  const dialog = page.getByRole("dialog", { name: "Add a class" });
  await dialog.getByLabel("Name").fill("Necrosis", { timeout: 20_000 });
  await dialog.getByLabel("Key").fill("5");
  await dialog.getByRole("button", { name: "Add class" }).click();
  return dialog;
};

test("an added class is saved, survives a reload and can be picked on a slide", async ({
  page,
}) => {
  const saved = page.waitForRequest(
    (request) => request.method() === "PUT" && request.url().endsWith(`/projects/${p07}/classes`),
  );
  const dialog = await addNecrosis(page);
  const sent = (await saved).postDataJSON() as { classes: { name: string }[] };
  expect(sent.classes.map((item) => item.name)).toEqual([
    "Tumor",
    "Stroma",
    "Immune",
    "Other",
    "Necrosis",
  ]);
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Necrosis is a class in P07, on key 5")).toBeVisible();

  await page.goto(`/projects/${p07}?tab=settings&as=DH`);
  await expect(page.getByTestId("project-classes")).toContainText("Necrosis");

  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=annotate&as=DH`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  await page.keyboard.press("p");
  for (const [x, y] of [
    [200, 150],
    [420, 170],
    [380, 360],
    [220, 330],
    [202, 151],
  ])
    await page.mouse.click(box.x + (x ?? 0), box.y + (y ?? 0));
  await page.keyboard.press("v");
  await page.mouse.click(box.x + 300, box.y + 250);
  const strip = page.getByTestId("class-strip");
  await expect(strip.getByTestId("class-swatch")).toHaveCount(5);
  const wanted = (await strip.getByTestId("class-swatch").nth(4).getAttribute("data-class")) ?? "";
  await page.keyboard.press("5");
  await expect(page.getByTestId("polygon-shape")).toHaveAttribute("data-class", wanted);
});

test("a failed save says so, adds nothing and shows no success", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const request = new Request(input, init);
      if (request.method === "PUT" && request.url.endsWith("/classes"))
        return Promise.resolve(new Response(null, { status: 500 }));
      return real(request);
    };
  });
  const dialog = await addNecrosis(page);
  await expect(dialog.getByRole("alert")).toContainText("The class was not saved");
  await expect(dialog.getByLabel("Name")).toHaveValue("Necrosis");
  await expect(page.getByText("Necrosis is a class in")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("project-classes")).not.toContainText("Necrosis");
});

test("a class someone else added meanwhile is kept, and the second save adds mine", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}?tab=settings&modal=addcls&as=DH`);
  const dialog = page.getByRole("dialog", { name: "Add a class" });
  await dialog.getByLabel("Name").fill("Necrosis", { timeout: 20_000 });
  await dialog.getByLabel("Key").fill("5");
  const theirs = await page.evaluate(async (path) => {
    const classes = (await (await fetch(path)).json()) as unknown[];
    const answer = await fetch(path, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        classes: [...classes, { key: 6, name: "Vessel", colour: "#111827" }],
      }),
    });
    return answer.status;
  }, `/api/projects/${p07}/classes`);
  expect(theirs).toBe(200);
  await dialog.getByRole("button", { name: "Add class" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Someone else changed the classes");
  await expect(dialog.getByLabel("Name")).toHaveValue("Necrosis");
  await dialog.getByRole("button", { name: "Add class" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("project-classes")).toContainText("Vessel");
  await expect(page.getByTestId("project-classes")).toContainText("Necrosis");
});
