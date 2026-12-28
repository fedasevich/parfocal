import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const slide = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.describe.configure({ timeout: 90_000 });

const openLive = async (page: Page) => {
  await page.goto(`/projects/${p07}/slides/${slide}?task=${rt14}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
};

const switcher = (page: Page) => page.getByTestId("mode-switch");

test("the Guided button starts guided review on the slide and decides an object", async ({
  page,
}) => {
  await openLive(page);
  await switcher(page).getByRole("radio", { name: "Guided" }).click();
  await expect(page).toHaveURL(/mode=guided/);
  const objects = page.getByTestId("stage-review-objects");
  await expect(objects).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  await expect(objects).toHaveAttribute("data-guided", "true");
  await expect(switcher(page).getByRole("radio", { name: "Guided" })).toBeChecked();
  const heading = objects.getByRole("heading", { level: 2 });
  const before = (await heading.textContent()) ?? "";
  await page
    .getByTestId("inspector-objects-foot")
    .getByRole("button", { name: /Agree/ })
    .first()
    .click();
  await expect(heading).not.toHaveText(before);
});

test("Review leaves guided review for the review mode", async ({ page }) => {
  await openLive(page);
  await switcher(page).getByRole("radio", { name: "Guided" }).click();
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-guided", "true", {
    timeout: 25_000,
  });
  await expect(switcher(page).getByRole("radio", { name: "Guided" })).toBeChecked();
  await switcher(page).getByRole("radio", { name: "Review" }).click();
  await expect(page).toHaveURL(/mode=review/);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-guided", "false", {
    timeout: 25_000,
  });
});

test("the map buttons say what they produce and the panel's quiet buttons read as buttons", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${tumor044}?mode=look&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  await expect(page.getByTestId("view-map-ask")).toHaveText(/Color tumor in this view/);
  await expect(page.getByTestId("painted-map-toggle")).toHaveText(/Brush your own map/);
  await expect(page.getByTestId("view-map-ask")).toHaveAttribute("title", /how likely/);
  await expect(page.getByTestId("painted-map-toggle")).toHaveAttribute("title", /name, save/);
});

test("the guided panel's moving buttons are a filled Skip and a quiet Previous", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/slides/${slide}?task=${rt14}&mode=guided`);
  const objects = page.getByTestId("stage-review-objects");
  await expect(objects).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const skip = page
    .getByTestId("inspector-objects-foot")
    .getByRole("button", { name: /Skip for now/ });
  await expect(skip).toHaveCSS("border-top-width", "1px");
  await expect(skip).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  const previous = page
    .getByTestId("inspector-objects-foot")
    .getByRole("button", { name: /Previous/ });
  await expect(previous).toHaveAttribute("data-variant", "ghost");
  await expect(previous).toBeVisible();
});
