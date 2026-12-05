import { expect, type Page, test } from "./a11y.ts";

const person = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

const row = (page: Page, code: string, name: string) =>
  person(page, name).getByRole("region", { name: new RegExp(`^${code} · `) });

const openTasks = async (page: Page, name: string) => {
  const toggle = person(page, name).getByRole("button", { name: /tasks?$/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
};

const openAll = async (page: Page) => {
  await expect(page.locator('[data-slot="person-block"]').first()).toBeVisible();
  const closed = page
    .locator('[data-slot="person-block"]')
    .getByRole("button", { expanded: false, name: /tasks?$/ });
  while ((await closed.count()) > 0) await closed.first().click();
};

const toast = (page: Page) => page.locator('[data-slot="toast"]');

test("every Team scene opens on fake data as Daniel Hruška", async ({ page }) => {
  const scenes: { scene: string; shows: string; dialog?: string }[] = [
    { scene: "open", shows: "2 open tasks · 1 reviewer behind" },
    { scene: "nudge", shows: "4 of 12 slides done", dialog: "Nudge" },
    { scene: "reassign", shows: "The 8 slides not started", dialog: "Reassign slides" },
    { scene: "sent", shows: "3 open tasks" },
    { scene: "signoff", shows: "8 slides left · about 2 h 8 min" },
    { scene: "overdue", shows: "Due Fri 23 Oct · overdue by 1 day" },
    { scene: "away", shows: "RT-15 waits for Anna. Reassign if it cannot." },
    {
      scene: "partial",
      shows: "4 slides already have Simona's decisions",
      dialog: "Reassign slides",
    },
  ];
  for (const { scene, shows, dialog } of scenes) {
    await page.goto(`/team?scene=${scene}`);
    await expect(
      page.getByRole("heading", { name: "Team", exact: true, includeHidden: true }),
    ).toBeVisible();
    await openAll(page);
    await expect(page.getByText(shows).first()).toBeVisible();
    if (dialog) await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
    await expect(page.getByTestId("fake-data-badge")).toContainText("Daniel Hruška");
  }
});

test("the scenes set their state like the mock", async ({ page }) => {
  await page.goto("/team?scene=sent");
  await expect(row(page, "RT-16", "Lenka Malá")).toHaveAttribute("data-highlight", "true");
  await expect(row(page, "RT-16", "Lenka Malá")).toContainText("told just now");

  await page.goto("/team?scene=signoff");
  await expect(row(page, "RT-14", "Simona Marková")).toHaveAttribute("data-highlight", "true");

  await page.goto("/team?scene=overdue");
  await openAll(page);
  await expect(row(page, "RT-14", "Lenka Malá")).toContainText("Behind");
  await expect(page.getByText("2 reviewers behind · 1 overdue")).toBeVisible();

  await page.goto("/team?scene=away");
  await openAll(page);
  const anna = row(page, "RT-15", "Anna Kopecká");
  await expect(anna).toContainText("until Mon 19 Oct");
  await expect(anna.getByRole("button", { name: "Nudge" })).toHaveCount(0);

  await page.goto("/team?scene=partial");
  const dialog = page.getByRole("dialog", { name: "Reassign slides" });
  await expect(dialog).toContainText("Jan Růžička");
  await expect(dialog.getByRole("button", { name: /Reassign 12 slides/ })).toBeEnabled();
});

test("the person blocks show every status word", async ({ page }) => {
  const words = ["On track", "Behind", "Not started", "Away", "Done"];
  const seen = new Set<string>();
  const collect = async () => {
    const rows = page.locator('[data-slot="person-task-line"]');
    await expect(rows.first()).toBeVisible();
    for (const text of await rows.allInnerTexts()) {
      for (const word of words) if (text.includes(word)) seen.add(word);
    }
  };
  for (const scene of ["away", "sent", "overdue", "open"]) {
    await page.goto(`/team?scene=${scene}`);
    await openAll(page);
    await collect();
  }
  await page.goto("/team");
  await openTasks(page, "Simona Marková");
  await row(page, "RT-14", "Simona Marková").getByRole("button", { name: "Reassign" }).click();
  const dialog = page.getByRole("dialog", { name: "Reassign slides" });
  await dialog.getByRole("combobox", { name: "To" }).fill("Jan");
  await dialog.getByRole("option", { name: /Jan Růžička/ }).click();
  await dialog.getByRole("button", { name: /Reassign 8 slides/ }).click();
  await expect(row(page, "RT-14", "Simona Marková")).toContainText("all 4 submitted");
  await openAll(page);
  await collect();
  expect([...seen].sort()).toEqual([...words].sort());
});

test("Team lists one block per reviewer with their open slides across tasks", async ({ page }) => {
  await page.goto("/team");
  const blocks = page.locator('[data-slot="person-block"]');
  await expect(blocks.first()).toBeVisible();
  const names = await blocks.evaluateAll((items) =>
    items.map((item) => item.getAttribute("aria-label")),
  );
  expect(new Set(names).size).toBe(names.length);
  const simona = person(page, "Simona Marková");
  await expect(simona).toContainText("8 slides left");
  await expect(simona.getByRole("button", { name: /tasks?$/ })).toBeVisible();
  await openTasks(page, "Simona Marková");
  await expect(row(page, "RT-14", "Simona Marková")).toContainText("Behind");
});

test("Nudge sends, marks the row and Undo takes it back", async ({ page }) => {
  await page.goto("/team");
  await openTasks(page, "Simona Marková");
  const simona = row(page, "RT-14", "Simona Marková");
  await simona.getByRole("button", { name: "Nudge" }).click();
  const dialog = page.getByRole("dialog", { name: "Nudge" });
  await expect(dialog.getByRole("textbox", { name: "Message" })).toHaveValue(
    "Hi Simona, RT-14 is due Fri 23 Oct and 8 slides are left. Could you fit some in this week?",
  );
  await dialog.getByRole("button", { name: /Send/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(toast(page)).toContainText("Nudge sent to Simona Marková");
  await expect(simona).toContainText("nudged just now");
  await expect(simona.getByRole("button", { name: "Nudge" })).toHaveCount(0);
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(simona).not.toContainText("nudged just now");
  await expect(simona.getByRole("button", { name: "Nudge" })).toBeVisible();
});

test("an empty nudge cannot be sent", async ({ page }) => {
  await page.goto("/team?scene=nudge");
  const dialog = page.getByRole("dialog", { name: "Nudge" });
  await dialog.getByRole("textbox", { name: "Message" }).fill("");
  await expect(dialog.getByText("Write a message to send.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Send/ })).toBeDisabled();
});

test("Reassign moves the slides not started to a new row and Undo puts them back", async ({
  page,
}) => {
  await page.goto("/team");
  await openTasks(page, "Simona Marková");
  await row(page, "RT-14", "Simona Marková").getByRole("button", { name: "Reassign" }).click();
  const dialog = page.getByRole("dialog", { name: "Reassign slides" });
  await expect(dialog.getByText("Pick who takes the slides.")).toBeVisible();
  await dialog.getByRole("combobox", { name: "To" }).fill("Jan");
  await dialog.getByRole("option", { name: /Jan Růžička/ }).click();
  await dialog.getByRole("button", { name: /Reassign 8 slides/ }).click();
  await expect(toast(page)).toContainText(
    "8 slides of RT-14 moved to Jan Růžička. Both are told by email.",
  );
  await openTasks(page, "Jan Růžička");
  await expect(row(page, "RT-14", "Jan Růžička")).toContainText("told just now");
  await expect(row(page, "RT-14", "Simona Marková")).toContainText("all 4 submitted");
  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(person(page, "Jan Růžička").getByRole("region", { name: /^RT-14 · / })).toHaveCount(
    0,
  );
  await expect(row(page, "RT-14", "Simona Marková")).toContainText("Behind");
});

test("Nudge all behind asks in the button, then nudges everyone behind", async ({ page }) => {
  await page.goto("/team");
  await page.getByRole("button", { name: "Nudge all behind" }).click();
  await expect(page.getByText("Nudge Simona?")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Nudge all behind" }).click();
  await page.getByRole("button", { name: "Yes, nudge" }).click();
  await expect(toast(page)).toContainText("Nudge sent to Simona Marková");
  await openTasks(page, "Simona Marková");
  await expect(row(page, "RT-14", "Simona Marková")).toContainText("nudged just now");
  const button = page.getByRole("button", { name: "Nudge all behind" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("title", "Everyone behind was nudged");
});

test("the filters narrow the people and clear", async ({ page }) => {
  await page.goto("/team");
  await page.getByRole("combobox", { name: "Person" }).click();
  await page.getByRole("option", { name: "Anna Kopecká" }).click();
  await expect(person(page, "Simona Marková")).toHaveCount(0);
  await expect(person(page, "Anna Kopecká")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(person(page, "Simona Marková")).toBeVisible();
});

test("the search finds a person by name and a task by its code", async ({ page }) => {
  await page.goto("/team");
  const search = page.getByRole("searchbox", { name: "Search people, tasks or projects" });
  await search.fill("anna");
  await expect(person(page, "Anna Kopecká")).toBeVisible();
  await expect(person(page, "Simona Marková")).toHaveCount(0);
  await search.fill("RT-14");
  await expect(person(page, "Simona Marková")).toBeVisible();
  await expect(page.getByText(/of \d+ people/)).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(search).toHaveValue("");
});

test("a status chip keeps only the people in that state", async ({ page }) => {
  await page.goto("/team");
  await page.getByTestId("team-status-behind").click();
  await expect(page).toHaveURL(/status=behind/);
  const shown = page.locator('[data-slot="person-block"]');
  for (const block of await shown.all()) await expect(block).toContainText("Behind");
  await page.getByTestId("team-status-behind").click();
  await expect(page).not.toHaveURL(/status=/);
});

test("a filter that matches nothing says so and clears", async ({ page }) => {
  await page.goto("/team?reviewer=00000000-0000-4000-8001-000000000004");
  await expect(page.getByText("No person matches these filters.")).toBeVisible();
  await page
    .locator('[data-slot="team-no-match"]')
    .getByRole("button", { name: "Clear filters" })
    .click();
  await expect(person(page, "Simona Marková")).toBeVisible();
});

test("the old Done tab and done scene land on My work", async ({ page }) => {
  await page.goto("/team?tab=done");
  await expect(page).toHaveURL(/\/my-work$/);
  await page.goto("/team?scene=done");
  await expect(page).toHaveURL(/\/my-work$/);
});

for (const width of [1280, 1024]) {
  for (const theme of ["light", "dark"] as const) {
    test(`task rows under a person line up and stand apart at ${width} px in ${theme}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      await page.goto("/team?scene=overdue");
      await openAll(page);
      const rows = page.locator('[data-slot="person-task-line"]');
      await expect(rows.first()).toBeVisible();
      await expect(rows.first().getByTestId("task-viewer-links").first()).toBeVisible();
      const measured = await rows.evaluateAll((items) =>
        items.map((item) => {
          const cells = [...(item.firstElementChild?.children ?? [])];
          const box = item.getBoundingClientRect();
          const style = getComputedStyle(item);
          const link = item.querySelector('[data-testid="task-viewer-links"] a');
          const linkStyle = link ? getComputedStyle(link) : null;
          const overlaps = cells.some((cell, index) =>
            cells.slice(index + 1).some((other) => {
              const a = cell.getBoundingClientRect();
              const b = other.getBoundingClientRect();
              return (
                a.left < b.right - 1 &&
                b.left < a.right - 1 &&
                a.top < b.bottom - 1 &&
                b.top < a.bottom - 1
              );
            }),
          );
          const grids = [
            item.firstElementChild,
            item.closest('[data-slot="person-block"]')?.firstElementChild,
          ];
          const spills = grids.some((grid) =>
            [...(grid?.children ?? [])].some((cell) => {
              const limit = cell.getBoundingClientRect().right + 1;
              return [...cell.querySelectorAll("*")].some(
                (node) => node.getBoundingClientRect().right > limit,
              );
            }),
          );
          return {
            title: cells[0]?.getBoundingClientRect().width,
            spills,
            due: cells[1]?.getBoundingClientRect().left,
            progress: cells[2]?.getBoundingClientRect().left,
            status: cells[3]?.getBoundingClientRect().left,
            right: Math.round(box.right),
            edge:
              parseFloat(style.borderTopWidth) > 0 && style.borderTopColor !== "rgba(0, 0, 0, 0)",
            linkEdge: linkStyle
              ? parseFloat(linkStyle.borderTopWidth) > 0 &&
                linkStyle.borderTopColor !== "rgba(0, 0, 0, 0)"
              : true,
            overlaps,
            wide: document.documentElement.scrollWidth > window.innerWidth,
          };
        }),
      );
      expect(measured.length).toBeGreaterThan(2);
      for (const m of measured) {
        expect(m.edge).toBe(true);
        expect(m.linkEdge).toBe(true);
        expect(m.overlaps).toBe(false);
        expect(m.spills).toBe(false);
        expect(m.title).toBeGreaterThan(150);
        expect(m.wide).toBe(false);
        expect(m.due).toBe(measured[0]?.due);
        expect(m.progress).toBe(measured[0]?.progress);
        expect(m.status).toBe(measured[0]?.status);
      }
    });
  }
}
