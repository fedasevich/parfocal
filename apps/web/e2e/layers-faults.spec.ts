import { expect, type Locator, type Page, test } from "./a11y.ts";
import { switchToAnnotate } from "./annotate-switch.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const annotateTask = "00000000-0000-4000-8007-000000000021";

test.use({ viewport: { width: 1440, height: 900 } });

async function openSlide(page: Page) {
  await page.goto(`/projects/${p07}/slides/${tumor044}`);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 40_000 });
  await switchToAnnotate(page);
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  const box = await stage.boundingBox();
  if (box === null) throw new Error("The stage has no box");
  return { stage, box };
}

async function drawRectangle(page: Page, box: { x: number; y: number }, x: number, y: number) {
  await page.keyboard.press("r");
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-tool", "rectangle");
  await page.mouse.move(box.x + x, box.y + y);
  await page.mouse.down();
  await page.mouse.move(box.x + x + 100, box.y + y + 60, { steps: 5 });
  await page.mouse.up();
}

const groupRow = (page: Page, name: string) =>
  page.getByTestId("layers-tree").locator('[data-kind="group"]', { hasText: name });

const groupNames = (page: Page) =>
  page
    .getByTestId("layers-tree")
    .locator('[data-kind="group"] [data-testid="layers-row-name"]')
    .allInnerTexts();

async function middleOf(target: Locator) {
  const box = await target.boundingBox();
  if (box === null) throw new Error("It is not on screen");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function twoLayers(page: Page) {
  const opened = await openSlide(page);
  await page.getByRole("button", { name: "Add a layer" }).click();
  await page.getByRole("button", { name: "Add a layer" }).click();
  await expect(groupRow(page, "Layer 2")).toHaveCount(1);
  expect(await groupNames(page)).toEqual(["Layer 1", "Layer 2"]);
  return opened;
}

test("picking a colour in the colour window is one step to undo", async ({ page }) => {
  await twoLayers(page);
  const colour = page.getByLabel("Colour of Layer 1");
  const before = await colour.inputValue();
  await colour.evaluate((node: HTMLInputElement) => {
    for (const value of ["#110000", "#220000", "#330000", "#440000"]) {
      Reflect.set(HTMLInputElement.prototype, "value", value, node);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(colour).toHaveValue("#440000");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(colour).toHaveValue(before);
  await expect(groupRow(page, "Layer 1")).toHaveCount(1);
});

for (const key of ["Enter", "Escape"]) {
  test(`the row keeps the keyboard after ${key} ends its rename`, async ({ page }) => {
    await twoLayers(page);
    const name = groupRow(page, "Layer 1").getByTestId("layers-row-name");
    await name.focus();
    await page.keyboard.press("F2");
    await expect(page.getByLabel("Name of Layer 1")).toBeFocused();
    await page.keyboard.press(key);
    await expect(page.getByLabel("Name of Layer 1")).toHaveCount(0);
    await expect(name).toBeFocused();
  });
}

test("a press that slips in the menu of a layer does not move the layer", async ({ page }) => {
  await twoLayers(page);
  await page.getByRole("button", { name: "Add a layer" }).click();
  await expect(groupRow(page, "Layer 3")).toHaveCount(1);
  await page.getByRole("button", { name: "More actions for Layer 1" }).click();
  const item = page.getByRole("menuitem", { name: "New shapes go here" });
  await expect(item).toBeVisible();
  const at = await middleOf(item);
  const list = await page.getByTestId("layers-tree").boundingBox();
  if (list === null) throw new Error("The list is not on screen");
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(Math.max(at.x, list.x + 20), at.y + 8, { steps: 4 });
  await expect(page.getByTestId("layers-tree").locator("[data-drop]")).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(() => groupNames(page)).toEqual(["Layer 1", "Layer 2", "Layer 3"]);
});

test("Escape lets go of a layer that is being dragged", async ({ page }) => {
  await twoLayers(page);
  const from = await middleOf(groupRow(page, "Layer 1"));
  const to = await middleOf(groupRow(page, "Layer 2"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y + 18, { steps: 6 });
  await expect(groupRow(page, "Layer 2")).toHaveAttribute("data-drop", "after");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("layers-tree").locator("[data-drop]")).toHaveCount(0);
  await page.mouse.move(to.x, to.y + 16, { steps: 2 });
  await page.mouse.up();
  await expect.poll(() => groupNames(page)).toEqual(["Layer 1", "Layer 2"]);
});

test("someone who may only look gets no layer controls that do nothing", async ({ page }) => {
  await page.goto(
    `/projects/${p07}/slides/${tumor044}?task=${annotateTask}&issue=unassigned&tab=display`,
  );
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-access", "read-only", {
    timeout: 40_000,
  });
  const panel = page.getByTestId("layers-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Add a layer" })).toHaveCount(0);
  await expect(panel.getByTestId("layers-move")).toHaveCount(0);
  await expect(panel.getByTestId("layers-overlays")).toHaveCount(0);
  await expect(panel.getByRole("group", { name: "Group by" })).toHaveCount(0);
  await expect(panel.getByTestId("layers-target")).toHaveCount(0);
  await expect(panel.getByText("Nothing drawn yet.", { exact: true })).toBeVisible();
});

test("the menu of a selected shape stays on the slide and Escape closes only it", async ({
  page,
}) => {
  const { stage, box } = await openSlide(page);
  await drawRectangle(page, box, 200, 300);
  await expect(page.getByTestId("polygon-shape")).toHaveCount(1);
  await page.keyboard.press("v");
  await page.mouse.click(box.x + 200, box.y + 330);
  const picked = page.getByTestId("select-layer");
  await expect(picked).toHaveAttribute("data-selected", /\S/);
  const host = await page.getByTestId("slide-host").boundingBox();
  if (host === null) throw new Error("The slide is not on screen");
  await stage.evaluate(
    (node, at) => {
      const target = node.querySelector('[data-testid="slide-host"]') ?? node;
      target.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: at.x,
          clientY: at.y,
        }),
      );
    },
    { x: host.x + host.width - 10, y: host.y + host.height - 10 },
  );
  const menu = page.getByTestId("stage-menu");
  await expect(menu).toBeVisible();
  const shown = await menu.boundingBox();
  if (shown === null) throw new Error("The menu is not on screen");
  expect(shown.x + shown.width).toBeLessThanOrEqual(host.x + host.width);
  expect(shown.y + shown.height).toBeLessThanOrEqual(host.y + host.height);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(picked).toHaveAttribute("data-selected", /\S/);
});

test("Escape frees Auto region while its model still loads", async ({ page }) => {
  let free = () => {};
  const loaded = new Promise<void>((resolve) => {
    free = resolve;
  });
  await page.context().route(/fake-sam/, async (route) => {
    await loaded;
    await route.continue();
  });
  const { stage, box } = await openSlide(page);
  await page.keyboard.press("u");
  await expect(stage).toHaveAttribute("data-tool", "auto");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await expect(page.getByTestId("auto-working")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("auto-working")).toHaveCount(0, { timeout: 2_000 });
  await expect(stage).toHaveAttribute("data-tool", "auto");
  await page.mouse.click(x + 40, y);
  await expect(page.getByTestId("auto-working")).toHaveCount(1);
  free();
  await expect(page.getByTestId("proposal-layer")).toBeVisible();
  await expect(page.getByTestId("auto-working")).toHaveCount(0);
});

test("two arrows drawn before the screen is drawn again are both kept", async ({ page }) => {
  const { stage, box } = await openSlide(page);
  await page.keyboard.press("Shift+L");
  await expect(stage).toHaveAttribute("data-tool", "arrow");
  await page.evaluate(
    ([left, top]) => {
      for (const y of [200, 300]) {
        const node = document.elementFromPoint(left + 200, top + y);
        for (const [type, dx] of [
          ["pointerdown", 0],
          ["pointermove", 60],
          ["pointerup", 60],
        ] as const) {
          node?.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              composed: true,
              pointerId: 5,
              pointerType: "pen",
              button: type === "pointermove" ? -1 : 0,
              buttons: type === "pointerup" ? 0 : 1,
              clientX: left + 200 + dx,
              clientY: top + y,
            }),
          );
        }
      }
    },
    [box.x, box.y] as const,
  );
  await expect(page.getByTestId("arrow-shape")).toHaveCount(2);
});
