import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const rt14 = "00000000-0000-4000-8007-000000000014";
const cellsSlide = "00000000-0000-4000-8005-000000000008";

const tumor = "#f87171";
const stroma = "#6ee7b7";
const immune = "#c084fc";
const white = "#ffffff";

test.use({ viewport: { width: 1440, height: 900 } });

async function keepDecisions(page: Page, style?: "blind") {
  await page.addInitScript((asked) => {
    const original = window.fetch.bind(window);
    const store = "e2e.kept-decisions";
    const kept = () =>
      JSON.parse(sessionStorage.getItem(store) ?? "{}") as Record<string, { object: string }>;
    const answer = (body: unknown, response: Response) =>
      new Response(JSON.stringify(body), { status: response.status, headers: response.headers });
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = (
        init?.method ?? (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      const response = await original(input, init);
      if (!response.ok) return response;
      const path = new URL(url, location.href).pathname;
      if (method === "PUT" && /\/decisions\/[^/]+$/.test(path)) {
        const saved = (await response.clone().json()) as { object: string };
        sessionStorage.setItem(store, JSON.stringify({ ...kept(), [saved.object]: saved }));
      }
      if (method === "GET" && path.endsWith("/decisions")) {
        const listed = (await response.clone().json()) as { object: string }[];
        const own = kept();
        return answer(
          [...listed.filter((item) => own[item.object] === undefined), ...Object.values(own)],
          response,
        );
      }
      if (asked !== undefined && method === "GET" && /\/review-tasks\/[^/]+$/.test(path)) {
        const task = (await response.clone().json()) as object;
        return answer({ ...task, decision: { style: asked } }, response);
      }
      return response;
    };
  }, style);
}

const tile = (page: Page, cell: string) =>
  page.getByTestId("stage-cells-grid").getByRole("button", { name: new RegExp(`^${cell}\\b`) });

const circle = (page: Page, cell: string) => tile(page, cell).locator("circle");

const outlineColour = async (page: Page, cell: string) => {
  const raw = await page.getByTestId("review-object-outlines").getAttribute("data-colours");
  const rgb = (JSON.parse(raw ?? "{}") as Record<string, number[]>)[cell] ?? [];
  return `#${rgb
    .slice(0, 3)
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
};

async function openCells(page: Page) {
  await page.goto(`/projects/${p07}/slides/${cellsSlide}?task=${rt14}&mode=cells`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("stage-cells-grid").locator("[data-crop]")).toHaveCount(3);
}

test("each circle has the colour of its cell's type and follows a changed type", async ({
  page,
}) => {
  await keepDecisions(page);
  await openCells(page);
  await expect(circle(page, "C1")).toHaveAttribute("stroke", tumor);
  await expect(circle(page, "C2")).toHaveAttribute("stroke", immune);
  await expect(circle(page, "C3")).toHaveAttribute("stroke", stroma);

  await tile(page, "C1").click();
  await page
    .getByTestId("cell-type-bar")
    .getByRole("button", { name: /Immune/ })
    .click();
  await expect(circle(page, "C1")).toHaveAttribute("stroke", immune);
  await expect(tile(page, "C1")).toHaveAccessibleName(/^C1 immune cell/);
  await expect(tile(page, "C1")).toHaveAttribute("data-decision", "disagree");
  await expect.poll(() => outlineColour(page, "C1")).toBe(immune);
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("e2e.kept-decisions") ?? ""))
    .toContain("wrong_class");

  await page.reload();
  await expect(circle(page, "C1")).toHaveAttribute("stroke", immune, { timeout: 30_000 });
  await expect(circle(page, "C3")).toHaveAttribute("stroke", stroma);
  await expect.poll(() => outlineColour(page, "C1")).toBe(immune);

  await tile(page, "C1").click();
  await page.keyboard.press("k");
  await expect(circle(page, "C1")).toHaveAttribute("stroke", tumor);
});

test("the circles stay white while the AI's answer is hidden", async ({ page }) => {
  await keepDecisions(page, "blind");
  await openCells(page);
  for (const cell of ["C1", "C2", "C3"]) {
    await expect(circle(page, cell)).toHaveAttribute("stroke", white);
    await expect(tile(page, cell)).not.toHaveAccessibleName(/tumor|immune|stroma/i);
  }
});
