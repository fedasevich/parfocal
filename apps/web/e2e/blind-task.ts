import type { Page } from "./a11y.ts";

export async function askBlind(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const response = await original(input, init);
      const path = new URL(url, location.href).pathname;
      if (!response.ok || method.toUpperCase() !== "GET") return response;
      if (!/\/review-tasks\/[^/]+$/.test(path)) return response;
      const task = (await response.clone().json()) as object;
      return new Response(JSON.stringify({ ...task, decision: { style: "blind" } }), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}
