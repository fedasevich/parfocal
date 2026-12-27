import { expect, type Page, test } from "./a11y.ts";

async function pass(page: Page, minutes: number) {
  for (let half = 0; half < minutes * 2; half += 1) {
    await page.clock.runFor("00:30");
    await page.evaluate(() => fetch("/favicon.ico").catch(() => null));
  }
}

const lockAfter = (page: Page, minutes: number) =>
  page.addInitScript((idle) => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      const answer = await real(input, init);
      const address = input instanceof Request ? input.url : String(input);
      if (!address.includes("/session-policy")) return answer;
      const policy = (await answer.json()) as Record<string, unknown>;
      return Response.json({ ...policy, idle_lock_minutes: idle }, { status: answer.status });
    };
  }, minutes);

test("a window nobody touches stops asking the server and goes on at the first move", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await lockAfter(page, 240);
  await page.clock.install();
  let checks = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/status") checks += 1;
  });
  await page.goto("/?as=DH");
  await expect(page.locator('[data-slot="top-bar"]')).toBeVisible();
  const changed = await page.evaluate(async () => {
    const answer = await fetch("/api/tenant/session-policy", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idle_lock_minutes: 240, session_hours: 8 }),
    });
    return answer.status;
  });
  expect(changed).toBe(200);
  await page.mouse.move(400, 400);
  const first = checks;
  await pass(page, 5);
  expect(checks - first).toBeGreaterThan(5);

  await pass(page, 11);
  const resting = checks;
  await pass(page, 5);
  expect(checks).toBe(resting);
  await expect(page.locator('[data-slot="top-bar"]')).toBeVisible();

  await page.mouse.move(420, 420);
  await pass(page, 3);
  expect(checks).toBeGreaterThan(resting);
});
