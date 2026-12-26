import { expect, type Page, test } from "./a11y.ts";

const newTask = "/projects/00000000-0000-4000-8003-000000000007/tasks/new";

const scenes: { scene: string; step: string; sees: string }[] = [
  {
    scene: "slides",
    step: "Slides",
    sees: "12 slides picked, 9 with CAMELYON v1.0 and 3 left out.",
  },
  { scene: "reviewers", step: "Reviewers", sees: "Everyone reviews all" },
  { scene: "find", step: "Reviewers", sees: "Away until 22 Oct" },
  { scene: "check", step: "What to check", sees: "About 55 objects per slide and 3 hours" },
  {
    scene: "decision",
    step: "What to check",
    sees: "5 counts as agree with the AI, 3 and 4 as not sure, and 1 and 2 as disagree.",
  },
  { scene: "how", step: "How it runs", sees: "Display defaults for reviewers" },
  { scene: "locks", step: "How it runs", sees: "Why it is locked" },
  { scene: "send", step: "Send", sees: "Check before you send" },
  { scene: "noresult", step: "Slides", sees: "None of the picked slides has CAMELYON v1.0." },
  { scene: "pastdue", step: "How it runs", sees: "The due date is in the past. Pick a later day." },
  { scene: "away", step: "Reviewers", sees: "Petra Králová is away until 22 Oct." },
  { scene: "retiredtpl", step: "Slides", sees: "The project's default template was retired." },
  { scene: "nobody", step: "Reviewers", sees: "Pick at least one reviewer." },
];

const flow = (page: Page) => page.getByTestId("new-task");

for (const { scene, step, sees } of scenes) {
  test(`the ${scene} scene opens on ${step}`, async ({ page }) => {
    await page.goto(`${newTask}?scene=${scene}`);
    await expect(flow(page).getByRole("heading", { name: "New review task" })).toBeVisible();
    await expect(flow(page).locator('[aria-current="step"]')).toHaveText(new RegExp(step));
    await expect(flow(page).getByText(sees).first()).toBeVisible();
  });
}

test("the sent scene says RT-16 is out and offers Team", async ({ page }) => {
  await page.goto(`${newTask}?scene=sent`);
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await expect(page.getByText("Sent to 2 reviewers on 15 Oct")).toBeVisible();
  await expect(page.getByRole("link", { name: "Track it in Team" })).toHaveAttribute(
    "href",
    "/team?task=00000000-0000-4000-8043-000000000016",
  );
});

test("reloading the sent page shows the created task, and a sent page without one starts over", async ({
  page,
}) => {
  const rt13 = "00000000-0000-4000-8007-000000000013";
  await page.goto(`${newTask}?step=sent&task=${rt13}`);
  await expect(page.getByRole("heading", { name: "RT-13 is out" })).toBeVisible();
  await expect(flow(page).getByText("Certainty re-read · CAMELYON v1.0").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Track it in Team" })).toHaveAttribute(
    "href",
    `/team?task=${rt13}`,
  );

  await page.goto(`${newTask}?step=sent`);
  await expect(flow(page)).toHaveAttribute("data-step", "kind");
  await expect(page.getByRole("heading", { name: /is out$/ })).toHaveCount(0);
});

test("Send puts the created task in the address so a reload keeps it", async ({ page }) => {
  await page.goto(`${newTask}?scene=slides`);
  for (const step of ["Reviewers", "What to check", "How it runs", "Send"]) {
    await flow(page).getByRole("button", { name: "Next" }).click();
    await expect(flow(page).locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  await flow(page).getByRole("button", { name: "Create and notify 2 reviewers" }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await expect(page).toHaveURL(/task=00000000-0000-4000-8043-000000000016/);
});

test("Add slides and Preview open as small modals", async ({ page }) => {
  await page.goto(`${newTask}?scene=slides&modal=addslides`);
  const add = page.getByRole("dialog", { name: "Add slides" });
  await expect(add).toBeVisible();
  await add.getByRole("checkbox", { name: "tumor_088" }).click();
  await add.getByRole("button", { name: "Add 1 slide" }).click();
  await expect(add).toBeHidden();
  await expect(flow(page).getByText("Outside any folder · added")).toBeVisible();

  await page.goto(`${newTask}?scene=check&modal=dpreview`);
  const preview = page.getByRole("dialog", { name: "Preview the question" });
  await expect(preview.getByText("How sure are you that T2 is tumor?")).toBeVisible();
  await preview.getByRole("button", { name: /Probably not/ }).click();
  await expect(preview.getByText("What is wrong")).toBeVisible();
  await preview.getByRole("button", { name: /^Done/ }).click();
  await expect(preview).toBeHidden();
});

test("Next walks every step, Change goes back, and Send creates RT-16", async ({ page }) => {
  await page.goto(`${newTask}?scene=slides`);
  const next = flow(page).getByRole("button", { name: "Next" });
  for (const step of ["Reviewers", "What to check", "How it runs", "Send"]) {
    await next.click();
    await expect(flow(page).locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  await flow(page).getByRole("button", { name: "Change" }).nth(1).click();
  await expect(flow(page).locator('[aria-current="step"]')).toHaveText(/Reviewers/);
  await flow(page).getByRole("button", { name: /Send/ }).click();
  await flow(page).getByRole("button", { name: "Create and notify 2 reviewers" }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Track it in Team" })).toHaveAttribute(
    "href",
    "/team?task=00000000-0000-4000-8043-000000000016",
  );
});

test("a sent task lists each result once, shows its date, and reaches the bell", async ({
  page,
}) => {
  await page.goto(`${newTask}?scene=slides`);
  await expect(
    flow(page).getByRole("radiogroup", { name: "Objects to check" }).getByRole("radio"),
  ).toHaveCount(3);
  for (const step of ["Reviewers", "What to check", "How it runs", "Send"]) {
    await flow(page).getByRole("button", { name: "Next" }).click();
    await expect(flow(page).locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  await flow(page).getByRole("button", { name: "Create and notify 2 reviewers" }).click();
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
  await expect(page.getByText("Sent to 2 reviewers on 15 Oct")).toBeVisible();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const panel = page.getByRole("dialog", { name: "Notifications" });
  await expect(
    panel.getByTestId("notification").filter({ hasText: "RT-16" }).first(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show the sidebar" }).click();
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "My work" })
    .click();
});

test("Send invites a new reviewer by email to the created task", async ({ page }) => {
  await page.goto(`${newTask}?scene=reviewers`);
  const who = flow(page).getByRole("combobox", { name: "Who reviews" });
  await who.fill("nova@lab.example");
  await flow(page).getByText("Invite nova@lab.example by email").click();
  for (const step of ["What to check", "How it runs", "Send"]) {
    await flow(page).getByRole("button", { name: "Next" }).click();
    await expect(flow(page).locator('[aria-current="step"]')).toHaveText(new RegExp(step));
  }
  const invited = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      /\/api\/review-tasks\/00000000-0000-4000-8043-000000000016\/invitations$/.test(request.url()),
  );
  await flow(page).getByRole("button", { name: "Create, notify 2 reviewers and invite 1" }).click();
  expect((await invited).postDataJSON()).toEqual({ email: "nova@lab.example" });
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
});

test("Next on a blocked step keeps the step and focuses the field", async ({ page }) => {
  await page.goto(`${newTask}?scene=nobody`);
  const next = flow(page).getByRole("button", { name: "Next" });
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await next.click({ force: true });
  await expect(flow(page).locator('[aria-current="step"]')).toHaveText(/Reviewers/);
  await expect(flow(page).getByRole("combobox", { name: "Who reviews" })).toBeFocused();
});

const projectId = "00000000-0000-4000-8003-000000000007";

const decisionRows: { row: string; rule: RegExp }[] = [
  { row: "5-point certainty", rule: /counts? as agree with the AI/ },
  { row: "Agree with the AI", rule: /Each answer counts as it reads/ },
  { row: "Yes or no", rule: /matches the AI.s claim counts as agree/ },
  { row: "Pick the class blind", rule: /same class as the AI.s counts as agree/ },
];

test("each decision style shows its Counts as line under the picked row", async ({ page }) => {
  await page.goto(`${newTask}?scene=decision`);
  for (const { row, rule } of decisionRows) {
    await flow(page).getByText(row, { exact: true }).click();
    await expect(flow(page).locator("[data-counts-as-line]")).toHaveCount(1);
    await expect(flow(page).locator("[data-counts-as-line]")).toContainText(rule);
  }
});

test("the project page starts a task on the Kind step", async ({ page }) => {
  await page.goto(`/projects/${projectId}?as=DH`);
  await expect(page.getByTestId("project-page")).toBeVisible();
  await page.locator('a[href$="/tasks/new"]').first().click();
  await expect(flow(page).locator('[aria-current="step"]')).toHaveText(/Kind/);
  await expect(flow(page).getByRole("radio", { name: /^Review AI results/ })).toBeChecked();
});

test("the end of an upload offers a task that starts on the Kind step", async ({ page }) => {
  await page.goto(`/projects/${projectId}/upload?scene=done`);
  await page.getByRole("button", { name: "Create a review task" }).click();
  await expect(flow(page).locator('[aria-current="step"]')).toHaveText(/Kind/);
});

test("an annotate task is created from the Kind step with a preset and blind first switched on", async ({
  page,
}) => {
  await page.goto(`/projects/${projectId}/tasks/new`);
  const body = flow(page);
  const step = body.locator('[aria-current="step"]');
  await body.getByRole("radio", { name: /^Annotate/ }).click();
  await expect(body.getByRole("heading", { name: "New annotate task" })).toBeVisible();
  await body.getByRole("radio", { name: /^Annotate by hand/ }).click();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/Slides/);
  await expect(body.getByText("and 3 annotated by hand.")).toBeVisible();
  await expect(body.getByText("Study template")).toHaveCount(0);
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/Reviewers/);
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/What to check/);
  await expect(body.getByText("has no result set, so there is nothing to check")).toBeVisible();
  await expect(body.getByText(/Roughly .* for each expert/)).toBeVisible();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/How it runs/);
  const blindFirst = body.locator('[data-slot="blind-first-switch"]').getByRole("switch");
  await expect(blindFirst).not.toBeChecked();
  await blindFirst.click();
  await expect(blindFirst).toBeChecked();
  await expect(body.getByText(/stay hidden from colleagues until that expert marks/)).toBeVisible();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/Send/);
  await expect(body.getByText("Annotate by hand")).toBeVisible();
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await body.getByRole("button", { name: /^Create and notify/ }).click();
  const draft: unknown = (await created).postDataJSON();
  expect(draft).toMatchObject({
    kind: "annotate",
    preset: "annotate-by-hand",
    result_sets: [],
    blind_first: true,
    blinded: false,
  });
  await expect(page.getByRole("heading", { name: "RT-16 is out" })).toBeVisible();
});

test("picking another preset fills the check options and the estimate follows", async ({
  page,
}) => {
  await page.goto(`/projects/${projectId}/tasks/new`);
  const body = flow(page);
  const checks = body.getByText(/About \d+ AI objects per slide to check/);
  await body.getByRole("radio", { name: /^Annotate/ }).click();
  await body.getByRole("radio", { name: /^Check a sample/ }).click();
  for (let index = 0; index < 3; index += 1) {
    await body.getByRole("button", { name: "Next" }).click();
  }
  await expect(checks).toBeVisible();
  await body.getByRole("button", { name: /^Kind/ }).first().click();
  await body.getByRole("radio", { name: /^Annotate by hand/ }).click();
  await body
    .getByRole("button", { name: /^What to check/ })
    .first()
    .click();
  await expect(checks).toHaveCount(0);
});

test("the Kind step offers both kinds and a preset only for annotate", async ({ page }) => {
  await page.goto(`/projects/${projectId}/tasks/new`);
  const body = flow(page);
  await expect(body.getByRole("radio", { name: /^Review AI results/ })).toBeVisible();
  await expect(body.getByRole("radio", { name: /^Annotate/ }).first()).toBeVisible();
  await expect(body.getByRole("radio", { name: /^Check a sample/ })).toHaveCount(0);
  await body
    .getByRole("radio", { name: /^Annotate/ })
    .first()
    .click();
  await expect(body.getByRole("heading", { name: "New annotate task" })).toBeVisible();
  for (const name of [
    "Annotate by hand",
    "Check a whole-slide run",
    "Check a sample",
    "Fix AI on selected areas",
    "Mixed",
  ]) {
    await expect(body.getByRole("radio", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  await expect(body.getByRole("radio", { name: /^Check a whole-slide run/ })).toBeChecked();
  await body.getByRole("radio", { name: /^Check a sample/ }).click();
  await expect(body.getByRole("radio", { name: /^Check a sample/ })).toBeChecked();
});

test("the sample size is set on the check step and sent in the created task", async ({ page }) => {
  await page.goto(`/projects/${projectId}/tasks/new`);
  const body = flow(page);
  const step = body.locator('[aria-current="step"]');
  await body
    .getByRole("radio", { name: /^Annotate/ })
    .first()
    .click();
  await body.getByRole("radio", { name: /^Check a sample/ }).click();
  for (let index = 0; index < 3; index += 1) {
    await body.getByRole("button", { name: "Next" }).click();
  }
  await expect(step).toHaveText(/What to check/);
  const size = body.getByLabel("Sample size");
  await expect(size).toHaveValue("200");
  await expect(body.getByText(/random sample of 200 AI cells/)).toBeVisible();
  await expect(body.getByText(/about 50/i)).toHaveCount(0);
  await size.fill("80");
  await expect(body.getByText(/random sample of 80 AI cells/)).toBeVisible();
  await body.getByRole("button", { name: "Next" }).click();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/Send/);
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await body.getByRole("button", { name: /^Create and notify/ }).click();
  const draft: unknown = (await created).postDataJSON();
  expect(draft).toMatchObject({
    kind: "annotate",
    preset: "check-sample",
    check: { scope: [{ kind: "random-cells", count: 80 }] },
  });
});

test("a task created from another template pins it and marks what the template filled", async ({
  page,
}) => {
  await page.goto(`/projects/${projectId}/tasks/new`);
  const body = flow(page);
  const step = body.locator('[aria-current="step"]');
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/Slides/);
  await body.getByRole("combobox", { name: "Study template" }).click();
  await page.getByRole("option", { name: /Detection study/ }).click();
  await body.getByRole("button", { name: "Preview the report" }).click();
  const preview = page.getByRole("dialog");
  await expect(preview.getByRole("img", { name: /Page 1 of the report/ })).toBeVisible();
  await preview.getByRole("button", { name: "Close the preview" }).click();
  await body.getByRole("button", { name: "Next" }).click();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/What to check/);
  const mark = body.locator("[data-from-template]");
  await expect(mark.first()).toHaveAttribute("data-from-template", "kept");
  await expect(mark.first()).toContainText("Filled in by Detection study");
  await body.getByText("Yes or no", { exact: true }).click();
  await expect(body.locator('[data-from-template="changed"]')).toContainText(
    "Changed from Detection study",
  );
  await body.getByRole("button", { name: "Next" }).click();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(step).toHaveText(/Send/);
  await expect(body.getByText("Detection study v1")).toBeVisible();
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await body.getByRole("button", { name: /^Create and notify/ }).click();
  expect((await created).postDataJSON()).toMatchObject({
    study_template_version: 1,
    decision: { style: "yes-no" },
  });
});

test("a review task picks a slide's drawn outlines as its source and sends them", async ({
  page,
}) => {
  await page.goto(`${newTask}?scene=slides`);
  const body = flow(page);
  await body.getByRole("radio", { name: /^Drawn and Smart select outlines/ }).click();
  await expect(body.getByText(/1 with drawn outlines/)).toBeVisible();
  await expect(body.getByText(/no result sets/)).toHaveCount(0);
  const step = body.locator('[aria-current="step"]');
  for (let index = 0; index < 4; index += 1) {
    await body.getByRole("button", { name: "Next" }).click();
  }
  await expect(step).toHaveText(/Send/);
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await body.getByRole("button", { name: /^Create and notify/ }).click();
  const draft = (await created).postDataJSON() as {
    slide_ids: string[];
    drawn_slide_ids: string[];
    result_sets: unknown[];
  };
  expect(draft.result_sets).toEqual([]);
  expect(draft.drawn_slide_ids).toHaveLength(1);
  expect(draft.slide_ids).toEqual(draft.drawn_slide_ids);
});

test("the picked regions of interest and unsure zones are sent with the task", async ({ page }) => {
  await page.goto(`${newTask}?scene=check`);
  const body = flow(page);
  await expect(body.locator('[aria-current="step"]')).toHaveText(/What to check/);
  for (const name of ["Regions of interest", "Unsure zones"]) {
    const box = body.getByRole("checkbox", { name, exact: true });
    if ((await box.getAttribute("aria-checked")) !== "true") await box.click();
  }
  const zones = body.getByRole("combobox", { name: "Unsure zones" });
  await zones.press("Backspace");
  await page.keyboard.press("Escape");
  await body.getByRole("button", { name: "Next" }).click();
  await body.getByRole("button", { name: "Next" }).click();
  await expect(body.getByText(/unsure zones Z1 and Z2, only inside R1/)).toBeVisible();
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await body.getByRole("button", { name: /^Create and notify/ }).click();
  const draft: unknown = (await created).postDataJSON();
  expect(draft).toMatchObject({
    extra_scopes: expect.arrayContaining([{ kind: "unsure-zones", zones: [1, 2] }]),
    only_inside: [expect.any(String), expect.any(String), expect.any(String), expect.any(String)],
  });
});

test("a locked slide light is set in the form and sent with the task", async ({ page }) => {
  await page.goto(`${newTask}?scene=how`);
  const body = flow(page);
  await expect(body.locator('[aria-current="step"]')).toHaveText(/How it runs/);
  const fold = body.getByRole("button", { name: /Display defaults for reviewers/ });
  if ((await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
  await expect(body.getByText("Each reviewer sets their own")).toBeVisible();
  await body.getByRole("button", { name: "Lock slide light" }).click();
  const contrast = body.getByRole("slider", { name: "Contrast" });
  await contrast.focus();
  await contrast.press("ArrowRight");
  await contrast.press("ArrowRight");
  await body.getByLabel("Why it is locked").fill("Everyone sees the same slide");
  await body.getByRole("button", { name: "Next" }).click();
  const created = page.waitForRequest(
    (request) => request.method() === "POST" && /\/review-tasks$/.test(request.url()),
  );
  await body.getByRole("button", { name: /^Create and notify/ }).click();
  expect((await created).postDataJSON()).toMatchObject({
    display: {
      slide_look: { brightness: 100, contrast: 110, reason: "Everyone sees the same slide" },
    },
  });
});
