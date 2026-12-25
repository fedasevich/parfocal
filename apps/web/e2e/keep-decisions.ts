import type { Page } from "./a11y.ts";

export async function keepDecisions(page: Page) {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    const store = "e2e.kept-decisions";
    const kept = () =>
      JSON.parse(sessionStorage.getItem(store) ?? "{}") as Record<
        string,
        { object: string } | null
      >;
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
      if (method === "DELETE" && /\/decisions\/[^/]+$/.test(path)) {
        const object = decodeURIComponent(path.split("/").at(-1) ?? "");
        sessionStorage.setItem(store, JSON.stringify({ ...kept(), [object]: null }));
      }
      if (method === "POST" && path.endsWith("/decisions/batch")) {
        const saved = (await response.clone().json()) as { object: string }[];
        const added = Object.fromEntries(saved.map((item) => [item.object, item]));
        sessionStorage.setItem(store, JSON.stringify({ ...kept(), ...added }));
      }
      if (method === "POST" && path.endsWith("/decisions/batch-clear")) {
        const { objects } = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
          objects: string[];
        };
        const gone = Object.fromEntries(objects.map((object) => [object, null]));
        sessionStorage.setItem(store, JSON.stringify({ ...kept(), ...gone }));
      }
      if (method !== "GET" || !path.endsWith("/decisions")) return response;
      const listed = (await response.clone().json()) as { object: string }[];
      const own = kept();
      const all = [
        ...listed.filter((item) => own[item.object] === undefined),
        ...Object.values(own).filter((item) => item !== null),
      ];
      return new Response(JSON.stringify(all), {
        status: response.status,
        headers: response.headers,
      });
    };
  });
}
