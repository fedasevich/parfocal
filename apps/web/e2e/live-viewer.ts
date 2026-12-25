import { expect, type Page } from "@playwright/test";

export const liveProject = "00000000-0000-4000-8003-000000000007";
export const liveSlide = "00000000-0000-4000-8005-000000000001";
export const liveTask = "00000000-0000-4000-8007-000000000014";

export const liveUrl = (mode: "guided" | "review", more = "") =>
  `/projects/${liveProject}/slides/${liveSlide}?task=${liveTask}&mode=${mode}${more}`;

export async function openLiveObjects(
  page: Page,
  more = "",
  panel: "ready" | "attached" = "ready",
): Promise<void> {
  await page.goto(liveUrl("review", more));
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 25_000,
  });
  if (panel === "ready") {
    await expect(page.getByTestId("stage-review-objects")).toHaveAttribute("data-ready", "true");
  }
}
