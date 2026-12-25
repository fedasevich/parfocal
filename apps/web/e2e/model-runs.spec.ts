import { expect, type Page, test } from "./a11y.ts";
import { signInAs } from "./persona.ts";

const p07 = "00000000-0000-4000-8003-000000000007";

const networkNoise = /^(Failed to load resource|\[MSW\]|ZodError)/;

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !networkNoise.test(message.text())) {
      errors.push(message.text().split("\n")[0] ?? "");
    }
  });
  return errors;
}

const badge = (page: Page) => page.getByTestId("fake-data-badge");

const runModel = (page: Page) => page.getByRole("dialog", { name: "Run a model" });

const tray = (page: Page) => page.getByRole("dialog", { name: "Jobs" });

async function openFromIndex(page: Page, label: string) {
  await page.goto("/prototype");
  await page.getByRole("link", { name: label, exact: true }).click();
}

test("every Run a model scene opens from the prototype index on fake data", async ({ page }) => {
  const errors = watchErrors(page);
  await openFromIndex(page, "Run a model · pick");
  await expect(runModel(page)).toContainText("tumor_052");
  await expect(runModel(page)).toContainText("tumor_060");
  await expect(runModel(page)).toContainText("PathoSAM + HoVer-NeXt");
  await expect(runModel(page)).toContainText(
    /Cell outlines and types: about \d+ min and \$\d+\.\d\d/,
  );
  await expect(runModel(page)).toContainText(
    "Projected from the tiles that hold tissue inside the tumor areas",
  );
  await expect(page.getByRole("button", { name: /Run on 2 slides/ })).toBeEnabled();
  await expect(badge(page)).toContainText("Fake data");

  await openFromIndex(page, "Run a model · menu");
  const models = page.getByRole("listbox", { name: "Models" });
  await expect(models).toContainText("Parfocal models");
  await expect(models).toContainText("Your lab's models");
  await expect(models.getByRole("option")).toHaveCount(4);
  await expect(models).toContainText("InstanSeg");

  await openFromIndex(page, "Run a model · lab");
  await expect(runModel(page)).toContainText("Lab HoVer-Net fork");
  await expect(runModel(page)).toContainText("which answers now in 210 ms");

  await openFromIndex(page, "Run a model · started");
  await expect(tray(page)).toContainText("PathoSAM + HoVer-NeXt v1.2");
  await expect(tray(page)).toContainText("Starting · 34 min");
  await expect(tray(page)).toContainText("Running · 2");
  expect(errors).toEqual([]);
});

test("Run starts the job, the tray shows it and its row opens the job window", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  await expect(runModel(page).getByRole("checkbox", { name: "Cell outlines" })).toBeVisible();
  await expect(page.getByRole("listbox", { name: "Slides matches" })).toBeHidden();
  await runModel(page).getByRole("checkbox", { name: "Cell outlines" }).click();
  await runModel(page).getByRole("checkbox", { name: "Tumor regions and heatmap" }).click();
  await expect(runModel(page)).toContainText("Tumor regions: about 8 min, done around");
  await page.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(runModel(page)).toBeHidden();
  await expect(tray(page)).toContainText("CAMELYON tumor model v1.0");
  await tray(page).getByRole("button", { name: "Upload into P07" }).waitFor();
  await tray(page)
    .getByRole("button", { name: /CAMELYON tumor model v1.0/ })
    .first()
    .click();
  const job = page.getByRole("dialog", { name: /running/ });
  await expect(job).toContainText("tumor_052.tif");
  await expect(job).toContainText("Tiles read");
  expect(errors).toEqual([]);
});

type Sent = {
  slide_ids: string[];
  scope: Record<string, unknown>;
  parameters: Record<string, unknown>;
};

function watchStarts(page: Page) {
  const sent: Sent[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/model-runs")) {
      sent.push(request.postDataJSON() as Sent);
    }
  });
  return sent;
}

test("What to make gives one short line per model and the cell model list fits its box", async ({
  page,
}) => {
  await page.goto(`/projects/${p07}/run-model?scene=menu`);
  const dialog = runModel(page);
  await expect(dialog).not.toContainText("Measured");
  await expect(dialog).not.toContainText("Time and cost follow the tissue");
  await expect(dialog.getByTestId("suits-tumor-regions")).toHaveText(
    "Finds tumor in lymph node slides, not tried on other tissue",
  );
  await expect(dialog.getByTestId("suits-cell-outlines")).toHaveText(
    "Best quality, outlines and types every nucleus",
  );
  await expect(dialog.locator('[data-testid^="suits-"]')).toHaveCount(4);
  const list = page.getByRole("listbox", { name: "Models" });
  const options = list.getByRole("option");
  await expect(options).toHaveCount(4);
  await expect(list).not.toContainText("min a slide");
  await expect(list).not.toContainText("Time and cost");
  const crowded = await list.evaluate((element) => {
    const inside = (outer: DOMRect, inner: DOMRect) =>
      inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;
    const problems: string[] = [];
    for (const row of element.querySelectorAll('[role="option"]')) {
      const rowBox = row.getBoundingClientRect();
      const cells = [...row.children].map((cell) => ({
        text: cell.textContent ?? "",
        box: cell.getBoundingClientRect(),
        spills: cell.scrollWidth > cell.clientWidth + 1,
      }));
      for (const [index, cell] of cells.entries()) {
        if (!inside(rowBox, cell.box) || cell.spills) problems.push(`spills: ${cell.text}`);
        const next = cells[index + 1];
        if (next && cell.box.right > next.box.left + 0.5) problems.push(`overlaps: ${cell.text}`);
      }
      if (!inside(element.getBoundingClientRect(), rowBox)) problems.push("row outside the list");
    }
    return problems;
  });
  expect(crowded).toEqual([]);
});

test("Cell outlines alone starts a run with typer null and says what it saves", async ({
  page,
}) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const dialog = runModel(page);
  await dialog.getByRole("checkbox", { name: "Cell types" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Cell outlines" })).toBeChecked();
  await expect(dialog.getByTestId("typing-saves")).toContainText("an estimated 4 to 9 percent");
  await expect(dialog).toContainText(/Cell outlines: about \d+ min/);
  await dialog.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.parameters).toEqual({
    detector: { name: "pathosam-hovernext", version: "v1.2" },
    typer: null,
  });
});

test("Cell outlines offers InstanSeg, which starts an untyped run", async ({ page }) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=menu`);
  const dialog = runModel(page);
  await page
    .getByRole("listbox", { name: "Models" })
    .getByRole("option", { name: /InstanSeg/ })
    .click();
  await expect(dialog.getByTestId("suits-cell-outlines")).toHaveText(
    "Fast, outlines only, no types",
  );
  const types = dialog.getByRole("checkbox", { name: "Cell types" });
  await expect(types).toBeDisabled();
  await expect(types).not.toBeChecked();
  await expect(dialog).toContainText("The model for cells gives no types");
  await dialog.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map((body) => body.parameters)).toEqual([
    { detector: { name: "instanseg", version: "v0.1.1" }, typer: null },
  ]);
});

test("a slide the estimate cannot project says why in the window", async ({ page }) => {
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const dialog = runModel(page);
  await expect(dialog).toContainText(/about \d+ min and \$/);
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: /^A2 · H&E/ }).click();
  await expect(dialog).toContainText(
    "This slide states no scale, so the cell run cannot start on it.",
  );
  await expect(dialog).toContainText("time and cost are not known yet");
});

test("ticking Cell types ticks Cell outlines and starts a typed run beside the tumor run", async ({
  page,
}) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const dialog = runModel(page);
  await dialog.getByRole("checkbox", { name: "Cell outlines" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Cell types" })).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: "Cell types" }).click();
  await expect(dialog.getByRole("checkbox", { name: "Cell outlines" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "Tumor regions and heatmap" }).click();
  await expect(dialog).toContainText("Two jobs and two new result sets on each slide");
  await expect(dialog).toContainText("Make tumor regions first and cells after");
  await expect(dialog.getByRole("button", { name: /Run on 2 slides/ })).toBeDisabled();
  await dialog.getByTestId("area-slide").click();
  await dialog.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map((body) => body.scope)).toEqual([{ kind: "slide" }, { kind: "slide" }]);
  expect(sent.map((body) => body.parameters)).toEqual([
    { detector: { name: "camelyon-tumor", version: "v1.0" } },
    {
      detector: { name: "pathosam-hovernext", version: "v1.2" },
      typer: { name: "pathosam-hovernext", version: "v1.2" },
    },
  ]);
});

test("cells default to the tumor areas, cost less there and keep the whole slide as a choice", async ({
  page,
}) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const dialog = runModel(page);
  await expect(dialog.getByRole("radio", { name: "Tumor areas" })).toBeChecked();
  await expect(dialog.getByTestId("area-tumor")).toContainText(/About \d+ min and \$\d+\.\d\d/);
  await expect(dialog.getByTestId("area-slide")).toContainText(/About \d+ min and \$\d+\.\d\d/);
  const costOf = async (id: string) =>
    Number(/\$(\d+\.\d\d)/.exec((await dialog.getByTestId(id).textContent()) ?? "")?.[1]);
  expect(await costOf("area-tumor")).toBeLessThan(await costOf("area-slide"));
  await expect(dialog).toContainText("tissue inside the tumor areas");
  await dialog.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map((body) => body.scope)).toEqual([{ kind: "selection", tumor_areas: {} }]);
});

test("a slide with a tumor map but no tumor areas blocks the run and offers a drawn area or the whole slide", async ({
  page,
}) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const dialog = runModel(page);
  await dialog.getByRole("combobox").click();
  await page
    .getByRole("option", { name: /^A1 · H&E/ })
    .first()
    .click();
  await expect(dialog).toContainText("its tumor map flags none");
  await expect(dialog).toContainText("Draw an area on the slide");
  await expect(dialog.getByText("its tumor map flags none")).toHaveCount(1);
  await expect(dialog.getByText("Draw an area on the slide")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: /Run on 3 slides/ })).toBeDisabled();
  await expect(dialog.getByTestId("area-slide")).toContainText(/About \d+ min and \$\d+\.\d\d/);
  await dialog.getByTestId("area-slide").click();
  await dialog.getByRole("button", { name: /Run on 3 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map((body) => body.scope)).toEqual([{ kind: "slide" }]);
});

test("a lab model's cells run the whole slide and the window offers no tumor areas", async ({
  page,
}) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=lab`);
  const dialog = runModel(page);
  await expect(dialog).toContainText("Lab HoVer-Net fork");
  await expect(dialog.getByRole("radio", { name: "Tumor areas" })).toHaveCount(0);
  await dialog.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map((body) => body.scope)).toEqual([{ kind: "slide" }]);
});

test("removing every slide and the run shows its blocker", async ({ page }) => {
  await page.goto(`/projects/${p07}/run-model`);
  await page.getByRole("button", { name: "Remove tumor_052" }).click();
  await page.getByRole("button", { name: "Remove tumor_060" }).click();
  await expect(runModel(page)).toContainText("Pick at least one slide.");
  await expect(page.getByRole("button", { name: /^Run/ })).toBeDisabled();
});

test("every job scene opens with its steps per slide", async ({ page }) => {
  const errors = watchErrors(page);
  await openFromIndex(page, "A job · run");
  const running = page.getByRole("dialog", { name: /PathoSAM \+ HoVer-NeXt v1.2 · running/ });
  await expect(running).toContainText("tumor_052.tif");
  await expect(running).toContainText("tumor_060.tif");
  await expect(running).toContainText("one run ahead, about 8 min");
  await expect(running).toContainText("Waiting");

  await openFromIndex(page, "A job · cam");
  const paused = page.getByRole("dialog", { name: /CAMELYON tumor model v1.0 · paused/ });
  await expect(paused).toContainText("Paused at 38%: the lab server stopped answering");
  await expect(paused).toContainText("tile 448 of 1,180");
  await expect(paused).toContainText("has not answered for 12 minutes");

  await openFromIndex(page, "A job · hov");
  const done = page.getByRole("dialog", { name: /HoVer-Net v2.1 · done/ });
  await expect(done).toContainText("LN-0141.svs");
  await expect(done).toContainText("21,408 cells");
  await expect(done).toContainText("Done in 34 min");
  await expect(done.getByText("Open the slide")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the paused run resumes, and a cancelled run comes back with Undo", async ({ page }) => {
  await openFromIndex(page, "A job · cam");
  await page.getByRole("button", { name: "Resume now" }).click();
  await expect(page.getByText("Resumed from tile 448. About 6 min left.")).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: /CAMELYON tumor model v1.0 · running/ }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Cancel the run" }).click();
  await expect(
    page.getByText("Run cancelled. Slides that finished keep their results."),
  ).toBeVisible();
  await expect(tray(page)).toContainText("Running · 1");
  await expect(tray(page)).not.toContainText("CAMELYON tumor model v1.0");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(tray(page)).toContainText("CAMELYON tumor model v1.0");
});

test("a cancelled run stays cancelled once the 4 second Undo window has passed", async ({
  page,
}) => {
  await page.clock.install();
  await openFromIndex(page, "A job · cam");
  await page.getByRole("button", { name: "Resume now" }).click();
  await expect(
    page.getByRole("dialog", { name: /CAMELYON tumor model v1.0 · running/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel the run" }).click();
  await expect(
    page.getByText("Run cancelled. Slides that finished keep their results."),
  ).toBeVisible();
  await page.clock.fastForward(4100);
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  await expect(tray(page)).not.toContainText("CAMELYON tumor model v1.0");
});

test("the upload's end runs a model on the slides without results", async ({ page }) => {
  await signInAs(page, "DH");
  const errors = watchErrors(page);
  await page.goto(`/projects/${p07}/upload?scene=done`);
  const zone = page.getByTestId("no-results-zone");
  await expect(zone).toContainText("no results");
  await zone.getByRole("button", { name: "Run a model" }).click();
  await expect(runModel(page)).toBeVisible();
  await expect(runModel(page)).toContainText("About");
  await page.getByRole("button", { name: /Run on \d+ slides?/ }).click();
  await expect(runModel(page)).toBeHidden();
  await expect(tray(page)).toContainText("Starting");
  expect(errors).toEqual([]);
});

test("tissue types and scan quality appear under their outputs with their licences and start map runs", async ({
  page,
}) => {
  const sent = watchStarts(page);
  await page.goto(`/projects/${p07}/run-model?scene=pick`);
  const dialog = runModel(page);
  await expect(dialog.getByTestId("suits-tissue-types")).toHaveText(
    "Colorectal slides only, right about 88 percent of the time",
  );
  await expect(dialog.getByTestId("licence-tissue-types")).toHaveText(
    "Licence of Kather colorectal tissue types: CC BY 4.0, credit the authors",
  );
  await expect(dialog.getByTestId("suits-scan-quality")).toHaveText(
    "Finds folds and blur well, bubbles less so, dark spots are hidden",
  );
  await expect(dialog.getByTestId("licence-scan-quality")).toHaveText(
    "Licence of GrandQC: CC BY-NC-SA 4.0, non-commercial use only",
  );
  await dialog.getByRole("checkbox", { name: "Cell outlines" }).click();
  await expect(dialog.getByTestId("colon-typer")).toBeHidden();
  await dialog.getByRole("checkbox", { name: "Cell types" }).click();
  await dialog.getByRole("checkbox", { name: "The slides are colon tissue" }).click();
  await expect(dialog.getByTestId("colon-typer")).toContainText("HoVer-NeXt colon typer");
  await expect(dialog.getByTestId("licence-cell-types")).toHaveText(
    "Licence of HoVer-NeXt colon typer: CC BY-NC-SA 4.0, non-commercial use only",
  );
  await dialog.getByRole("checkbox", { name: "Tissue types" }).click();
  await dialog.getByRole("checkbox", { name: "Scan quality" }).click();
  await dialog.getByTestId("area-slide").click();
  await dialog.getByRole("button", { name: /Run on 2 slides/ }).click();
  await expect(dialog).toBeHidden();
  expect(sent.map((body) => body.parameters)).toEqual([
    {
      detector: { name: "pathosam-hovernext", version: "v1.2" },
      typer: { name: "hovernext-lizard", version: "v1.0" },
    },
    { detector: { name: "kather-resnet18", version: "v1.0" } },
    { detector: { name: "grandqc-artefacts", version: "v1.0" } },
  ]);
});

test("the ring in the top bar opens the tray from home", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Jobs, 2 running" }).click();
  await expect(tray(page)).toContainText("Upload into P07");
  await expect(tray(page)).toContainText("Paused at 38%");
  await expect(tray(page)).toContainText("HoVer-Net v2.1");
});
