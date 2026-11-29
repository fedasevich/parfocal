import { expect, type Page } from "./a11y.ts";

export async function switchToAnnotate(page: Page): Promise<void> {
  const stage = page.getByTestId("slide-stage");
  await expect(stage).toHaveAttribute("data-workspace", "look");
  await page.getByTestId("mode-switch").getByRole("radio", { name: "Annotate" }).click();
  await expect(stage).toHaveAttribute("data-workspace", "annotate");
  await expect(stage).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
}
