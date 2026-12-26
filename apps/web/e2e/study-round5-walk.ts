import { expect, type Locator, type Page, test } from "@playwright/test";
import { round5Tasks } from "../src/study/study-model.ts";
import { chooseFromFolderMenu } from "./row-menus.ts";

export type WalkPlaces = {
  code: string;
  reviewSlideLink: (page: Page) => Locator;
  secondSlide: RegExp;
  studyFolder: string;
};

const seqQuestion = "Overall, how difficult or easy was this task to complete?";

export const presetRun = (page: Page, code: string) =>
  page.addInitScript((participant) => {
    if (window.sessionStorage.getItem("parfocal.study.run") === null) {
      window.sessionStorage.setItem(
        "parfocal.study.run",
        JSON.stringify({ code: participant, phase: "consent", index: 0, finalStep: 0 }),
      );
    }
  }, code);

export async function startTask(page: Page, index: number) {
  const task = round5Tasks[index];
  await expect(page.getByTestId("study-goal-big")).toHaveText(task?.instruction ?? "", {
    timeout: 15_000,
  });
  const start = page.getByRole("button", { name: "Start task", exact: true });
  await expect(start).toBeEnabled({ timeout: 15_000 });
  await start.click();
  await expect(page.getByTestId("study-goal")).toHaveText(task?.instruction ?? "");
}

const stageReady = (page: Page) =>
  expect(page.getByTestId("slide-stage").first()).toHaveAttribute("data-state", "ready", {
    timeout: 45_000,
  });

export async function finish(page: Page) {
  await expect(page.getByTestId("study-task-done")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("study-review-head")).toHaveText("Task complete", {
    timeout: 15_000,
  });
  await expect(page.getByRole("heading", { name: seqQuestion })).toBeVisible({ timeout: 15_000 });
  await page
    .getByRole("radiogroup", { name: seqQuestion })
    .getByRole("radio", { name: "5" })
    .click();
  await page.getByRole("button", { name: /^(Next task|Continue)$/ }).click();
}

const picker = (page: Page) => page.getByTestId("slide-picker");
const card = (page: Page) => page.getByTestId("object-foot");
const acceptableQuestion = "Is the AI result acceptable for this slide?";

async function submitInDialog(page: Page) {
  const submit = page.getByTestId("top-submit");
  await expect(submit).toBeEnabled({ timeout: 15_000 });
  await submit.click();
  const dialog = page.getByTestId("submit-dialog");
  const done = page.getByTestId("study-task-done");
  await expect(dialog.or(done).first()).toBeVisible({ timeout: 15_000 });
  if (!(await dialog.isVisible())) return;
  const asked = dialog.getByRole("radiogroup", { name: acceptableQuestion });
  if ((await asked.count()) > 0) await asked.getByRole("radio", { name: "4" }).click();
  const confirm = dialog.getByTestId("dialog-submit");
  await expect(confirm).toBeEnabled();
  await confirm.click();
}

const corners = [
  [520, 250],
  [700, 270],
  [680, 420],
  [540, 400],
] as const;

const zoneRows = (page: Page) => page.locator('[data-slot="findings-zones"] li');

async function openPlace(page: Page, which: "first" | "open") {
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Objects" }).click();
  const rows = zoneRows(page);
  await expect(rows.first()).toBeVisible();
  const row = which === "first" ? rows.first() : rows.filter({ hasNotText: / 0 open$/ }).first();
  await row.getByRole("button").first().click();
  await expect(card(page)).toHaveAttribute("data-object", /\S/);
}

const typeBar = (page: Page) => page.getByTestId("cell-type-bar");

async function answerPlaceCell(page: Page, type: RegExp, close = true) {
  await openPlace(page, "open");
  await typeBar(page).getByRole("button", { name: type }).click();
  if (close) await card(page).getByRole("button", { name: "Close" }).click();
}

const objectsPanel = (page: Page) => page.getByTestId("stage-review-objects");

async function stillOnTask(page: Page, ms: number) {
  await page.waitForTimeout(ms);
  await expect(page.getByTestId("study-goal")).toBeVisible();
}

const steps: ((page: Page, places: WalkPlaces) => Promise<void>)[] = [
  async (page, places) => {
    await places.reviewSlideLink(page).first().click();
    await finish(page);
  },
  async (page) => {
    await stageReady(page);
    await openPlace(page, "first");
    await finish(page);
  },
  async (page) => {
    await stageReady(page);
    await answerPlaceCell(page, /Immune/);
    for (let answered = 1; answered < 4; answered += 1) {
      await answerPlaceCell(page, /Agree/, answered < 3);
    }
    await finish(page);
  },
  async (page) => {
    await stageReady(page);
    await expect(objectsPanel(page)).toHaveAttribute("data-retyped-immune", /[1-9]/);
    await stillOnTask(page, 2_000);
    await answerPlaceCell(page, /Immune/, false);
    await finish(page);
  },
  async (page) => {
    await stageReady(page);
    await expect(page.getByTestId("stage-minimap")).toBeVisible();
    const stage = page.getByTestId("slide-stage").first();
    const box = (await stage.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let tick = 0; tick < 5; tick += 1) {
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(300);
    }
    await expect(page.getByTestId("study-task-bar")).toHaveAttribute("data-check", /close-up/);
    await stillOnTask(page, 500);
    await page.keyboard.down("z");
    await expect(page.getByTestId("viewed-peek")).toBeVisible();
    await page.waitForTimeout(1_000);
    await page.keyboard.up("z");
    await finish(page);
  },
  async (page, places) => {
    await stageReady(page);
    await picker(page).click();
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await page
      .getByRole("listbox", { name: "Slide for the right side" })
      .getByRole("option", { name: places.secondSlide })
      .first()
      .click();
    await finish(page);
  },
  async (page, places) => {
    await page
      .getByTestId("folder-group")
      .filter({ hasText: places.studyFolder })
      .first()
      .waitFor();
    await chooseFromFolderMenu(
      page.getByTestId("folder-group").filter({ hasText: places.studyFolder }).first(),
      "Upload slides",
    );
    await finish(page);
  },
  async (page) => {
    await stageReady(page);
    await submitInDialog(page);
    await finish(page);
  },
  async (page) => {
    const decide = page.getByRole("complementary", { name: "Decide" });
    await page.getByRole("button", { name: /^T\d/ }).last().click();
    await decide.getByRole("button", { name: /Disagree/ }).click();
    await finish(page);
  },
  async (page) => {
    const stage = page.getByTestId("slide-stage").first();
    await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 45_000 });
    const box = (await stage.boundingBox()) ?? { x: 0, y: 0 };
    await page.keyboard.press("p");
    for (const [x, y] of corners) await page.mouse.click(box.x + x, box.y + y);
    await page.mouse.click(box.x + corners[0][0] + 2, box.y + corners[0][1] + 1);
    await finish(page);
  },
];

export async function walkRound5(
  page: Page,
  places: WalkPlaces,
  upTo = round5Tasks.length,
  from = 0,
) {
  await page.goto("/study");
  await expect(page.getByTestId("study-code")).toHaveText(places.code);
  await page.getByRole("button", { name: "I agree and start" }).click();
  if (from > 0) {
    await page.evaluate((index) => {
      const key = "parfocal.study.run";
      const run = JSON.parse(window.sessionStorage.getItem(key) ?? "{}") as object;
      window.sessionStorage.setItem(key, JSON.stringify({ ...run, index }));
    }, from);
    await page.reload();
  }
  for (const [offset, task] of round5Tasks.slice(from, upTo).entries()) {
    const index = from + offset;
    const step = steps[index];
    if (step === undefined) throw new Error(`no walk step for ${task.id}`);
    await test.step(task.id, async () => {
      await startTask(page, index);
      await step(page, places);
    });
  }
  if (upTo < round5Tasks.length) return;
  await expect(
    page.getByText("I think that I would like to use this system frequently."),
  ).toBeVisible();
}

export async function answerLastQuestions(page: Page) {
  const groups = page.getByTestId("study-sus").getByRole("radiogroup");
  await expect(groups.first()).toBeVisible({ timeout: 15_000 });
  for (let index = 0; index < (await groups.count()); index += 1) {
    await groups.nth(index).getByRole("radio", { name: "3" }).click();
  }
  const finish = page.getByRole("button", { name: "Finish" });
  while (!(await finish.isVisible())) {
    await page.getByRole("button", { name: "Next" }).click();
  }
  await finish.click();
  await expect(page.getByRole("heading", { name: "Thank you!" })).toBeVisible();
}
