import { expect, type Locator, type Page, test } from "./a11y.ts";
import { liveProject, liveSlide, liveTask } from "./live-viewer.ts";
import { addVirtualAuthenticator } from "./virtual-authenticator.ts";

const unlockPhrase = "correct-horse-staple";

const objectsTabHref = `/projects/${liveProject}/slides/${liveSlide}?task=${liveTask}&mode=review`;

async function cameraOf(still: Locator) {
  const value = (await still.getAttribute("data-camera")) ?? "";
  return value.split(",").map(Number);
}

async function restingCamera(page: Page, still: Locator) {
  let last = await cameraOf(still);
  await expect
    .poll(async () => {
      await page.clock.runFor(500);
      const now = await cameraOf(still);
      const same = JSON.stringify(now) === JSON.stringify(last);
      last = now;
      return same;
    })
    .toBe(true);
  return last;
}

async function expectSameCamera(page: Page, still: Locator, before: number[]) {
  await expect
    .poll(async () => {
      await page.clock.runFor(100);
      const after = await cameraOf(still);
      if (after.length !== before.length) return Number.POSITIVE_INFINITY;
      return Math.max(...after.map((value, index) => Math.abs(value - (before[index] ?? 0))));
    })
    .toBeLessThan(0.5);
}

test("a locked slide unlocks to the same camera position", async ({ page }) => {
  await page.clock.install();
  const href = objectsTabHref;
  await page.goto(href);
  const still = page.getByTestId("slide-host");
  await expect(still).toBeVisible();

  const home = await cameraOf(still);
  const box = await still.boundingBox();
  if (box === null) throw new Error("the slide has no box");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, -120);
  await page.mouse.down();
  await page.mouse.move(centre.x - 140, centre.y - 90, { steps: 5 });
  await page.mouse.up();
  await page.clock.runFor(1_000);
  await expect.poll(() => cameraOf(still)).not.toEqual(home);
  const before = await restingCamera(page, still);
  const lockedAt = page.url();

  await page.clock.fastForward("16:00");
  const lock = page.getByRole("region", { name: "Locked" });
  await expect(lock).toBeVisible();
  await expect(lock).toContainText("Locked after 15 minutes without input");

  await lock.getByPlaceholder("Password").fill(unlockPhrase);
  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(lock).toBeHidden();
  await expect(page).toHaveURL(lockedAt);
  await expect(still).toBeVisible();
  await expectSameCamera(page, still, before);
});

test("locking from the account menu unlocks to the same camera position", async ({ page }) => {
  await page.clock.install();
  const href = objectsTabHref;
  await page.goto(href);
  const still = page.getByTestId("slide-host");
  await expect(still).toBeVisible();
  const home = await cameraOf(still);
  const box = await still.boundingBox();
  if (box === null) throw new Error("the slide has no box");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, -120);
  await page.mouse.down();
  await page.mouse.move(centre.x - 140, centre.y - 90, { steps: 5 });
  await page.mouse.up();
  await page.clock.runFor(1_000);
  await expect.poll(() => cameraOf(still)).not.toEqual(home);
  const before = await restingCamera(page, still);
  const lockedAt = page.url();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: /^Lock the screen/ }).click();
  const lock = page.getByRole("region", { name: "Locked" });
  await expect(lock).toBeVisible();
  await expect(lock).toContainText("You locked the screen");

  await lock.getByPlaceholder("Password").fill(unlockPhrase);
  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(lock).toBeHidden();
  await expect(page).toHaveURL(lockedAt);
  await expectSameCamera(page, still, before);
});

test("the lock screen checks the typed password in the app", async ({ page }) => {
  const left: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/auth/login")) left.push(request.url());
  });
  const href = objectsTabHref;
  await page.goto(href);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: /^Lock the screen/ }).click();
  const lock = page.getByRole("region", { name: "Locked" });
  await expect(lock).toBeVisible();

  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(lock.getByRole("alert")).toHaveText("Enter your password.");
  await lock.getByPlaceholder("Password").fill("not the password");
  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(lock.getByRole("alert")).toHaveText("That password did not work.");
  await expect(lock).toBeVisible();

  await lock.getByPlaceholder("Password").fill(unlockPhrase);
  await lock.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(lock).toBeHidden();
  expect(left).toEqual([]);
});

test("a passkey unlocks a locked slide to the same camera position", async ({ page }) => {
  const authenticator = await addVirtualAuthenticator(page);
  await authenticator.saveCredential();
  await page.clock.install();
  const href = objectsTabHref;
  await page.goto(href);
  const still = page.getByTestId("slide-host");
  await expect(still).toBeVisible();
  const home = await cameraOf(still);
  const box = await still.boundingBox();
  if (box === null) throw new Error("the slide has no box");
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, -120);
  await page.mouse.down();
  await page.mouse.move(centre.x - 140, centre.y - 90, { steps: 5 });
  await page.mouse.up();
  await page.clock.runFor(1_000);
  await expect.poll(() => cameraOf(still)).not.toEqual(home);
  const before = await restingCamera(page, still);
  const lockedAt = page.url();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: /^Lock the screen/ }).click();
  const lock = page.getByRole("region", { name: "Locked" });
  await expect(lock).toBeVisible();

  const started = page.waitForRequest((request) =>
    request.url().endsWith("/api/auth/passkey-sign-in"),
  );
  await lock.getByRole("button", { name: "Unlock with a passkey" }).click();
  const body = (await started).postDataJSON() as { email: string };
  expect(body.email).toMatch(/@/);
  await expect(lock).toBeHidden();
  await expect(page).toHaveURL(lockedAt);
  await expectSameCamera(page, still, before);
});

const warningText = "The screen locks soon without input";

test("an idle lock warns first, then leaves no slide or case text in the page", async ({
  page,
}) => {
  await page.clock.install();
  const href = objectsTabHref;
  await page.goto(href);
  const viewer = page.getByTestId("slide-stage");
  await expect(viewer).toBeVisible();
  const named = ["A1 · H&E", "CAMELYON", "Objects on A1"];
  for (const part of named) await expect(page.locator("body")).toContainText(part);

  const warning = page.getByRole("alert").filter({ hasText: warningText });
  const lock = page.getByRole("region", { name: "Locked" });
  await page.clock.fastForward("13:30");
  await expect(warning).toBeVisible();
  await expect(lock).toHaveCount(0);

  await page.clock.fastForward("03:00");
  await expect(lock).toBeVisible();
  await expect(warning).toHaveCount(0);
  await expect(viewer).toHaveCount(0);
  const text = await page.locator("body").innerText();
  for (const part of named) expect(text).not.toContain(part);
  await expect(page).toHaveTitle("Parfocal");
});

test("input during the warning keeps the page open", async ({ page }) => {
  await page.clock.install();
  const href = objectsTabHref;
  await page.goto(href);
  const still = page.getByTestId("slide-host");
  await expect(still).toBeVisible();
  const warning = page.getByRole("alert").filter({ hasText: warningText });
  await page.clock.fastForward("13:30");
  await expect(warning).toBeVisible();
  const recorded = page.waitForResponse((answer) => answer.url().endsWith("/api/auth/activity"));
  await page.keyboard.press("Shift");
  await expect(warning).toHaveCount(0);
  await recorded;
  await page.clock.fastForward("03:00");
  await expect(page.getByRole("region", { name: "Locked" })).toHaveCount(0);
  await expect(still).toBeVisible();
});
