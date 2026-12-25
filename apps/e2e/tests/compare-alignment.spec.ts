import type { Page } from "@playwright/test";
import { expect, test } from "./harness.ts";
import { projectWithSlide, uploadSlide } from "./path-steps.ts";
import { root, sql } from "./support.ts";

test.use({ viewport: { width: 1440, height: 900 } });

const OTHER = `${root}packages/test-fixtures/synthetic/synthetic-jpeg.tiff`;

async function openPair(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Compare options" }).click();
}

test("an alignment of two slides is stored for the person and the pair, survives a reload and Clear removes it", async ({
  page,
  researcher,
}) => {
  test.setTimeout(300_000);
  const { projectId, folderId, slideId } = await projectWithSlide(page, "Compare path");
  const other = await uploadSlide(page, projectId, folderId, OTHER);
  const saved = () =>
    sql(
      `SELECT coalesce(values #>> '{compare_alignments,${slideId}:${other},rotation}', 'none') ` +
        `FROM personal_settings WHERE user_id = '${researcher.me}' AND tenant_id = '${researcher.tenantId}'`,
    );
  const path = `/projects/${projectId}/slides/${slideId}?layout=compare&with=${other}`;
  await openPair(page, path);
  await page.getByRole("button", { name: "Rotate right pane right" }).click();
  await page.getByRole("button", { name: "Rotate right pane right" }).click();
  await expect(page.getByTestId("rotation-right")).toHaveValue("30");
  await expect.poll(saved).toBe("30");

  await openPair(page, path);
  await expect(page.getByTestId("alignment-status")).toContainText("kept for this pair");
  await expect(page.getByTestId("rotation-right")).toHaveValue("30");

  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.getByTestId("rotation-right")).toHaveValue("0");
  await expect.poll(saved).toBe("none");
  await openPair(page, path);
  await expect(page.getByTestId("rotation-right")).toHaveValue("0");
});
