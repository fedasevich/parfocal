import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.describe.configure({ timeout: 90_000 });

const slideOfTask = `/api/review-tasks/${rt14}/slides/${a1}`;
const address = `/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`;

async function holdAnswer(page: Page, ending: string) {
  await page.addInitScript((held) => {
    const original = window.fetch.bind(window);
    let release: () => void = () => undefined;
    const waiting = new Promise<void>((resolve) => {
      release = resolve;
    });
    const asked: string[] = [];
    Object.assign(window, { asked, releaseAnswer: () => release() });
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      asked.push(url.pathname.replace(/^\/e2e/, ""));
      if (url.pathname.endsWith(held)) await waiting;
      return original(input, init);
    };
  }, ending);
}

const askedOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { asked: string[] }).asked);

const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { releaseAnswer: () => void }).releaseAnswer());

const signedInBefore = async (page: Page) => {
  await page.goto("/");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("parfocal.opened")))
    .toBeTruthy();
};

test("a slide address sends what it knows while the task is still unanswered", async ({ page }) => {
  await signedInBefore(page);
  await holdAnswer(page, `/review-tasks/${rt14}`);
  await page.goto(address);
  for (const path of [
    `/api/slides/${a1}/tile-access`,
    `${slideOfTask}/objects`,
    `${slideOfTask}/decisions`,
    `${slideOfTask}/opinion`,
  ]) {
    await expect.poll(() => askedOf(page), { message: path }).toContain(path);
  }
  const early = await askedOf(page);
  expect(
    early.filter((path) =>
      /\/slides\/[^/]+\/(result-sets|annotations|layer-groups|layer)$/.test(path),
    ),
  ).toEqual([]);
  await release(page);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  const after = await askedOf(page);
  expect(after.filter((path) => path === `/api/slides/${a1}/annotations`)).toHaveLength(1);
});

test("a task address asks for the panels only after what opens the slide", async ({ page }) => {
  const panels = [
    `/api/slides/${a1}/annotations`,
    `/api/slides/${a1}/layer-groups`,
    `/api/slides/${a1}/result-sets`,
    `/api/review-tasks/${rt14}/states`,
  ];
  await signedInBefore(page);
  await holdAnswer(page, `${slideOfTask}/objects`);
  await page.goto(`/tasks/${rt14}`);
  for (const path of [
    `/api/slides/${a1}/tile-access`,
    `${slideOfTask}/objects`,
    `${slideOfTask}/decisions`,
  ]) {
    await expect.poll(() => askedOf(page), { message: path }).toContain(path);
  }
  await page.waitForTimeout(500);
  const early = await askedOf(page);
  expect(panels.filter((path) => early.includes(path))).toEqual([]);
  await release(page);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  const after = await askedOf(page);
  for (const path of panels) expect(after.filter((asked) => asked === path)).toHaveLength(1);
});

test("a task that hides the AI asks for no result before the first read", async ({ page }) => {
  const rt17 = "00000000-0000-4000-8007-000000000017";
  await signedInBefore(page);
  await holdAnswer(page, "/nothing-is-held");
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt17}&mode=guided`);
  await expect(page.getByTestId("first-read-panel")).toBeVisible();
  const asked = await askedOf(page);
  expect(
    asked.filter((path) =>
      /\/slides\/[^/]+\/(result-sets|annotations|layer-groups|layer)$/.test(path),
    ),
  ).toEqual([]);
});
