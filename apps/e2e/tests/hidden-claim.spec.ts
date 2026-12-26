import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { guided, joined, newReviewer, projectWithSlide } from "./path-steps.ts";
import { box, openRegion, regionReview } from "./region-steps.ts";
import { call, deleteZitadelUser } from "./support.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const telling = new Set(["ai_class_id", "ai_score", "class_index", "score", "probabilities"]);

function claimsIn(node: unknown, at = ""): string[] {
  if (Array.isArray(node)) return node.flatMap((item) => claimsIn(item, at));
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, value]) => {
    const named = key === "class_name" && "object" in node && Boolean(value);
    if (named || (telling.has(key) && value !== null)) return [`${at}.${key}`];
    return claimsIn(value, `${at}.${key}`);
  });
}

function listenTo(page: Page) {
  const heard: Promise<{ url: string; found: string[] }>[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url()).pathname;
    if (!url.startsWith("/api/") || !response.ok()) return;
    if (!(response.headers()["content-type"] ?? "").includes("json")) return;
    heard.push(
      response.json().then(
        (body: unknown) => ({ url, found: claimsIn(body) }),
        () => ({ url, found: [] }),
      ),
    );
  });
  return () => Promise.all(heard);
}

test("a reviewer of a blind task learns the AI's class only after submitting the slide", async ({
  page,
  browser,
  researcher,
}) => {
  test.setTimeout(240_000);
  const { projectId, slideId } = await projectWithSlide(page, "Blind class");
  const classes = await call(page, "PUT", `/api/projects/${projectId}/classes`, {
    classes: [
      { key: 1, name: "Tumor", colour: "#f87171" },
      { key: 2, name: "Stroma", colour: "#6ee7b7" },
    ],
  });
  expect(classes.status, JSON.stringify(classes.json)).toBe(200);
  const person = await newReviewer("blind");
  const reviewer = await joined(browser, researcher, projectId, person.email, person.secret);
  try {
    const taskId = await regionReview(
      page,
      projectId,
      slideId,
      [reviewer.me],
      [box(60, 60, 260, 260), box(400, 60, 600, 260)],
      { decision: { style: "blind" } },
    );
    const objects = `/api/review-tasks/${taskId}/slides/${slideId}/objects`;
    const heard = listenTo(reviewer.page);
    await reviewer.page.goto(`/projects/${projectId}/slides/${slideId}`);
    await expect(reviewer.page.locator("canvas").first()).toBeVisible({ timeout: 60_000 });
    const path = `/projects/${projectId}/slides/${slideId}?task=${taskId}&mode=guided`;
    await openRegion(reviewer.page, path, "T1");
    await expect(reviewer.page.getByText("What is T1?")).toBeVisible();
    const start = reviewer.page.getByRole("button", { name: "Got it, start" });
    if (await start.isVisible()) await start.click();
    await reviewer.page.keyboard.press("1");
    await expect(guided(reviewer.page)).toHaveAttribute("data-current", "T2");
    await reviewer.page.keyboard.press("2");
    await expect(reviewer.page.getByTestId("top-submit")).toBeEnabled({ timeout: 15_000 });
    const before = await heard();
    expect(before.some((item) => item.url === objects)).toBe(true);
    expect(before.some((item) => item.url.endsWith("/decisions/T1"))).toBe(true);
    expect(before.filter((item) => item.found.length > 0)).toEqual([]);

    await reviewer.page.getByTestId("top-submit").click();
    const dialog = reviewer.page.getByTestId("submit-dialog");
    await dialog.getByRole("radio", { name: "2" }).click();
    await dialog.getByTestId("dialog-submit").click();
    await expect
      .poll(async () => claimsIn((await call(reviewer.page, "GET", objects)).json))
      .toEqual(expect.arrayContaining([".objects.class_name", ".objects.score"]));
  } finally {
    await reviewer.context.close();
    await deleteZitadelUser(person.userId);
  }
});
