import { mockScenes } from "../src/screens/scenes.ts";
import { expect, type Page, test } from "./a11y.ts";

const project = "00000000-0000-4000-8003-000000000007";
const task = "00000000-0000-4000-8007-000000000014";
const slide = "00000000-0000-4000-8005-000000000001";
const slidePath = `/projects/${project}/slides/${slide}`;

test.use({ viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 300_000 });

type LivePlace = Readonly<Record<string, string>>;

const guidedPlaces: Record<string, LivePlace> = {
  region: { object: "T5" },
  disagree: { object: "T5" },
  note: { object: "T2" },
  comments: { object: "T2", tab: "comments" },
  mention: { object: "T2", tab: "comments" },
  grid: { object: "T2·C204" },
  cellrest: { mode: "cells" },
  cellwhole: { mode: "cells" },
  certainty: { object: "T5" },
  yesno: { object: "T5" },
  blind: { object: "T5" },
  display: { tab: "display" },
  locked: { tab: "display" },
  preset: { tab: "display" },
  submitfail: { issue: "submitfail" },
  connlost: { object: "T5", issue: "connlost" },
  slidefail: { issue: "slidefail" },
  noresults: { issue: "noresults" },
  withdrawn: { issue: "withdrawn" },
  signedoff: { issue: "signedoff" },
};

const viewerPlaces: Record<string, LivePlace> = {
  grid: { mode: "cells" },
  running: { issue: "running" },
  submitfail: { issue: "submitfail" },
  connlost: { object: "T5", issue: "connlost" },
  slidefail: { issue: "slidefail" },
  noresults: { issue: "noresults" },
  withdrawn: { issue: "withdrawn" },
  signedoff: { issue: "signedoff" },
  panel: { tab: "display" },
  heat: { tab: "display" },
  density: { tab: "display" },
  confidence: { tab: "display" },
  diff: { tab: "display" },
  models: { layout: "compare" },
  readers: { tab: "display" },
  swipe: { layout: "compare" },
  sidebyside: { layout: "compare" },
  display: { tab: "display" },
  locked: { tab: "display" },
  preset: { tab: "display" },
  reading: { object: "T5" },
  avoid: { object: "T5", tool: "ruler" },
  travel: { object: "T5" },
  cells: { object: "T2·C204" },
  focus: { layout: "focus", object: "T2·C204" },
  pointer: { object: "T5" },
};

type OldAddress = { readonly from: string; readonly place: LivePlace };

const taskAddress = (page: string, scene?: string) =>
  `/tasks/${task}/${page}?slide=${slide}${scene === undefined ? "" : `&scene=${scene}`}`;

const viewerAddress = (scene: string): OldAddress => ({
  from: `${slidePath}?task=${task}&scene=${scene}`,
  place: viewerPlaces[scene] ?? {},
});

const groups: Record<string, readonly OldAddress[]> = {
  "the guided review": [
    { from: taskAddress("guided"), place: { mode: "guided" } },
    ...mockScenes.guided.map((scene) => ({
      from: taskAddress("guided", scene),
      place: { mode: "guided", ...guidedPlaces[scene] },
    })),
  ],
  "the cells page and the submitted page": [
    { from: taskAddress("cells"), place: { mode: "cells" } },
    ...mockScenes.gallery.map((scene) => ({
      from: taskAddress("cells", scene),
      place: { mode: "cells" },
    })),
    { from: taskAddress("submitted"), place: { mode: "review" } },
  ],
  "the first full viewer": mockScenes.viewer.map(viewerAddress),
  "the Visualize views": mockScenes.layers.map(viewerAddress),
  "the viewer tools": mockScenes.navigator.map(viewerAddress),
};

const fromTheFake = (text: string) =>
  text.startsWith("Failed to update a ServiceWorker") && text.includes("mockServiceWorker.js");

function errorsOf(page: Page): string[] {
  const errors: string[] = [];
  const keep = (text: string) => {
    if (!fromTheFake(text)) errors.push(text);
  };
  page.on("pageerror", (error) => keep(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
      keep(message.text());
  });
  return errors;
}

async function landsLive(page: Page, from: string): Promise<URL> {
  await page.goto(from);
  await expect(page.getByTestId("slide-stage").first(), from).toBeVisible({ timeout: 20_000 });
  const landed = new URL(page.url());
  expect(landed.pathname, from).toMatch(/^\/projects\/[^/]+\/slides\/[^/]+$/);
  expect(landed.searchParams.get("scene"), from).toBeNull();
  return landed;
}

for (const [name, addresses] of Object.entries(groups)) {
  test(`every old address of ${name} opens the live viewer`, async ({ page }) => {
    const errors = errorsOf(page);
    for (const { from, place } of addresses) {
      const landed = await landsLive(page, from);
      expect(landed.pathname, from).toBe(slidePath);
      expect(landed.searchParams.get("task"), from).toBe(task);
      for (const [key, value] of Object.entries(place)) {
        expect(landed.searchParams.get(key), `${key} of ${from}`).toBe(value);
      }
      expect(errors, from).toEqual([]);
    }
  });
}

test("every review link of the prototype index opens the live viewer", async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto("/prototype");
  const links = page.getByRole("list", { name: "Screens" }).getByRole("link");
  await expect(links.first()).toBeVisible();
  const isReview = /\/slides\/[^/?]+(\?|$)|^\/tasks\/[^/]+\/(guided|cells|submitted)/;
  const reviewLinks = async () => {
    const all = await links.evaluateAll((found) =>
      found.map((link) => link.getAttribute("href") ?? ""),
    );
    return [...new Set(all.filter((href) => isReview.test(href)))];
  };
  await expect.poll(async () => (await reviewLinks()).length).toBeGreaterThan(5);
  for (const href of await reviewLinks()) {
    expect(href).not.toContain("scene=");
    await landsLive(page, href);
    expect(errors, href).toEqual([]);
  }
});
