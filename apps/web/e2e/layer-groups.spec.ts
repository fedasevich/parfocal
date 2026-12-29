import { expect, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const groupsKey = "parfocal.fake.layer-groups";

type Box = { x: number; y: number };

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}?tab=slides`);
  await page
    .getByTestId("slide-row")
    .filter({ hasText: "tumor_044" })
    .getByRole("button", { name: "Open" })
    .click();
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
  return { stage, box };
}

async function drawRectangle(page: Page, box: Box, from: [number, number], to: [number, number]) {
  const stage = page.getByTestId("slide-stage");
  if ((await stage.getAttribute("data-tool")) !== "rectangle") await page.keyboard.press("r");
  await expect(stage).toHaveAttribute("data-tool", "rectangle");
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 5 });
  await page.mouse.up();
}

const rowOf = (page: Page, name: string) =>
  page.getByTestId("layers-panel").locator('li[data-kind="group"]', { hasText: name });

const loose = (page: Page) => page.getByTestId("layers-tree").locator('[data-key^="c:"]');

const selected = (page: Page) => page.getByTestId("select-layer");

async function savedGroups(page: Page) {
  return page.evaluate((key) => sessionStorage.getItem(key) ?? "", groupsKey);
}

async function savedMembers(page: Page) {
  return (await savedGroups(page)).split('"group_id"').length - 1;
}

async function reloaded(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-save-state", "saved");
  await expect(stage).toHaveAttribute("data-unsaved", "0");
  await page.reload();
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-annotations", "loaded", {
    timeout: 15_000,
  });
}

test("groups are saved, renamed, recoloured, filled, ungrouped, deleted and restored", async ({
  page,
}) => {
  const { box } = await openSlide(page);
  await drawRectangle(page, box, [200, 200], [400, 260]);
  await drawRectangle(page, box, [500, 200], [700, 260]);
  await drawRectangle(page, box, [200, 400], [400, 460]);
  await expect(page.getByTestId("polygon-shape")).toHaveCount(3);

  await page.keyboard.press("v");
  await page.mouse.click(box.x + 300, box.y + 230);
  await page.keyboard.down("Shift");
  await page.mouse.click(box.x + 600, box.y + 230);
  await page.keyboard.up("Shift");
  await expect(selected(page)).toHaveAttribute("data-selected", /^\d+,\d+$/);
  await page.keyboard.press("Control+g");
  await expect(rowOf(page, "Group 1")).toContainText("2");
  await expect(loose(page)).toContainText("1");

  await rowOf(page, "Group 1").getByTestId("layers-row-name").dblclick();
  await expect(page.getByText("click a layer name to change")).toHaveCount(0);
  await page.getByLabel("Name of Group 1").pressSequentially("Margins");
  await page.keyboard.press("Enter");
  await expect(rowOf(page, "Margins")).toHaveCount(1);

  await rowOf(page, "Margins").getByTestId("layers-row-name").focus();
  await page.keyboard.press("F2");
  await page.getByLabel("Name of Margins").pressSequentially("Margin cells");
  await page.keyboard.press("Enter");
  await expect(rowOf(page, "Margin cells")).toHaveCount(1);

  await page.getByLabel("Color of Margin cells").fill("#00ff00");
  await expect(rowOf(page, "Margin cells").locator("i").first()).toHaveCSS(
    "background-color",
    "rgb(0, 255, 0)",
  );

  await page.keyboard.press("Escape");
  const third = page.getByTestId("polygon-shape").nth(2);
  let settled = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await third.boundingBox());
      const still = now === settled;
      settled = now;
      return still;
    })
    .toBe(true);
  const shown = (await third.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  await page.mouse.click(shown.x + shown.width / 2, shown.y + shown.height / 2);
  await expect(selected(page)).toHaveAttribute("data-selected", /^\d+$/);
  await page.getByTestId("layers-move").click();
  await page.getByRole("menuitem", { name: "Margin cells" }).click();
  await expect(rowOf(page, "Margin cells")).toContainText("3");
  await expect(loose(page)).toHaveCount(0);

  await expect.poll(() => savedGroups(page)).toContain("Margin cells");
  await expect.poll(() => savedGroups(page)).toContain("[0,255,0]");
  await expect.poll(() => savedMembers(page)).toBe(3);
  await reloaded(page);
  await expect(rowOf(page, "Margin cells")).toContainText("3");
  await expect(loose(page)).toHaveCount(0);
  await expect(rowOf(page, "Margin cells").locator("i").first()).toHaveCSS(
    "background-color",
    "rgb(0, 255, 0)",
  );

  await page.getByRole("button", { name: "More actions for Margin cells" }).click();
  await page.getByRole("menuitem", { name: "Ungroup" }).click();
  await expect(rowOf(page, "Margin cells")).toHaveCount(0);
  await expect(loose(page)).toContainText("3");
  await expect(page.getByTestId("polygon-shape")).toHaveCount(3);
  await page.keyboard.press("Control+z");
  await expect(rowOf(page, "Margin cells")).toContainText("3");

  await page.getByRole("button", { name: "More actions for Margin cells" }).click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  await expect(rowOf(page, "Margin cells")).toHaveCount(0);
  await expect(page.getByTestId("polygon-shape")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(rowOf(page, "Margin cells")).toContainText("3");
  await expect(page.getByTestId("polygon-shape")).toHaveCount(3);

  await expect.poll(() => savedGroups(page)).toContain("Margin cells");
  await expect.poll(() => savedMembers(page)).toBe(3);
  await reloaded(page);
  await expect(rowOf(page, "Margin cells")).toContainText("3");
  await expect(page.getByTestId("polygon-shape")).toHaveCount(3);
});

test("a group made just before leaving the slide is there on the way back", async ({ page }) => {
  const { box } = await openSlide(page);
  await drawRectangle(page, box, [200, 200], [400, 260]);
  await drawRectangle(page, box, [500, 200], [700, 260]);
  await expect(page.getByTestId("polygon-shape")).toHaveCount(2);
  await page.keyboard.press("v");
  await page.mouse.click(box.x + 300, box.y + 230);
  await page.keyboard.down("Shift");
  await page.mouse.click(box.x + 600, box.y + 230);
  await page.keyboard.up("Shift");
  await expect(selected(page)).toHaveAttribute("data-selected", /^\d+,\d+$/);
  await page.keyboard.press("Control+g");
  await expect(rowOf(page, "Group 1")).toContainText("2");
  await page.goBack();
  await expect(page.getByTestId("slide-stage")).toHaveCount(0);
  await expect.poll(() => savedMembers(page)).toBe(2);
  await openSlide(page);
  await expect(rowOf(page, "Group 1")).toContainText("2");
});

test("a group someone else made on the slide is not overwritten", async ({ page }) => {
  await openSlide(page);
  await page.getByRole("button", { name: "Add a layer" }).click();
  await expect(rowOf(page, "Layer 1")).toHaveCount(1);
  await expect.poll(() => savedGroups(page)).toContain("Layer 1");
  await page.evaluate((key) => {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "{}") as Record<
      string,
      { groups: { id: number; name: string }[] }
    >;
    for (const slide of Object.values(saved)) {
      slide.groups = [...slide.groups, { ...slide.groups[0], id: 7, name: "Theirs" }];
    }
    sessionStorage.setItem(key, JSON.stringify(saved));
  }, groupsKey);
  await page.getByRole("button", { name: "Add a layer" }).click();
  await expect(page.getByText("Someone else changed the groups")).toBeVisible();
  await expect(rowOf(page, "Theirs")).toHaveCount(1);
  await expect(rowOf(page, "Layer 1")).toHaveCount(1);
  expect(await savedGroups(page)).toContain("Theirs");
});

test("an empty layer is removed and a locked target says where the shape went", async ({
  page,
}) => {
  const { box } = await openSlide(page);
  await page.getByRole("button", { name: "Add a layer" }).click();
  await expect(rowOf(page, "Layer 1")).toHaveCount(1);
  await page.getByRole("button", { name: "More actions for Layer 1" }).click();
  await page.getByRole("menuitem", { name: "New shapes go here" }).click();
  await page.getByRole("button", { name: "Lock Layer 1" }).click();
  await drawRectangle(page, box, [200, 200], [400, 260]);
  await expect(page.getByTestId("layers-skipped")).toContainText("Layer 1 is locked");
  await expect(page.getByTestId("layers-skipped")).toContainText("its class group");
  await expect(loose(page)).toContainText("1");

  await page.getByRole("button", { name: "More actions for Layer 1" }).click();
  await page.getByRole("menuitem", { name: "Delete group" }).click();
  await expect(rowOf(page, "Layer 1")).toHaveCount(0);
  await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
});
