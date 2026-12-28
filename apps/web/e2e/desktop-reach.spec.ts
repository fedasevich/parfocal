import { expect, type Locator, type Page, test } from "./a11y.ts";
import { holdApi, releaseApi } from "./hold-api.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1280, height: 720 } });

async function expectReachable(control: Locator) {
  await expect(control).toBeVisible();
  await expect
    .poll(() =>
      control.evaluate((node) => {
        const box = node.getBoundingClientRect();
        if (box.top < 0 || box.left < 0) return "outside";
        if (box.bottom > innerHeight || box.right > innerWidth) return "outside";
        const x = box.x + box.width / 2;
        const points = [box.top + 4, box.y + box.height / 2, box.bottom - 4];
        return points.every((y) => node.contains(document.elementFromPoint(x, y)))
          ? "reachable"
          : "covered";
      }),
    )
    .toBe("reachable");
}

const button = (name: string | RegExp) => (page: Page) =>
  page.getByRole("button", { name }).first();

const screens: [string, string, (page: Page) => Locator][] = [
  ["Home", "/", button(/^Continue/)],
  ["My work", "/my-work", button(/^Continue reviewing/)],
  ["Project", `/projects/${p07}?as=DH`, button("Upload")],
  ["Upload", `/projects/${p07}/upload`, button("Choose files")],
  ["New review task", `/projects/${p07}/tasks/new?scene=slides`, button(/^Next/)],
  ["New annotate task", `/projects/${p07}/tasks/new-annotate`, button(/^Next/)],
  ["Disagreements", `/tasks/${rt14}/disagreements?stage=open`, button(/^Not sure/)],
  ["Adjudication", `/tasks/${rt14}/adjudicate?stage=sent`, button(/^Not sure/)],
  ["Evaluation", `/tasks/${rt14}/evaluation?scene=report`, button("Preview the PDF")],
  ["Dataset", `/tasks/${rt14}/dataset`, button("Go to sign-off")],
  ["Admin people", "/admin?section=people", button("Invite people")],
  ["Admin models", "/admin?section=models", button("Connect your own model")],
  ["Admin templates", "/admin?section=templates", button("New template")],
];

for (const [name, path, action] of screens) {
  test(`${name} keeps its main action inside a 1280 by 720 window`, async ({ page }) => {
    await page.goto(path);
    await expectReachable(action(page));
  });
}

test("Adjudication shows all three answers without scrolling", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/adjudicate?stage=sent`);
  const answers = page.getByRole("group", { name: /^Your decision on/ }).getByRole("button");
  await expect(answers).toHaveCount(3);
  for (const answer of await answers.all()) await expectReachable(answer);
});

for (const [name, path] of [
  ["upload", `/projects/${p07}/upload`],
  ["new review task", `/projects/${p07}/tasks/new`],
  ["new annotate task", `/projects/${p07}/tasks/new-annotate`],
  ["project", `/projects/${p07}`],
] as const) {
  test(`the ${name} page has one first level heading inside its main landmark`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.locator("main h1")).toHaveCount(1);
  });
}

test("the dataset of a task with nothing signed off leads to sign-off", async ({ page }) => {
  await page.goto(`/tasks/${rt14}/dataset`);
  await page.getByRole("button", { name: "Go to sign-off" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${rt14}/sign-off`));
});

test("a project name cut off in the sidebar can be read on hover", async ({ page }) => {
  await page.goto("/");
  const link = page
    .getByRole("navigation", { name: "Main" })
    .locator(`a[href="/projects/${p07}"] span.truncate`);
  await expect(link).toHaveAttribute("title", "Sentinel node AI evaluation");
});

test("New project and the running jobs work on an admin page", async ({ page }) => {
  await page.goto("/admin?section=security");
  await page.getByRole("button", { name: /^Jobs, / }).click();
  await expect(page.getByRole("dialog", { name: "Jobs" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New project" }).click();
  await expect(page.getByTestId("project-drawer")).toBeVisible();
});

test("the new project form loads on hover and its frame shows at once", async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const asked: string[] = [];
  await page.context().route(/\/assets\/drawers-[^/]*\.js$/, async (route) => {
    asked.push(route.request().url());
    await held;
    await route.continue();
  });
  await page.goto("/team");
  const trigger = page.getByRole("button", { name: "New project" });
  await expect(trigger).toBeVisible();
  expect(asked).toHaveLength(0);
  await trigger.hover();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await trigger.click();
  const frame = page.getByRole("dialog", { name: "New project" });
  await expect(frame).toContainText("Gets its number when created");
  await expect(page.getByTestId("project-drawer")).toHaveCount(0);
  release();
  await expect(page.getByTestId("project-drawer")).toBeVisible();
});

test("People draws nothing that the join requests would push down", async ({ page }) => {
  await holdApi(page, "/api/tenant/access-requests");
  await page.goto("/admin?section=people");
  await expect(page.locator('[data-slot="skeleton-rows"]')).toContainText("Loading people");
  await expect(page.getByRole("heading", { name: "What each role may do" })).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await releaseApi(page);
  await expect(page.getByRole("heading", { name: "Join requests" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What each role may do" })).toBeVisible();
});

test("AI models draws nothing below a card that is still loading", async ({ page }) => {
  await holdApi(page, "/api/tenant/models");
  await page.goto("/admin?section=models");
  await expect(page.locator('[data-slot="skeleton-rows"]')).toContainText(
    "Loading Parfocal models",
  );
  await expect(page.getByRole("heading", { name: "Your lab's models" })).toHaveCount(0);
  await releaseApi(page);
  await expect(page.getByRole("heading", { name: "Your lab's models" })).toBeVisible();
});

test("the preview of a report template shows its frame at once", async ({ page }) => {
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.context().route(/\/assets\/pdf-overlay-(?!lazy)[^/]*\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/admin?section=templates");
  await page
    .getByRole("button", { name: /^Preview / })
    .first()
    .click();
  await expect(page.getByRole("dialog", { name: "PDF preview" })).toBeVisible();
  release();
});

test("guided review keeps the answers and the steps in the foot of the panel", async ({ page }) => {
  test.setTimeout(60_000);
  const a1 = "00000000-0000-4000-8005-000000000001";
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  await page.getByRole("button", { name: "Got it, start" }).click();
  const foot = page.getByTestId("inspector-objects-foot");
  const answers = foot.getByRole("group", { name: /^Your answer on/ }).getByRole("button");
  await expect(answers).toHaveCount(3);
  for (const answer of await answers.all()) await expectReachable(answer);
  await expectReachable(foot.getByRole("button", { name: /Previous/ }));
  await expectReachable(foot.getByRole("button", { name: /Skip for now/ }));
  await answers.nth(1).click();
  const card = page.getByTestId("stage-review-objects");
  const reasons = card.getByRole("group", { name: "What is wrong" }).getByRole("button");
  await expect(reasons.first()).toBeVisible();
  for (const reason of await reasons.all()) {
    await expect(reason).toBeInViewport({ ratio: 1 });
    await expectReachable(reason);
  }
  await expectReachable(foot.getByRole("button", { name: /Next|Skip for now/ }));
  const retype = card.getByRole("button", { name: "Change the type" });
  await retype.scrollIntoViewIfNeeded();
  await expectReachable(retype);
});
