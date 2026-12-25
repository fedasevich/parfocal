import { expect, type Page, test } from "./a11y.ts";
import { cameraAtRest } from "./camera-rest.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1280, height: 720 } });
test.describe.configure({ timeout: 90_000 });

type Box = { name: string; left: number; top: number; right: number; bottom: number };

const boxesOf = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluateAll((elements) =>
    elements
      .filter((element) => getComputedStyle(element).visibility === "visible")
      .map((element): Box => {
        const { left, top, right, bottom } = element.getBoundingClientRect();
        return { name: element.textContent ?? "", left, top, right, bottom };
      }),
  );

const meet = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

async function open(page: Page, mode: "review" | "guided") {
  await page.goto(`/projects/${p07}/slides/${a1}?task=${rt14}&mode=${mode}`);
  await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true", {
    timeout: 40_000,
  });
  await cameraAtRest(page);
}

async function putT2OnT1(page: Page) {
  await page.addInitScript(() => {
    type Drawn = { object?: string; outline?: unknown };
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await original(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (!response.ok || !/\/objects$/.test(new URL(url, location.href).pathname)) return response;
      const body = (await response.clone().json()) as { objects: Drawn[] };
      const outline = body.objects.find((item) => item.object === "T1")?.outline;
      const objects = body.objects.map((item) =>
        item.object === "T2" ? { ...item, outline } : item,
      );
      return new Response(JSON.stringify({ ...body, objects }), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}

test("the ID labels switch in the Display tab takes the tags off the slide and puts them back", async ({
  page,
}) => {
  await open(page, "review");
  const tags = page.getByTestId("region-tag");
  await expect(tags).toHaveCount(6);
  await page.getByTestId("stage-inspector").getByRole("tab", { name: "Display" }).click();
  const labels = page.getByRole("switch", { name: /ID labels/ });
  await expect(labels).toBeChecked();
  await labels.click();
  await expect(tags).toHaveCount(0);
  await labels.click();
  await expect(tags).toHaveCount(6);
});

test("the tags of two regions in one place do not cover each other", async ({ page }) => {
  await putT2OnT1(page);
  await open(page, "review");
  const tags = await boxesOf(page, "region-tag");
  expect(tags.map((tag) => tag.name.slice(0, 2)).sort()).toEqual([
    "T1",
    "T2",
    "T3",
    "T4",
    "T5",
    "T6",
  ]);
  const leftOf = (name: string) => tags.find((tag) => tag.name.startsWith(name))?.left;
  expect(leftOf("T2")).toBe(leftOf("T1"));
  const covered = tags.flatMap((one, index) =>
    tags
      .slice(index + 1)
      .filter((two) => meet(one, two))
      .map((two) => `${one.name} and ${two.name}`),
  );
  expect(covered).toEqual([]);
});

test("the chip of the sampled cells never covers the hint on how to move at 1280 by 720", async ({
  page,
}) => {
  await open(page, "guided");
  await page.getByRole("button", { name: "Got it, start" }).click();
  const objects = page.getByTestId("stage-review-objects").getByRole("group", { name: "Objects" });
  let together = 0;
  for (const object of ["T1", "T2", "T3", "T4", "T5"]) {
    await objects.getByRole("button", { name: object, exact: true }).click();
    await cameraAtRest(page);
    const [hint] = await boxesOf(page, "stage-pan-hint");
    const [chip] = await boxesOf(page, "sample-chip");
    if (hint === undefined || chip === undefined) continue;
    together += 1;
    expect(meet(chip, hint), `the chip at ${object}`).toBe(false);
  }
  expect(together).toBeGreaterThan(0);
});
