import type { Response } from "@playwright/test";
import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8002-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";

test.use({ viewport: { width: 1440, height: 900 } });
test.describe.configure({ timeout: 120_000 });

const onA1 = `/api/review-tasks/${rt14}/slides/${a1}`;

const panelOf = (page: Page) => page.getByTestId("stage-review-objects");
const listed = (page: Page) => page.getByTestId("object-row");

type Told = { url: string; found: string[] };

const telling = new Set(["ai_class_id", "ai_score", "class_index", "score", "probabilities"]);

function claimsIn(node: unknown, at = ""): string[] {
  if (Array.isArray(node)) return node.flatMap((item) => claimsIn(item, at));
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => {
    const here = `${at}.${key}`;
    if (telling.has(key) && value !== null) return [here];
    if (key === "class_name" && "object" in node && value) return [here];
    if (key === "class_counts" && Array.isArray(value) && value.length > 0) return [here];
    if (key === "object_count" && "source_name" in node) return [here];
    if (key === "value" && (value === "agree" || value === "disagree")) return [here];
    return claimsIn(value, here);
  });
}

function classesInCells(body: Buffer): string[] {
  const length = body.readUInt32LE(4);
  const head = JSON.parse(body.subarray(8, 8 + length).toString()) as {
    fields: { name: string; offset: number; length: number }[];
  };
  return head.fields.flatMap(({ name, offset, length: count }) => {
    const bytes = [...body.subarray(8 + length + offset, 8 + length + offset + count)];
    const blank = name === "class" ? 255 : 0;
    const read = ["class", "score", "probs"].includes(name);
    return read && bytes.some((value) => value !== blank) ? [`cells.${name}`] : [];
  });
}

const aboutTheSlide = (url: string) =>
  /\/api\/(review-tasks\/[^/]+\/slides|result-sets|slides|ai-runs|me\/home)/.test(url);

async function claimsTold(response: Response): Promise<Told | null> {
  const url = new URL(response.url()).pathname;
  if (!aboutTheSlide(url) || !response.ok()) return null;
  const kind = response.headers()["content-type"] ?? "";
  if (/cell-(chunk|summary)/.test(kind)) {
    return { url, found: classesInCells(await response.body()) };
  }
  if (!kind.includes("json")) return null;
  return { url, found: claimsIn(await response.json()) };
}

function listenTo(page: Page) {
  let reads: Promise<Told | null>[] = [];
  page.on("response", (response) => reads.push(claimsTold(response).catch(() => null)));
  return async () => {
    const heard = (await Promise.all(reads)).filter((item) => item !== null);
    reads = [];
    return heard;
  };
}

async function answerTheSlide(page: Page, key: string) {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided`);
  const panel = panelOf(page);
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
  await page.getByRole("button", { name: "Got it, start" }).click();
  const ready = page.getByTestId("guided-ready-card");
  for (let step = 0; step < 60; step += 1) {
    if (await ready.isVisible()) break;
    const at = (await panel.getAttribute("data-current")) ?? "";
    await page.keyboard.press(step === 0 ? key : "u");
    await expect
      .poll(async () => ((await ready.isVisible()) ? "" : panel.getAttribute("data-current")))
      .not.toBe(at);
  }
  await expect(page.getByTestId("top-submit")).toBeEnabled({ timeout: 15_000 });
}

for (const style of ["blind", "yes-no"]) {
  test(`no answer of the API names the claim before the submit in a ${style} task`, async ({
    page,
  }) => {
    await page.addInitScript(
      (given) => sessionStorage.setItem("fake-decision-style", given),
      style,
    );
    const heard = listenTo(page);
    await page.goto(`/projects/${p07}/slides/${a1}`);
    await expect(page.getByTestId("live-stage").or(page.locator("canvas").first())).toBeVisible({
      timeout: 30_000,
    });
    await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=review&object=T5`);
    await expect(panelOf(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
    await expect(
      page.getByText(style === "blind" ? "What is T5?" : "Is this tumor?"),
    ).toBeVisible();
    await page.keyboard.press(style === "blind" ? "1" : "y");
    const row = listed(page).and(page.locator('[data-object="T5"]'));
    await expect(row).toHaveAttribute("data-decision", "answered");
    await expect(row).toContainText("answered");
    const inspector = page.getByTestId("stage-inspector");
    await expect(inspector.getByRole("button", { name: /^Answered \d+$/ })).toBeVisible();
    await expect(inspector.getByRole("button", { name: /^(Agree|Disagree) \d+$/ })).toHaveCount(0);
    await answerTheSlide(page, style === "blind" ? "1" : "y");
    await page.waitForLoadState("networkidle");
    const before = await heard();
    expect(before.some((item) => item.url.endsWith("/objects"))).toBe(true);
    expect(before.some((item) => item.url.endsWith("/decisions/T5"))).toBe(true);
    expect(before.filter((item) => item.found.length > 0)).toEqual([]);

    await page.getByTestId("top-submit").click();
    await expect(page.locator('[data-slot="submit-dialog-counts"]')).toContainText(
      /checked: \d+ answered, \d+ not sure/,
    );
    await page.getByTestId("submit-dialog").getByRole("radio", { name: "2" }).click();
    await page.getByTestId("dialog-submit").click();
    await expect(page).not.toHaveURL(new RegExp(`/slides/${a1}`));
    await expect(panelOf(page)).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/slides/${a1}`));
    const told: string[] = [];
    await expect
      .poll(async () => {
        const answers = (await heard()).filter((item) => item.found.length > 0);
        told.push(...answers.map((item) => item.url));
        return ["objects", "decisions"].filter((name) => told.includes(`${onA1}/${name}`));
      })
      .toHaveLength(2);
    expect(told.filter((url) => url.includes("/review-tasks/") && !url.includes(a1))).toEqual([]);
    await page.getByRole("radio", { name: "Review", exact: true }).click();
    await expect(row).toHaveAttribute("data-decision", /^(agree|disagree|unsure)$/);
    await expect(row).toContainText("Tumor");
    await expect(inspector.getByRole("button", { name: /^Answered \d+$/ })).toHaveCount(0);
    await expect(inspector.getByRole("button", { name: /^(Agree|Disagree) \d+$/ })).toHaveCount(2);
  });
}
