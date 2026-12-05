import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

test("the result set filter lists each name once and shows every slide carrying that name", async ({
  page,
}) => {
  await page.addInitScript((projectId: string) => {
    const setA = "00000000-0000-4000-8099-000000000001";
    const setB = "00000000-0000-4000-8099-000000000002";
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await originalFetch(input, init);
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes(`/api/projects/${projectId}/result-sets`)) {
        const sets = (await response.clone().json()) as Record<string, unknown>[];
        const template = sets[0];
        if (template === undefined) return response;
        const body = JSON.stringify([
          ...sets,
          { ...template, id: setA, name: "SharedModel", model_version: "v2.0" },
          { ...template, id: setB, name: "SharedModel", model_version: "v2.0" },
        ]);
        return new Response(body, { status: response.status, headers: response.headers });
      }
      if (url.includes("/api/me/slides")) {
        const payload = (await response.clone().json()) as {
          slides: { id: string; result_sets: { id: string; name: string; status: string }[] }[];
        };
        const slides = payload.slides.map((slide, index) => {
          if (index === 0) {
            return {
              ...slide,
              result_sets: [
                ...slide.result_sets,
                { id: setA, name: "SharedModel", status: "ready" },
              ],
            };
          }
          if (index === 1) {
            return {
              ...slide,
              result_sets: [
                ...slide.result_sets,
                { id: setB, name: "SharedModel", status: "ready" },
              ],
            };
          }
          return slide;
        });
        return new Response(JSON.stringify({ ...payload, slides }), {
          status: response.status,
          headers: response.headers,
        });
      }
      return response;
    };
  }, p07);

  await page.goto(`/projects/${p07}?tab=slides&as=DH`);
  const rows = page.getByTestId("slide-row");
  await expect(rows.first()).toBeVisible();
  const total = await rows.count();
  expect(total).toBeGreaterThan(2);

  await page.getByRole("combobox", { name: "Result set" }).click();
  const labels = await page.getByRole("option").allInnerTexts();
  expect(new Set(labels).size).toBe(labels.length);
  await expect(page.getByRole("option", { name: "SharedModel v2.0" })).toHaveCount(1);
  await page.getByRole("option", { name: "SharedModel v2.0" }).click();

  await expect(rows).toHaveCount(2);
});
