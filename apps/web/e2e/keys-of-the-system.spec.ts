import { expect, type Page, test } from "./a11y.ts";
import { onSystem, type SystemPlatform } from "./on-system.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const slide = `/projects/${p07}/slides/00000000-0000-4000-8005-000000000005`;
const topBar = (page: Page) => page.locator('[data-slot="top-bar"]');

const macSymbols = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>();
    const look = (text: string | null) => {
      if (text !== null && /[⌘⌥⌃⌫⇧]/.test(text)) found.add(text.trim().slice(0, 80));
    };
    for (const element of document.querySelectorAll("body *")) {
      for (const name of ["title", "aria-label", "placeholder"]) look(element.getAttribute(name));
      for (const node of element.childNodes)
        if (node.nodeType === Node.TEXT_NODE && element.closest("script, style") === null)
          look(node.textContent);
    }
    return [...found];
  });

const systems: SystemPlatform[] = ["Win32", "Linux x86_64"];

for (const system of systems) {
  test(`${system} shows Ctrl, Alt and Shift in the menus, the palette and the shortcut list`, async ({
    page,
  }) => {
    await onSystem(page, system);
    await page.goto("/");
    await expect(topBar(page)).toContainText("Ctrl+K");
    await page.getByRole("button", { name: /Account menu/ }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toContainText("Ctrl+,");
    await expect(menu.getByText("Lock the screen")).toBeVisible();
    expect(await macSymbols(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    const palette = page.getByRole("dialog", { name: "Command palette" });
    await page.keyboard.press("Control+k");
    await palette.getByRole("combobox").fill("bright");
    await expect(palette.getByRole("option", { name: /Slide brightness/ })).toContainText("Alt+↑");
    expect(await macSymbols(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(palette).toHaveCount(0);

    await page.keyboard.press("Control+,");
    await expect(page).toHaveURL(/settings/);
    await page.goto("/?settings=shortcuts");
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect(settings.getByText("Ctrl+Shift+G").first()).toBeVisible();
    await expect(settings.getByText("Backspace").first()).toBeVisible();
    expect(await macSymbols(page)).toEqual([]);
  });
}

test("the slide viewer on Windows names no Mac key and writes Shift in words", async ({ page }) => {
  await onSystem(page, "Win32");
  await page.goto(slide);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  expect(await macSymbols(page)).toEqual([]);
  await page.goto(
    `/projects/${p07}/slides/00000000-0000-4000-8005-000000000005?task=00000000-0000-4000-8007-000000000021&as=DH`,
  );
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await expect(page.getByRole("button", { name: /\(Shift\+[A-Z]\)$/ }).first()).toBeVisible();
  expect(await macSymbols(page)).toEqual([]);
});

test("a Mac keeps its own symbols", async ({ page }) => {
  await onSystem(page, "MacIntel");
  await page.goto("/");
  await expect(topBar(page)).toContainText("⌘K");
  await page.getByRole("button", { name: /Account menu/ }).click();
  await expect(page.getByRole("menu")).toContainText("⌃⌘Q");
});

test("the way out of focus on Windows is named with its key", async ({ page }) => {
  await onSystem(page, "Win32");
  await page.goto(`${slide}?layout=focus`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await expect(
    page.getByRole("button", { name: "Show the interface, Ctrl+\\", exact: true }),
  ).toBeVisible();
  expect(await macSymbols(page)).toEqual([]);
});
