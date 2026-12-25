import type { DatasetVersion } from "@parfocal/api-client";
import { expect, test } from "./a11y.ts";

const project = "00000000-0000-4000-8003-000000000007";
const task = "00000000-0000-4000-8007-000000000021";
const slide = "00000000-0000-4000-8005-000000000005";

test("a version shows whether it was split by slide or by folder", async ({ page }) => {
  await page.addInitScript(() => {
    const plain = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.endsWith("/dataset-versions")) return plain(input, init);
      const version = (number: number, split_by: "slide" | "folder"): DatasetVersion => {
        const filters = { origins: [], class_ids: null, include_unchecked: false };
        const split = { training: 4, validation: 1, held_out_share: 0.2, split_by };
        return {
          id: `00000000-0000-4000-8009-00000000000${number}`,
          number,
          note: "",
          filters,
          counts: {
            filters,
            signed_off_slides: 5,
            objects: {},
            classes: {},
            unchecked_left_out: 0,
            filtered_out: 0,
            slides: [],
            split,
          },
          sha256: "a".repeat(64),
          bytes: 2048,
          created_at: "2026-12-20T10:00:00Z",
          created_by: "Dana Hale",
        } as unknown as DatasetVersion;
      };
      return Response.json([version(2, "folder"), version(1, "slide")]);
    };
  });
  await page.goto(`/projects/${project}/slides/${slide}?task=${task}&tab=objects&as=DH`);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await page.evaluate(async (path) => {
    await fetch(`${path}/check`, { method: "POST" });
    await fetch(`${path}/sign-off`, { method: "POST" });
  }, `/api/review-tasks/${task}/slides/${slide}`);
  await page.getByTestId("export-menu").click();
  await page.getByTestId("export-dataset-page").click();
  await expect(page.getByTestId("dataset-version-1-split")).toHaveText(
    "4 slides for training, 1 for validation, by slide",
  );
  await expect(page.getByTestId("dataset-version-1-by-slide")).toContainText(
    "Slides of one folder can be on both sides.",
  );
  await expect(page.getByTestId("dataset-version-2-split")).toHaveText(
    "4 slides for training, 1 for validation, by folder",
  );
  await expect(page.getByTestId("dataset-version-2-by-slide")).toHaveCount(0);
});
