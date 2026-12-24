import { expect, type Page, test } from "./a11y.ts";
import { openCompare, openCompareOptions, stillEngineOn } from "./compare-open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

type SlowImages = { on: boolean; held: number; release: () => void };

async function readyPair(page: Page) {
  await openCompare(page);
  await expect(stillEngineOn(page, "right")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  const left = await page.locator('[data-pane="left"]').boundingBox();
  if (left === null) throw new Error("no left pane");
  return left;
}

test("an automatic line up that ends after another slide was picked is dropped", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const Plain = window.Image;
    let free: (() => void)[] = [];
    const slow = {
      on: false,
      held: 0,
      release: () => {
        slow.on = false;
        for (const go of free) go();
        free = [];
      },
    };
    Object.assign(window, { slowImages: slow });
    window.Image = class extends Plain {
      override set src(value: string) {
        if (!slow.on) {
          super.src = value;
          return;
        }
        slow.held += 1;
        free.push(() => {
          super.src = value;
        });
      }
      override get src() {
        return super.src;
      }
    };
  });
  await readyPair(page);
  await openCompareOptions(page);
  const puts: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().endsWith("/api/me/setting-layers"))
      puts.push(request.postData() ?? "");
  });
  await page.evaluate(() => {
    (window as unknown as { slowImages: SlowImages }).slowImages.on = true;
  });
  await page.getByRole("button", { name: "Line up automatically" }).click();
  await expect(page.getByTestId("alignment-status")).toContainText("Comparing");
  await page.waitForFunction(
    () => (window as unknown as { slowImages: SlowImages }).slowImages.held >= 2,
  );
  const with0 = new URL(page.url()).searchParams.get("with");
  await page
    .locator('[data-pane="right"]')
    .getByRole("button", { expanded: false })
    .first()
    .click();
  const list = page.getByRole("listbox", { name: "Slide for the right side" });
  await list.getByRole("option", { selected: false }).last().click();
  await expect.poll(() => new URL(page.url()).searchParams.get("with")).not.toBe(with0);
  await page.evaluate(() => (window as unknown as { slowImages: SlowImages }).slowImages.release());
  await page.waitForTimeout(1500);
  expect(puts).toEqual([]);
  await openCompareOptions(page);
  await expect(page.getByTestId("alignment-status")).toContainText("Proposes a starting");
});
