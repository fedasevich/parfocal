import { expect, test } from "./a11y.ts";

const p07 = "00000000-0000-4000-8003-000000000007";
const annotateTask = "00000000-0000-4000-8007-000000000021";
const withResults = "00000000-0000-4000-8005-000000000005";
const many = 5000;

test.use({ viewport: { width: 1440, height: 900 } });

test("picking one of 5,000 AI objects does not draw the rows of the others again", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript((wanted) => {
    type Item = { object: string; geometry: { coordinates: number[][][] } };
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof Request ? input.url : "";
      const answer = await original(input, init);
      if (!new URL(url, location.href).pathname.endsWith("/shared-layer/ai") || !answer.ok)
        return answer;
      const body = (await answer.json()) as { objects: Item[] };
      const pattern = body.objects[0];
      if (pattern === undefined) return Response.json(body);
      const extra = Array.from({ length: wanted - body.objects.length }, (_, index) => ({
        ...pattern,
        object: `C${index + 1000}`,
        geometry: {
          ...pattern.geometry,
          coordinates: pattern.geometry.coordinates.map((ring) =>
            ring.map(([x = 0, y = 0]) => [
              x + (index % 70) * 60,
              y + Math.floor(index / 70) * 60 + 60,
            ]),
          ),
        },
      }));
      return Response.json({ ...body, objects: [...body.objects, ...extra], total: wanted });
    };
  }, many);
  await page.goto(`/projects/${p07}/slides/${withResults}?task=${annotateTask}&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 40_000,
  });
  const rows = page.getByTestId("task-object");
  await expect.poll(() => rows.count(), { timeout: 40_000 }).toBeGreaterThanOrEqual(many);
  const spent = await page.evaluate(async () => {
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(
        'button[data-testid="task-object"], [data-testid="task-object"] button',
      ),
    ];
    const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
    const propsOf = (node: HTMLElement | undefined) => {
      const held = node as unknown as Record<string, unknown> | undefined;
      const key = Object.keys(held ?? {}).find((name) => name.startsWith("__reactProps$"));
      return key === undefined ? undefined : held?.[key];
    };
    const untouched = propsOf(buttons[4000]);
    const times: number[] = [];
    for (let at = 10; at < 19; at += 1) {
      await frame();
      await frame();
      const before = performance.now();
      buttons[at]?.click();
      await frame();
      times.push(performance.now() - before);
    }
    return {
      ms: times.sort((a, b) => a - b)[4] ?? 0,
      kept: untouched !== undefined && propsOf(buttons[4000]) === untouched,
    };
  });
  test.info().annotations.push({ type: "ms per pick", description: spent.ms.toFixed(0) });
  expect(spent.kept).toBe(true);
  await expect(page.locator('[data-testid="task-object"][aria-pressed="true"]')).toHaveCount(1);
});
