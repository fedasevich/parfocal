import { expect, test } from "@playwright/test";

const story = (id: string) => `/iframe.html?id=controls-textlink--${id}&viewMode=story`;

test("a link on its own is one text line tall, with no underline until it is hovered", async ({
  page,
}) => {
  await page.goto(story("alone"));
  const link = page.getByRole("button", { name: "Try again" });
  await expect(link).toHaveCSS("text-decoration-line", "none");
  await expect(link).toHaveCSS("padding-left", "0px");
  expect((await link.boundingBox())?.height).toBe(24);
  await link.hover();
  await expect(link).toHaveCSS("text-decoration-line", "underline");
});

test("a link in a sentence is underlined, takes the text size and stays a link", async ({
  page,
}) => {
  await page.goto(story("in-a-sentence"));
  const link = page.getByRole("link", { name: "Add classes in the project settings" });
  await expect(link).toHaveCSS("text-decoration-line", "underline");
  await expect(link).toHaveCSS("display", "inline");
  const sizes = await link.evaluate((element) => [
    getComputedStyle(element).fontSize,
    getComputedStyle(element.parentElement ?? element).fontSize,
  ]);
  expect(sizes[0]).toBe(sizes[1]);
});
