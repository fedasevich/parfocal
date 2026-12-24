import type { Page } from "./a11y.ts";

export async function keepDecisions(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const store = "e2e.kept-decisions";
    const kept = () =>
      JSON.parse(sessionStorage.getItem(store) ?? "{}") as Record<string, { object: string }>;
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
      if (method !== "GET" || !path.endsWith("/decisions")) return response;
      const listed = (await response.clone().json()) as { object: string }[];
      const own = kept();
      const all = [
        ...listed.filter((item) => own[item.object] === undefined),
        ...Object.values(own),
      ];
      return new Response(JSON.stringify(all), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}
