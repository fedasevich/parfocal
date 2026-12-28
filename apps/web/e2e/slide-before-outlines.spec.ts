import { expect, test } from "./a11y.ts";
import { holdApi, releaseApi } from "./hold-api.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const a1 = "00000000-0000-4000-8005-000000000001";

test("the AI result and the drawings load while the slide opens and are drawn after it", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await holdApi(page, "/tile-access");
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const asked: string[] = [];
    Object.assign(window, { asked });
    window.fetch = (input, init) => {
      asked.push(input instanceof Request ? input.url : String(input));
      return original(input, init);
    };
  });
  await page.goto(`/projects/${p07}/slides/${a1}`);
  const asked = (part: RegExp) =>
    page.evaluate(
      (source) =>
        (window as unknown as { asked: string[] }).asked.some((url) =>
          new RegExp(source).test(url),
        ),
      part.source,
    );
  await expect.poll(() => asked(/\/result-sets\/[^/]+$/)).toBe(true);
  await expect.poll(() => asked(/\/annotations$/)).toBe(true);
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-annotations", "loaded");
  await expect(stage).toHaveAttribute("data-state", "loading");
  await expect(page.getByTestId("result-set-cells")).toHaveCount(0);
  await releaseApi(page);
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 30_000 });
  await expect(page.getByTestId("result-set-cells").first()).toBeAttached();
});
