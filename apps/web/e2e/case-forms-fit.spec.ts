import { expect, type Locator, type Page, test } from "./a11y.ts";
import { chooseFromFolderMenu, chooseFromSlideMenu } from "./row-menus.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const sizes = [
  { width: 1280, height: 800 },
  { width: 1024, height: 700 },
] as const;

const longLabel = `Block_A1_${"really_long_slide_label_without_spaces_".repeat(3)}end`;

test.setTimeout(120_000);

async function documentDoesNotScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return {
      vertical: root.scrollHeight - root.clientHeight,
      horizontal: root.scrollWidth - root.clientWidth,
      body: document.body.scrollHeight - document.body.clientHeight,
    };
  });
  expect(overflow.vertical).toBeLessThanOrEqual(0);
  expect(overflow.horizontal).toBeLessThanOrEqual(0);
  expect(overflow.body).toBeLessThanOrEqual(0);
}

async function insideWindow(page: Page, target: Locator) {
  const view = page.viewportSize();
  const box = await target.boundingBox();
  if (!view || !box) throw new Error("nothing to measure");
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
}

async function fits(page: Page, panel: Locator, actions: Locator[]) {
  await expect(panel).toBeVisible();
  await insideWindow(page, panel);
  for (const action of actions) {
    await expect(action).toBeInViewport({ ratio: 1 });
    await insideWindow(page, action);
  }
  await documentDoesNotScroll(page);
}

async function tableFitsItsWidth(page: Page) {
  const scroller = page.getByTestId("slides-table").locator('[data-slot="table-container"]');
  const sizes = await scroller.evaluate((element) => ({
    scroll: element.scrollWidth,
    client: element.clientWidth,
  }));
  expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
  const rows = page.getByTestId("slide-row");
  for (let index = 0; index < (await rows.count()); index += 1) {
    const open = rows.nth(index).getByRole("button", { name: "Open", exact: true });
    const box = await open.boundingBox();
    const frame = await scroller.boundingBox();
    if (!box || !frame) continue;
    expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
  }
  await documentDoesNotScroll(page);
}

const group = (page: Page, key: string) =>
  page.locator(`[data-testid="folder-group"][data-group="${key}"]`);

async function backToSlidesAsOwner(page: Page) {
  await page.evaluate(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("as", "DH");
    url.searchParams.set("tab", "slides");
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

async function expand(page: Page, key: string) {
  const toggle = group(page, key).getByRole("button").first();
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
}

const slideRow = (page: Page, text: string) =>
  page.getByTestId("slide-row").filter({ hasText: text });

for (const size of sizes) {
  test.describe(`${size.width} by ${size.height}`, () => {
    test.use({ viewport: size });

    test("a folder is created, gets slides, moves one and takes an upload, all inside the window", async ({
      page,
    }) => {
      await page.goto(`/projects/${p07}?tab=slides&as=DH`);
      const newFolder = page.getByRole("button", { name: "New folder" });
      await expect(newFolder).toBeVisible();
      await expect(newFolder).toHaveAttribute("data-variant", "primary");
      await insideWindow(page, newFolder);
      await newFolder.click();

      const form = page.getByRole("dialog", { name: "New folder" });
      await fits(page, form, [
        form.getByRole("button", { name: "Create folder" }),
        form.getByRole("button", { name: "Cancel" }),
      ]);
      await expect(form.getByRole("textbox")).toHaveCount(1);
      await form.getByLabel("Name").fill("S26-92001");
      await form.getByRole("button", { name: "Create folder" }).click();
      await expect(form).toBeHidden();
      await documentDoesNotScroll(page);
      await backToSlidesAsOwner(page);

      await chooseFromSlideMenu(slideRow(page, "tumor_031"), "File into a folder");
      const file = page.getByRole("dialog", { name: "File into a folder" });
      await fits(page, file, [file.getByRole("button", { name: /File slide/ })]);
      await file.getByRole("button", { name: /File slide/ }).click();
      await fits(page, file, [file.getByRole("button", { name: /File slide/ })]);
      await file.getByRole("combobox", { name: "Folder" }).click();
      await page.getByRole("option", { name: "S26-92001" }).click();
      await file.getByLabel("Reason").fill("Belongs to the new folder");
      await file.getByRole("button", { name: /File slide/ }).click();
      await expect(file).toBeHidden();
      await expand(page, "S26-92001");
      await expect(slideRow(page, "tumor_031")).toBeVisible();

      await chooseFromFolderMenu(group(page, "S26-92001"), "Edit slides");
      const editor = page.getByRole("dialog", { name: "Edit slides" });
      await fits(page, editor, [editor.getByRole("button", { name: /Save slides/ })]);
      await expect(editor.getByLabel("Requested by")).toHaveCount(0);
      await expect(editor.getByLabel(/^Block of slide/)).toHaveCount(0);
      await expect(editor.getByLabel(/^Level of slide/)).toHaveCount(0);
      await editor.getByRole("button", { name: "Close" }).first().click();
      await expect(editor).toBeHidden();

      await chooseFromSlideMenu(slideRow(page, "tumor_031"), "Move to another folder");
      const move = page.getByRole("dialog", { name: "Move to another folder" });
      await fits(page, move, [move.getByRole("button", { name: /Move slide/ })]);
      await move.getByRole("combobox", { name: "Folder" }).click();
      await page.getByRole("option", { name: "Outside any folder" }).click();
      await move.getByLabel("Reason").fill("Filed into the wrong folder");
      await move.getByRole("button", { name: /Move slide/ }).click();
      await expect(move).toBeHidden();
      await expect(page.getByText("is now outside any folder")).toBeVisible();

      await chooseFromFolderMenu(group(page, "S26-92001"), "Upload slides");
      const drawer = page.getByTestId("upload-drawer");
      await fits(page, drawer, [drawer.getByRole("button", { name: "Close" })]);
      await page.getByTestId("file-input").setInputFiles(
        ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"].map((name) => ({
          name: `fake_${name}.svs`,
          mimeType: "application/octet-stream",
          buffer: Buffer.from("slide"),
        })),
      );
      await expect(page.getByTestId("upload-row").first()).toBeVisible();
      await fits(page, drawer, [drawer.getByRole("button", { name: "Close" })]);
    });

    test("the Slides tab fits its width with long slide and result set names", async ({ page }) => {
      await page.goto(`/projects/${p07}?tab=slides&as=DH`);
      await expect(page.getByTestId("slide-row").first()).toBeVisible();
      await tableFitsItsWidth(page);
      const chip = page.getByTestId("result-set-chip").first();
      await expect(chip).toHaveCSS("white-space", "normal");

      await expect(page.getByTestId("slide-title").first()).toHaveCSS("overflow-wrap", "anywhere");
      await page
        .getByTestId("result-set-chip")
        .first()
        .evaluate((element, name) => {
          element.lastChild?.replaceWith(name);
        }, longLabel);
      await page
        .getByTestId("slide-title")
        .first()
        .evaluate((element, name) => {
          element.textContent = name;
        }, longLabel);
      const box = await page.getByTestId("result-set-chip").first().boundingBox();
      expect(box?.height ?? 0).toBeGreaterThan(30);
      await tableFitsItsWidth(page);
    });
  });
}

test.describe("dragging slides", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("a slide is dragged between two folders, out of a folder, and the move is undone", async ({
    page,
  }) => {
    await page.goto(`/projects/${p07}?tab=slides&as=DH`);
    await page.getByRole("button", { name: "New folder" }).click();
    const form = page.getByRole("dialog", { name: "New folder" });
    await form.getByLabel("Name").fill("S26-93001");
    await form.getByRole("button", { name: "Create folder" }).click();
    await expect(form).toBeHidden();
    await backToSlidesAsOwner(page);

    const target = group(page, "S26-93001");
    await expect(target).toBeVisible();
    const row = slideRow(page, "tumor_031");
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { dragPreviews: seen });
      new MutationObserver((changes) => {
        for (const change of changes)
          for (const node of change.addedNodes)
            if (node instanceof HTMLElement) {
              const chip = node.querySelector<HTMLElement>("[data-testid=slide-drag-preview]");
              if (chip)
                seen.push(`${chip.querySelectorAll("td").length} ${chip.textContent ?? ""}`);
            }
      }).observe(document.body, { childList: true });
    });
    await row.dragTo(target);
    await expect(page.getByText("is now in folder S26-93001")).toBeVisible();
    const previews = await page.evaluate(
      () => (window as unknown as { dragPreviews: string[] }).dragPreviews,
    );
    expect(previews).toHaveLength(1);
    expect(previews[0]).toMatch(/^4 .*tumor_031/);
    await expand(page, "S26-93001");
    await expect(row).toBeVisible();

    const keys = await page
      .getByTestId("folder-group")
      .evaluateAll((rows) => rows.map((item) => item.getAttribute("data-group")));
    const other = keys[keys.indexOf("S26-93001") - 1];
    if (!other) throw new Error("no second folder");
    await row.dragTo(group(page, other));
    await expect(page.getByText(`is now in folder ${other}`)).toBeVisible();
    await expand(page, other);
    await expect(row).toBeVisible();

    await row.dragTo(group(page, ""));
    await expect(page.getByText("is now outside any folder")).toBeVisible();
    await expect(row).toBeVisible();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText(`is now in folder ${other}`)).toBeVisible();
    await expand(page, other);
    await expect(row).toBeVisible();
  });
});
