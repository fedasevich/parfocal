import type { Page } from "@playwright/test";

export const signInAs = (page: Page, persona: "DH" | "LM" | "SM" | "JR") =>
  page.addInitScript(
    (key) => window.sessionStorage.setItem("parfocal.fake.tour-persona", key),
    persona,
  );

export const withResearcherRole = (page: Page) =>
  page.addInitScript(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (!url.pathname.endsWith("/api/me") || !response.ok) return response;
      const me = (await response.json()) as { workspaces: Record<string, unknown>[] };
      return Response.json({
        ...me,
        workspaces: me.workspaces.map((workspace) => ({ ...workspace, role: "researcher" })),
      });
    };
  });
