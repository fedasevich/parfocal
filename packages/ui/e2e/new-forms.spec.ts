import { expect, type Page, test } from "@playwright/test";

const story = (id: string) => `/iframe.html?id=${id}&viewMode=story&globals=a11y.manual:!true`;
const submitted = async (page: Page) =>
  JSON.parse((await page.getByTestId("submitted").textContent()) ?? "null") as Record<
    string,
    unknown
  >;

test("New project asks for a name before it creates", async ({ page }) => {
  await page.goto(story("components-new-project-and-folder--new-project"));
  await page.getByRole("button", { name: "Create and upload" }).click();
  await expect(page.getByText("Give the project a name.")).toBeVisible();
  await expect(page.getByTestId("submitted")).toHaveText("nothing submitted");
});

test("New project starts with the staging template and its classes and asks nothing about privacy", async ({
  page,
}) => {
  await page.goto(story("components-new-project-and-folder--new-project"));
  await expect(page.getByRole("radiogroup", { name: "Privacy" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /^Clinical/ })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /^Sentinel node staging/ })).toBeChecked();
  await expect(page.getByTestId("class-list")).toContainText("Tumor");
  await page.getByRole("textbox").fill("  Model B validation ");
  await page.getByRole("button", { name: "Create and upload" }).click();
  expect(await submitted(page)).toEqual({
    name: "Model B validation",
    template: "sentinel-node",
    taxonomy: "sentinel-node",
  });
});

test("New project with the cell review template and a picked class list", async ({ page }) => {
  await page.goto(story("components-new-project-and-folder--new-project"));
  await page.getByRole("textbox").fill("Lymph nodes 2027");
  await page.getByRole("radio", { name: /^Cell review/ }).click();
  await expect(page.getByRole("radio", { name: /^PanNuke/ })).toBeChecked();
  await expect(page.getByTestId("class-list")).toContainText("Neoplastic");
  await expect(page.getByTestId("class-list")).not.toContainText("Tumor");
  await page.getByRole("radio", { name: "Sentinel node", exact: true }).click();
  await expect(page.getByTestId("class-list")).toContainText("Tumor");
  await page.getByRole("button", { name: "Create and upload" }).click();
  expect(await submitted(page)).toEqual({
    name: "Lymph nodes 2027",
    template: "cell-review",
    taxonomy: "sentinel-node",
  });
});

test("New folder asks only for a name", async ({ page }) => {
  await page.goto(story("components-new-project-and-folder--new-folder"));
  await expect(page.getByRole("dialog", { name: "New folder" })).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect(page.getByText("Give the folder a name.")).toBeVisible();
  await page.getByLabel("Name").fill("Batch 7");
  await page.getByRole("button", { name: "Create folder" }).click();
  expect(await submitted(page)).toEqual({ name: "Batch 7" });
});
