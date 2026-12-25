import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const p03 = "00000000-0000-4000-8003-000000000003";
const a1 = "00000000-0000-4000-8005-000000000001";
const tumor044 = "00000000-0000-4000-8005-000000000005";
const rt14 = "00000000-0000-4000-8007-000000000014";
const annotateTask = "00000000-0000-4000-8007-000000000021";

test.use({ viewport: { width: 1440, height: 900 } });

async function ready(page: Page) {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 20_000 });
  return stage;
}

async function panelOf(page: Page) {
  const inspector = page.getByTestId("stage-inspector");
  await expect(inspector).toBeVisible();
  const tabs = await inspector
    .getByRole("tab")
    .evaluateAll((all) => all.map((tab) => (tab.textContent ?? "").replace(/\d+$/, "").trim()));
  return { tabs, first: await inspector.getAttribute("data-tab") };
}

async function firstSlideOf(page: Page, projectId: string, persona: string) {
  await page.goto(`/projects/${projectId}?as=${persona}`);
  const href = (await page.getByTestId("slide-link").first().getAttribute("href")) ?? "";
  return href.split("/slides/")[1]?.split("?")[0] ?? "";
}

const rows = [
  {
    name: "no task, project owner",
    url: `/projects/${p07}/slides/${a1}`,
    workspace: "look",
    tabs: ["Objects", "Display", "Comments"],
    first: "objects",
    switch: ["Look", "Annotate"],
    checked: "Look",
  },
  {
    name: "no task, Annotate chosen",
    url: `/projects/${p07}/slides/${a1}?mode=annotate`,
    workspace: "annotate",
    tabs: ["Objects", "Display", "Comments"],
    first: "display",
    switch: ["Look", "Annotate"],
    checked: "Annotate",
  },
  {
    name: "no task, Look",
    url: `/projects/${p07}/slides/${a1}?mode=look`,
    workspace: "look",
    tabs: ["Objects", "Display", "Comments"],
    first: "objects",
    switch: ["Look", "Annotate"],
    checked: "Look",
  },
  {
    name: "review task, assigned reviewer",
    url: `/projects/${p07}/slides/${a1}?task=${rt14}`,
    workspace: "look",
    tabs: ["Objects", "Display", "Comments"],
    first: "objects",
    switch: ["Guided", "Review", "Annotate"],
    checked: "Review",
  },
  {
    name: "review task, guided",
    url: `/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`,
    workspace: "look",
    tabs: ["Review", "Comments", "Display"],
    first: "objects",
    switch: ["Guided", "Review", "Annotate"],
    checked: "Guided",
  },
  {
    name: "review task, cell typing",
    url: `/projects/${p07}/slides/${a1}?task=${rt14}&mode=cells`,
    workspace: "look",
    tabs: ["Objects", "Display", "Comments"],
    first: "objects",
    switch: ["Guided", "Review", "Annotate"],
    checked: "Review",
  },
  {
    name: "review task, annotate",
    url: `/projects/${p07}/slides/${a1}?task=${rt14}&mode=annotate`,
    workspace: "annotate",
    tabs: ["Objects", "Display", "Comments"],
    first: "display",
    switch: ["Guided", "Review", "Annotate"],
    checked: "Annotate",
  },
  {
    name: "review task, not assigned",
    url: `/projects/${p07}/slides/${a1}?task=${rt14}&tab=opinion&as=DH`,
    workspace: "look",
    tabs: ["Objects", "Display", "Comments"],
    first: "objects",
    switch: [],
    checked: "",
  },
  {
    name: "annotate task, assigned expert",
    url: `/projects/${p07}/slides/${tumor044}?task=${annotateTask}&mode=review`,
    workspace: "annotate",
    tabs: ["Objects", "Display", "Comments"],
    first: "objects",
    switch: [],
    checked: "",
  },
] as const;

for (const row of rows) {
  test(`the tabs and the first tab follow the task: ${row.name}`, async ({ page }) => {
    await page.goto(row.url);
    const stage = await ready(page);
    await expect(stage).toHaveAttribute("data-workspace", row.workspace);
    await expect
      .poll(async () => (await panelOf(page)).tabs, { timeout: 15_000 })
      .toEqual([...row.tabs]);
    expect((await panelOf(page)).first).toBe(row.first);
    const choices = page.getByTestId("mode-switch").getByRole("radio");
    if (row.switch.length === 0) {
      await expect(page.getByTestId("mode-switch")).toHaveCount(0);
      return;
    }
    await expect(choices).toHaveText([...row.switch]);
    await expect(choices.filter({ hasText: row.checked })).toBeChecked();
  });
}

function sortedAddress(address: string) {
  const url = new URL(address, "http://localhost");
  const pairs = [...url.searchParams].map(([key, value]) => `${key}=${value}`).sort();
  return `${url.pathname}?${pairs.join("&")}`;
}

const oldAddresses = [
  {
    name: "the live route with the old Full viewer value",
    old: `/projects/${p07}/slides/${a1}/live?task=${rt14}&workspace=review&tab=comments`,
    now: `/projects/${p07}/slides/${a1}?task=${rt14}&tab=comments&mode=review`,
    workspace: "look",
  },
  {
    name: "the live route with no task",
    old: `/projects/${p07}/slides/${a1}/live?workspace=review`,
    now: `/projects/${p07}/slides/${a1}?mode=look`,
    workspace: "look",
  },
  {
    name: "the annotate route",
    old: `/projects/${p07}/slides/${a1}/annotate?task=${rt14}&tool=smart`,
    now: `/projects/${p07}/slides/${a1}?task=${rt14}&tool=smart&mode=annotate`,
    workspace: "annotate",
  },
  {
    name: "the annotate task route",
    old: `/projects/${p07}/slides/${tumor044}/annotate-task?task=${annotateTask}&tab=objects`,
    now: `/projects/${p07}/slides/${tumor044}?task=${annotateTask}&tab=objects&mode=annotate`,
    workspace: "annotate",
  },
  {
    name: "the main route with the old workspace value",
    old: `/projects/${p07}/slides/${a1}?task=${rt14}&workspace=annotate`,
    now: `/projects/${p07}/slides/${a1}?task=${rt14}&mode=annotate`,
    workspace: "annotate",
  },
  {
    name: "the guided route",
    old: `/tasks/${rt14}/guided?slide=${a1}&object=T2&x=0.5&y=0.5&z=2&tab=review`,
    now: `/projects/${p07}/slides/${a1}?object=T2&x=0.5&y=0.5&z=2&tab=objects&task=${rt14}&mode=guided`,
    workspace: "look",
  },
  {
    name: "the cells route",
    old: `/tasks/${rt14}/cells?slide=${a1}`,
    now: `/projects/${p07}/slides/${a1}?task=${rt14}&mode=cells`,
    workspace: "look",
  },
] as const;

for (const row of oldAddresses) {
  test(`an old address lands on the one slide route with its parameters: ${row.name}`, async ({
    page,
  }) => {
    await page.goto(row.old);
    await expect.poll(() => sortedAddress(page.url())).toBe(sortedAddress(row.now));
    const stage = await ready(page);
    await expect(stage).toHaveAttribute("data-workspace", row.workspace);
  });
}
test("a project viewer opens a slide look only and is never offered Annotate", async ({ page }) => {
  const slide = await firstSlideOf(page, p03, "JR");
  expect(slide).not.toBe("");
  await page.goto(`/projects/${p03}/slides/${slide}?mode=annotate&as=JR`);
  const stage = await ready(page);
  await expect(stage).toHaveAttribute("data-workspace", "look");
  await expect(stage).toHaveAttribute("data-access", "read-only", { timeout: 15_000 });
  await expect(page.getByTestId("mode-switch")).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Annotate" })).toHaveCount(0);
  const tools = page.locator("button[data-tool]");
  expect(await tools.evaluateAll((all) => all.map((tool) => tool.dataset["tool"]))).toEqual([
    "select",
    "hand",
    "ruler",
  ]);
  const panel = await panelOf(page);
  expect(panel.tabs).not.toContain("Opinion");
  expect(panel.tabs).toContain(panel.first === "display" ? "Display" : "Objects");
});

async function landsInLook(page: Page, slideId: string) {
  await expect(page).toHaveURL(new RegExp(`/projects/${p07}/slides/${slideId}(\\?|$)`));
  expect(page.url()).not.toContain("workspace=");
  expect(page.url()).not.toContain("/live");
  const stage = await ready(page);
  await expect(stage).toHaveAttribute("data-workspace", "look");
  expect((await panelOf(page)).first).toBe("display");
}

const a3 = "00000000-0000-4000-8005-000000000003";

test("one slide lands in Look from the project row, search and My work", async ({ page }) => {
  await page.goto(`/projects/${p07}`);
  await page.locator(`[data-testid=slide-link][href$="${a3}"]`).click();
  await landsInLook(page, a3);
  await expect(page.getByTestId("viewer-back")).toHaveText("Project");
  await expect(page.getByTestId("viewer-back")).toHaveAttribute(
    "href",
    `/projects/${p07}?tab=slides`,
  );

  await page.goto("/search");
  await page.getByRole("textbox", { name: "Search everything" }).fill("S26-04812 A3");
  await page
    .getByRole("button", { name: /^S26-04812 A3/ })
    .first()
    .click();
  await landsInLook(page, a3);
  await expect(page.getByTestId("viewer-back")).toHaveText("Search");

  await page.goto("/my-work?tab=all");
  const mine = page.locator(`[data-testid=slide-link][href$="${a3}"]`);
  await expect(mine).toHaveAttribute("href", `/projects/${p07}/slides/${a3}`);
  await mine.dblclick();
  await landsInLook(page, a3);
  await expect(page.getByTestId("viewer-back")).toHaveText("My work");
  await page.getByTestId("viewer-back").click();
  await expect(page).toHaveURL(/\/my-work\?tab=all(&|$)/);
});

test("a double click opens the slide that was pressed first", async ({ page }) => {
  await page.goto("/my-work?tab=all");
  const rows = page.locator("tbody tr[data-index]");
  await expect(rows.first()).toBeVisible();
  for (const [index, cell] of [
    [0, "first"],
    [1, "last"],
    [2, "first"],
  ] as const) {
    await page.goto("/my-work?tab=all");
    const row = rows.nth(index);
    const href = await row.getByTestId("slide-link").getAttribute("href");
    const cells = row.getByRole("cell");
    await (cell === "first" ? cells.first() : cells.last()).dblclick();
    await expect(page).toHaveURL((url) => url.pathname === href?.split("?")[0]);
  }
});

test("the report and the task Slides link open the task slide in the same Review mode", async ({
  page,
}) => {
  await page.goto(`/tasks/${rt14}/evaluation?scene=report`);
  const report = page.getByTestId("report-viewer-link").first();
  await expect(report).not.toHaveAttribute("href", /workspace=/);
  await report.click();
  await expect(page).toHaveURL(new RegExp(`task=${rt14}`));
  const fromReport = await ready(page);
  await expect(fromReport).toHaveAttribute("data-workspace", "look");
  expect((await panelOf(page)).first).toBe("objects");

  await page.goto(`/projects/${p07}?tab=tasks`);
  await page.getByTestId("task-row").first().getByTestId("task-row-menu").click();
  const slides = page.getByTestId("task-slides");
  await expect(slides).not.toHaveAttribute("href", /workspace=/);
  await slides.click();
  await expect(page).toHaveURL(/\/slides\/[^?]+\?.*task=/);
  await expect(await ready(page)).toHaveAttribute("data-workspace", "look");
  expect((await panelOf(page)).first).toBe("objects");
});

for (const [name, search, armed] of [
  ["Review with the rail", "mode=review", true],
  ["Guided, where the rail is hidden", "mode=guided", false],
  ["Focus, where the rail is hidden", "mode=review&layout=focus", false],
  ["Annotate in Focus", "mode=annotate&layout=focus", false],
] as const) {
  test(`tool keys ${armed ? "arm a tool" : "do nothing"} in ${name}`, async ({ page }) => {
    await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&${search}`);
    const stage = await ready(page);
    await page.keyboard.press("l");
    if (armed) await expect(stage).toHaveAttribute("data-tool", "ruler");
    else {
      await page.keyboard.press("c");
      await expect(stage).not.toHaveAttribute("data-tool", /^(ruler|comment)$/);
    }
  });
}
