import type { ReviewEditVersion } from "@parfocal/api-client";
import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const a1 = "00000000-0000-4000-8005-000000000001";
const me = "me";
const other = "00000000-0000-4000-8001-0000000000ff";

const square = (size: number) => ({
  type: "Polygon",
  coordinates: [
    [
      [700, 500],
      [700 + size, 500],
      [700 + size, 500 + size],
      [700, 500 + size],
      [700, 500],
    ],
  ],
});

const step = (given: Partial<ReviewEditVersion>): ReviewEditVersion => ({
  object: "T5",
  change: "edited",
  class_id: null,
  class_name: null,
  geometry: null,
  deleted: false,
  related: [],
  reviewer_id: me,
  changed_at: null,
  ...given,
});

const original = step({
  change: "ai-original",
  class_name: "Tumor",
  geometry: square(40),
  reviewer_id: null,
});

const at = (minute: number) => `2026-12-26T19:${String(minute).padStart(2, "0")}:00Z`;

test.use({ viewport: { width: 1440, height: 900 } });

async function openWith(page: Page, versions: ReviewEditVersion[], blinded = true) {
  await page.addInitScript(
    ({ list, mine, blind }) => {
      const real = window.fetch.bind(window);
      let meId = "";
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const path = new URL(url, window.location.href).pathname;
        const answer = (body: unknown) =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        if (path.endsWith("/history")) {
          if (meId === "") {
            const reply = await real("/api/me");
            meId = ((await reply.json()) as { user_id: string }).user_id;
          }
          return answer(
            list.map((item) => (item.reviewer_id === mine ? { ...item, reviewer_id: meId } : item)),
          );
        }
        const response = await real(input, init);
        if (!/\/review-tasks\/[^/]+$/.test(path) || !response.ok) return response;
        return answer({ ...((await response.json()) as object), blinded: blind });
      };
    },
    { list: versions, mine: me, blind: blinded },
  );
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=guided&object=T5`);
  const panel = page.getByTestId("stage-review-objects");
  await expect(panel).toHaveAttribute("data-ready", "true", { timeout: 25_000 });
  const start = page.getByRole("button", { name: "Got it, start" });
  if (await start.isVisible()) await start.click();
  await expect(panel).toHaveAttribute("data-current", "T5");
  return panel.getByTestId("object-edit-history");
}

const rows = (page: Page) => page.locator('[data-testid="object-edit-history"] > li');

test("eight changes in a row are one line that opens, and a line shows its outline on the slide", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const edits = Array.from({ length: 8 }, (_, index) =>
    step({ geometry: square(44 + index * 4), changed_at: at(52) }),
  );
  const history = await openWith(page, [original, ...edits]);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).last()).toHaveAttribute("data-change", "ai-original");
  const group = history.getByRole("button", { name: /Outline changed 8 times/ });
  await expect(group).toContainText(/Area .+ to .+/);
  await expect(group).toContainText("26 Dec 20:52");
  await expect(group).toContainText("You");
  await expect(history.getByText("T5", { exact: true })).toHaveCount(0);

  const past = page.getByTestId("past-outline");
  await expect(past).toHaveCount(0);
  await group.hover();
  await expect(past).toBeVisible();
  const newest = await past.locator("path").first().getAttribute("d");
  await page.mouse.move(400, 400);
  await expect(past).toHaveCount(0);

  await group.focus();
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(group).toHaveAttribute("aria-expanded", "true");
  const inside = history.getByRole("list", { name: "Outline changed 8 times" });
  await expect(inside.getByRole("listitem")).toHaveCount(8);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(past.locator("path").first()).not.toHaveAttribute("d", newest ?? "");
  await page.keyboard.press("Enter");
  await expect(inside.getByRole("button", { pressed: true })).toHaveCount(1);
  await page.mouse.click(400, 860);
  await expect(past).toBeVisible();
  await group.click();
  await expect(inside).toBeHidden();
  await expect(rows(page)).toHaveCount(2);
});

test("a type change, a split and a delete each say what changed", async ({ page }) => {
  test.setTimeout(60_000);
  const history = await openWith(page, [
    original,
    step({ geometry: square(60), changed_at: at(1) }),
    step({ geometry: square(60), class_name: "Stroma", class_id: other, changed_at: at(2) }),
    step({
      geometry: square(60),
      class_name: "Stroma",
      class_id: other,
      deleted: true,
      changed_at: at(3),
    }),
    step({ change: "cleared", changed_at: at(4) }),
    step({ change: "split", related: ["T5a", "T5b"], changed_at: at(5) }),
    step({
      object: "T5a",
      change: "part",
      related: ["T5"],
      geometry: square(30),
      changed_at: at(5),
    }),
  ]);
  await expect(rows(page)).toHaveCount(7);
  const kinds = await rows(page).evaluateAll((items) =>
    items.map((item) => (item as HTMLElement).dataset["change"]),
  );
  expect(kinds).toEqual(["part", "split", "cleared", "deleted", "class", "outline", "ai-original"]);
  await expect(rows(page).nth(0)).toContainText("T5a");
  await expect(rows(page).nth(1)).toContainText("Split into T5a, T5b");
  await expect(rows(page).nth(2)).toContainText("Back to the AI original");
  await expect(rows(page).nth(3)).toContainText("Deleted");
  await expect(rows(page).nth(4)).toContainText("Tumor to Stroma");
  await expect(history.getByText("You", { exact: true })).toHaveCount(6);
});

for (const blinded of [true, false]) {
  test(`a change by somebody else ${blinded ? "has no name in a blind task" : "has a name in an open task"}`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const people = "00000000-0000-4000-8001-000000000003";
    const history = await openWith(
      page,
      [original, step({ geometry: square(60), changed_at: at(1), reviewer_id: people })],
      blinded,
    );
    await expect(rows(page)).toHaveCount(2);
    await expect(history.locator('[data-slot="edit-by"]')).toHaveCount(blinded ? 0 : 1);
  });
}
