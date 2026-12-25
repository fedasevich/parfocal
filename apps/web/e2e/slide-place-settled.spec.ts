import { expect, type Page, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const slide = (at: number) => `00000000-0000-4000-8005-00000000000${at}`;
const rt14 = "00000000-0000-4000-8007-000000000014";

test.use({ viewport: { width: 1440, height: 900 } });

type Answers = Record<string, { position: number; previous: string | null; next: string | null }>;

const answers: Answers = {
  [slide(1)]: { position: 8, previous: null, next: slide(4) },
  [slide(4)]: { position: 9, previous: slide(1), next: slide(2) },
  [slide(2)]: { position: 10, previous: slide(4), next: null },
};

async function holdPlaces(page: Page, failing: boolean) {
  await page.addInitScript(
    ({ answers, failing }) => {
      const real = window.fetch.bind(window);
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      const seen: string[] = [];
      Object.assign(window, { releasePlaces: () => release(), placesSeen: seen });
      const note = () => {
        const bar = document.querySelector('[data-testid="slide-progress"]');
        const number = [...(bar?.querySelectorAll("b") ?? [])].find(
          (node) =>
            node.checkVisibility({ visibilityProperty: true }) &&
            (node.textContent ?? "").startsWith("Slide "),
        );
        const text = number?.textContent ?? "";
        const entry = `${location.pathname.slice(-1)}: ${text}`;
        if (/\d/.test(text) && !seen.includes(entry)) seen.push(entry);
        requestAnimationFrame(note);
      };
      requestAnimationFrame(note);
      window.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        const id = /slides\/([^/]+)\/neighbours/.exec(url)?.[1];
        if (id === undefined) return real(input, init);
        await held;
        const answer = answers[id];
        const ref = (at: string | null) =>
          at === null ? null : { id: at, label: "Slide", folder_name: null };
        return failing || answer === undefined
          ? new Response("{}", {
              status: 500,
              headers: { "content-type": "application/problem+json" },
            })
          : Response.json({
              current: ref(id),
              previous: ref(answer.previous),
              next: ref(answer.next),
              position: answer.position,
              total: 12,
              at_end: answer.next === null,
            });
      };
    },
    { answers, failing },
  );
}

const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { releasePlaces: () => void }).releasePlaces());

const seenPlaces = (page: Page) =>
  page.evaluate(() => (window as unknown as { placesSeen: string[] }).placesSeen);

async function open(page: Page, mode: string) {
  await page.goto(`/projects/${p07}/slides/${slide(1)}?task=${rt14}&mode=${mode}`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await expect(page.getByTestId("slide-progress").getByTestId("decision-ring")).toBeVisible();
}

for (const mode of ["review", "guided"]) {
  test(`the place waits for the server in ${mode} mode, and E twice opens the second slide after`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await holdPlaces(page, false);
    await open(page, mode);
    const place = page.getByTestId("slide-progress").locator("b").last();
    await expect(place).toBeHidden();
    const before = await place.boundingBox();
    expect(before?.width ?? 0).toBeGreaterThan(60);
    await page.keyboard.press("e");
    await page.keyboard.press("e");
    await expect(page).toHaveURL(new RegExp(slide(1)));
    await release(page);
    await expect(page).toHaveURL(new RegExp(slide(2)));
    await expect(page.getByTestId("slide-progress")).toContainText("Slide 10 of 12");
    await expect(place).toBeVisible();
    const seen = await seenPlaces(page);
    expect(seen.filter((entry) => entry.startsWith("1:"))).toEqual(
      seen.includes("1: Slide 8 of 12") ? ["1: Slide 8 of 12"] : [],
    );
    expect(seen.filter((entry) => entry.startsWith("2:"))).toEqual(["2: Slide 10 of 12"]);
    await page.keyboard.press("q");
    await expect(page).toHaveURL(new RegExp(slide(4)));
  });
}

test("when the server cannot give the place, E follows the order the app knows", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await holdPlaces(page, true);
  await open(page, "review");
  await page.keyboard.press("e");
  await expect(page).toHaveURL(new RegExp(slide(1)));
  await release(page);
  await expect(page).not.toHaveURL(new RegExp(slide(1)));
  await expect(page.getByTestId("slide-progress").locator("b").last()).toBeVisible();
  const seen = await seenPlaces(page);
  expect(seen.filter((entry) => entry.startsWith("1:")).length).toBeLessThanOrEqual(1);
});
