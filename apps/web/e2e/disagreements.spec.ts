import { scenarioAdmin } from "@parfocal/api-client/fake";
import { expect, type Page, test } from "./a11y.ts";

const rt14 = "00000000-0000-4000-8007-000000000014";
const base = `/tasks/${rt14}`;

const badge = (page: Page) => page.getByTestId("fake-data-badge");

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) {
      errors.push(message.text());
    }
  });
  return errors;
}

const objectStage = (page: Page) => page.getByTestId("object-stage");

const goInApp = (page: Page, url: string) =>
  page.evaluate((target) => {
    window.history.pushState({}, "", target);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, url);

async function slideDrawn(page: Page, object?: string) {
  const stage = objectStage(page);
  await expect(stage).toHaveAttribute("data-layout", "object");
  await expect(stage.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 20_000,
  });
  await expect(stage.locator("canvas").first()).toBeVisible();
  await expect(page.locator('[data-slot="slide-still"]')).toHaveCount(0);
  await expect(stage.getByRole("toolbar", { name: "Tools" })).toHaveCount(0);
  await expect(stage.getByTestId("stage-inspector")).toHaveCount(0);
  if (object !== undefined) {
    await expect(stage.getByTestId("object-frame")).toHaveAttribute("data-object", object);
  }
}

const scenes: { path: string; persona: string; sees: string; dialog?: string }[] = [
  { path: "disagreements?stage=open", persona: "Daniel Hruška", sees: "0 resolved" },
  { path: "disagreements?stage=sent", persona: "Daniel Hruška", sees: "3 with the adjudicator" },
  { path: "adjudicate?stage=sent", persona: "Anna Kopecká", sees: "0 of 3 decided" },
  { path: "adjudicate?stage=adjudicated", persona: "Anna Kopecká", sees: "All 3 decided" },
  {
    path: "disagreements?stage=locked",
    persona: "Daniel Hruška",
    sees: "Simona Marková has 8 slides left",
  },
  {
    path: "sign-off?scene=blocked",
    persona: "Daniel Hruška",
    sees: "13 reviews not submitted",
    dialog: "Sign off RT-14",
  },
  {
    path: "sign-off?scene=ready",
    persona: "Daniel Hruška",
    sees: "2 objects left open on purpose",
    dialog: "Sign off RT-14",
  },
  {
    path: "sign-off?scene=ssofail",
    persona: "Daniel Hruška",
    sees: "Single sign-on did not answer",
    dialog: "Sign off RT-14",
  },
  {
    path: "sign-off?scene=signed",
    persona: "Daniel Hruška",
    sees: "sha256:8c1f…a90e",
    dialog: "Sign off RT-14",
  },
  {
    path: "sign-off?scene=amend",
    persona: "Daniel Hruška",
    sees: "Give a reason of at least 10 characters.",
    dialog: "Start Evaluation v2",
  },
  { path: "evaluation?scene=report", persona: "Daniel Hruška", sees: "Cells agreed" },
  { path: "evaluation?scene=arrange", persona: "Daniel Hruška", sees: "Outline" },
  {
    path: "evaluation?view=pdf",
    persona: "Daniel Hruška",
    sees: "evaluation_v1_report.pdf",
    dialog: "PDF preview",
  },
  {
    path: "evaluation?scene=retiredtpl",
    persona: "Daniel Hruška",
    sees: "This report keeps it. New tasks use v3.",
  },
  {
    path: "evaluation?scene=exportfail",
    persona: "Daniel Hruška",
    sees: "The PDF could not be made",
  },
];

for (const { path, persona, sees, dialog } of scenes) {
  test(`${path} opens on fake data as ${persona}`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`${base}/${path}`);
    await expect(page.getByText(sees).first()).toBeVisible();
    if (dialog) await expect(page.getByRole("dialog", { name: dialog })).toBeVisible();
    await expect(badge(page)).toContainText(persona);
    await expect(page.getByText(/^Placeholder\. The screen is built by/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("sign-off warns about open threads and still lets the researcher sign", async ({ page }) => {
  await page.goto(`${base}/sign-off?scene=ready`);
  const modal = page.getByRole("dialog", { name: "Sign off RT-14" });
  await expect(modal).toContainText("3 threads still open");
  await expect(modal).toContainText("3 on A1");
  await expect(modal).toContainText("they do not block signing");
  await expect(modal.getByRole("button", { name: /^Sign/ }).last()).toBeEnabled();
});

test("the sign-off page of a task signed before shows the signed state and opens the report", async ({
  page,
}) => {
  const rt09 = "00000000-0000-4000-8007-000000000009";
  await page.goto(`/tasks/${rt09}/sign-off`);
  const modal = page.getByRole("dialog", { name: "Sign off RT-09" });
  await expect(modal).toContainText("signed");
  await expect(modal).toContainText("Checksum");
  await modal.getByRole("button", { name: "Open the evaluation report" }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${rt09}/evaluation`));
});

test("the signed window downloads the three ticked files", async ({ page }) => {
  const rt09 = "00000000-0000-4000-8007-000000000009";
  await page.goto(`/tasks/${rt09}/sign-off`);
  const modal = page.getByRole("dialog", { name: "Sign off RT-09" });
  const names: string[] = [];
  page.on("download", (download) => names.push(download.suggestedFilename()));
  await modal.getByRole("button", { name: "Download 3 files" }).click();
  await expect.poll(() => names.length).toBe(3);
  expect(names.sort()).toEqual(["annotations.json", "decisions.csv", "report.pdf"]);
  await expect(page.getByText("3 files saved to Downloads")).toBeVisible();
});

test("the sign-off page of an annotate task says slides are signed off in the viewer", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const annotateTask = "00000000-0000-4000-8007-000000000021";
  await page.goto(`/tasks/${annotateTask}/sign-off`);
  await expect(page.getByTestId("sign-off-annotate")).toBeVisible();
  await page.getByRole("button", { name: "Open the task" }).click();
  await expect(page).toHaveURL(/\/slides\/[^/?]+\?.*mode=annotate.*tab=objects/);
  await expect(page.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 45_000,
  });
});

test("the report's Methods block says how the decisions were counted", async ({ page }) => {
  await page.goto(`${base}/evaluation?scene=report`);
  const methods = page.locator("[data-methods]").first();
  await expect(methods).toContainText("Reviewers answered in the Agree with the AI style.");
  await expect(methods).toContainText("The answers as given were");
});

test("no disagreements page reads a scene or offers a preview of another person's view", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open&scene=adjudicate`);
  await expect(page.getByRole("heading", { name: "Disagreements in RT-14" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview the adjudicator view" })).toHaveCount(0);
  await expect(badge(page)).toContainText("Daniel Hruška");
});

test("the disagreements stage draws the slide under the object", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await slideDrawn(page);
  await page.getByRole("button", { name: /^T4 / }).click();
  await slideDrawn(page, "T4");
  await expect(objectStage(page).getByTestId("object-frame")).toHaveAttribute("data-drawn", "1");
  await page.keyboard.press("l");
  await expect(objectStage(page).getByTestId("slide-stage")).not.toHaveAttribute(
    "data-tool",
    "ruler",
  );
});

test("an object whose reviewers drew different outlines draws each one over the AI outline", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T5 / }).click();
  await slideDrawn(page, "T5");
  const frame = objectStage(page).getByTestId("object-frame");
  await expect(frame).toHaveAttribute("data-outlines", "2");
  await expect(frame).toHaveAttribute("data-drawn", "3");
  const legend = page.getByTestId("outline-legend");
  await expect(legend).toContainText("outline differs");
  await expect(legend).toContainText("42% overlap");
  await expect(legend).toContainText("Lenka Malá");
  await expect(legend).toContainText("Simona Marková");
});

test("one reviewer's redraw and retype show in the queue and the outline can be settled", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T2·C88 / }).click();
  await expect(page.getByTestId("outline-legend")).toHaveCount(0);
  await expect(page.getByTestId("answer-redrawn")).toHaveCount(1);
  await expect(page.getByTestId("answer-retyped")).toHaveText("retyped to Tumor");
  await expect(page.getByTestId("queue-training-note")).toContainText("Disagree removes T2·C88");
  await expect(page.getByTestId("queue-mapping")).toContainText("leaves the training data");
  const settle = page.getByTestId("outline-settle");
  await expect(settle).toContainText("Lenka Malá");
  await settle.getByRole("button", { name: "Use this outline" }).click();
  await expect(settle).toHaveAttribute("data-settled", "picked");
});

test("only a retyped object offers to keep the reviewer's type, and it is kept", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T2·C88 / }).click();
  const decide = page.getByRole("complementary", { name: "Decide" });
  const keep = decide.getByTestId("queue-keep-type");
  await expect(keep).toHaveText("Keep with the reviewer's type");
  await expect(page.getByTestId("queue-training-note")).toContainText("counts T2·C88 as edited");
  await keep.click();
  await expect(decide.getByTestId("queue-keep-type")).toHaveCount(0);
  await page.getByRole("button", { name: /^T2·C88 / }).click();
  await expect(page.getByTestId("decision-kept-type")).toHaveText(
    "Kept with the reviewer's type, Tumor",
  );
  await expect(keep).toHaveAttribute("aria-pressed", "true");
});

test("a declined object shows the note and can go to someone else", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=declined`);
  await page.getByRole("button", { name: /^T4 / }).click();
  const decide = page.getByRole("complementary", { name: "Decide" });
  await expect(decide).toContainText("Not my area, ask Jan.");
  await expect(decide.getByRole("button", { name: "Send to someone else" })).toBeVisible();
});

test("an object redrawn after the decisions asks to look again", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=edited`);
  await page.getByRole("button", { name: /^T2 / }).click();
  await expect(page.getByText("after the reviewers decided")).toBeVisible();
});

test("Adjust the outline draws the settled outline in the queue and stays there", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T4 / }).click();
  await slideDrawn(page, "T4");
  const decide = page.getByRole("complementary", { name: "Decide" });
  await expect(decide.getByRole("button", { name: /myself in the viewer/ })).toHaveCount(0);
  await page
    .getByTestId("outline-settle")
    .getByRole("button", { name: "Adjust the outline" })
    .click();
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-editing", "T4");
  await page
    .getByTestId("outline-settle")
    .getByRole("button", { name: "Draw from scratch" })
    .click();
  const frame = objectStage(page).getByTestId("object-frame");
  await expect(frame).toHaveAttribute("data-drawing", "true");
  await expect(page.getByRole("button", { name: "Adjust the outline" })).toHaveCount(0);
  await expect(
    decide.getByRole("group", { name: "Your decision on T4" }).getByRole("button").first(),
  ).toBeDisabled();
  const drawn = page.waitForRequest(
    (request) =>
      request.method() === "PUT" && /\/disagreement-queue\/[^/]+\/T4\/outline$/.test(request.url()),
  );
  await drawOnStage(page);
  const body = (await drawn).postDataJSON() as { geometry: { type: string } };
  expect(body.geometry.type).toBe("Polygon");
  await expect(page.getByTestId("outline-settle")).toHaveAttribute("data-settled", "drawn");
  await expect(page.getByRole("heading", { name: "Disagreements in RT-14" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open T4 in the full viewer" })).toBeVisible();
});

test("the prototype index links the queue and the adjudication without scenes", async ({
  page,
}) => {
  await page.goto("/prototype");
  const screens = page.getByRole("list", { name: "Screens" });
  await expect(screens.getByRole("link", { name: /^Disagreements/ })).toHaveCount(1);
  await expect(screens.getByRole("link", { name: /^Sign-off/ })).toHaveCount(5);
  await expect(screens.getByRole("link", { name: /^Evaluation report/ })).toHaveCount(5);
  await screens.getByRole("link", { name: /^Adjudication/ }).click();
  await expect(page).toHaveURL(/\/adjudicate$/);
  await expect(page.getByText("Daniel asked you to decide")).toBeVisible();
});

test("the queue has no checkbox until Send several, which picks two rows and sends them", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  const decide = page.getByRole("complementary", { name: "Decide" });
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: /^T4 / }).click();
  await decide.getByRole("button", { name: "Ask an adjudicator" }).click();
  const single = page.getByRole("dialog", { name: "Send to an adjudicator" });
  await single.getByRole("combobox").fill("Anna");
  await single.getByRole("option", { name: /Anna Kopecká/ }).click();
  await single.getByRole("button", { name: /Send 1 object/ }).click();
  await expect(page.getByText("1 with the adjudicator")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  await page.getByRole("button", { name: "Send several" }).click();
  const bar = page.getByRole("region", { name: "Send several" });
  await expect(bar.getByText("0 picked")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /^Pick T4 on/ })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Pick T5 on A1 to send to an adjudicator" }).click();
  await page
    .getByRole("checkbox", { name: "Pick T1·C145 on A1 to send to an adjudicator" })
    .click();
  await expect(bar.getByText("2 picked")).toBeVisible();
  await bar.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(0);

  await page.getByRole("button", { name: "Send several" }).click();
  await page.getByRole("checkbox", { name: "Pick T5 on A1 to send to an adjudicator" }).click();
  await page
    .getByRole("checkbox", { name: "Pick T1·C145 on A1 to send to an adjudicator" })
    .click();
  await bar.getByRole("button", { name: "Send to an adjudicator" }).click();
  const modal = page.getByRole("dialog", { name: "Send to an adjudicator" });
  await modal.getByRole("combobox").fill("Anna");
  await modal.getByRole("option", { name: /Anna Kopecká/ }).click();
  await modal.getByRole("button", { name: /Send 2 objects/ }).click();
  await expect(page.getByText("3 with the adjudicator")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(bar).toHaveCount(0);
});

test("deciding a row moves on, and two rows go to Anna", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=open`);
  const decide = page.getByRole("complementary", { name: "Decide" });
  await page.getByRole("button", { name: /^T2 / }).click();
  const inDecide = decide.locator('[data-slot="object-id-tag"]').first();
  await expect(inDecide).toContainText("T2");
  await decide.getByRole("button", { name: /Disagree/ }).click();
  await expect(page.getByText("1 resolved")).toBeVisible();
  await expect(inDecide).not.toContainText("T2");
  await page.getByRole("button", { name: "Send several" }).click();
  await page.getByRole("checkbox", { name: "Pick T5 on A1 to send to an adjudicator" }).click();
  await page
    .getByRole("checkbox", { name: "Pick T1·C145 on A1 to send to an adjudicator" })
    .click();
  const bar = page.getByRole("region", { name: "Send several" });
  await expect(bar.getByText("2 picked")).toBeVisible();
  await bar.getByRole("button", { name: "Send to an adjudicator" }).click();
  const modal = page.getByRole("dialog", { name: "Send to an adjudicator" });
  await modal.getByRole("button", { name: /Send 2 objects/ }).click();
  await expect(modal.getByText("Pick who decides.").first()).toBeVisible();
  await modal.getByRole("combobox").fill("Anna");
  await modal.getByRole("option", { name: /Anna Kopecká/ }).click();
  await modal.getByRole("button", { name: /Send 2 objects/ }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText("2 with the adjudicator")).toBeVisible();
  await page.getByRole("button", { name: "Go to sign-off" }).click();
  await expect(page.getByRole("dialog", { name: "Sign off RT-14" })).toContainText(
    "disagreements not resolved",
  );
});

test("a queue resolves with decisions, three objects sent to Anna and two left open", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  const decide = page.getByRole("complementary", { name: "Decide" });
  const signOff = page.getByRole("button", { name: "Go to sign-off" });
  await expect(signOff).toHaveAttribute("title", "Sign-off lists what is still open");
  await page.getByRole("button", { name: /^T2 / }).click();
  await decide.getByRole("button", { name: /Agree/ }).click();
  await expect(page.getByText("1 resolved")).toBeVisible();
  await page.getByRole("button", { name: "Send several" }).click();
  for (const label of ["T4 on A1", "T5 on A1", "T1·C145 on A1"]) {
    await page.getByRole("checkbox", { name: `Pick ${label} to send to an adjudicator` }).click();
  }
  await page
    .getByRole("region", { name: "Send several" })
    .getByRole("button", { name: "Send to an adjudicator" })
    .click();
  const modal = page.getByRole("dialog", { name: "Send to an adjudicator" });
  await modal.getByRole("combobox").fill("Anna");
  await modal.getByRole("option", { name: /Anna Kopecká/ }).click();
  await modal.getByRole("button", { name: /Send 3 objects/ }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText("3 with the adjudicator")).toBeVisible();
  await page.getByRole("button", { name: /^T1·C212/ }).click();
  await decide.getByRole("button", { name: "Leave open" }).click();
  await page.getByRole("button", { name: /^T1 CMU-1-Small-Region-tumor_031/ }).click();
  await decide.getByRole("button", { name: "Leave open" }).click();
  await expect(signOff).toHaveAttribute("title", "Sign-off lists what is still open");
  await page.getByRole("button", { name: /^T2·C88/ }).click();
  await decide.getByRole("button", { name: /Disagree/ }).click();
  await expect(signOff).toHaveAttribute(
    "title",
    "Every object is decided, left open or with the adjudicator",
  );
  await expect(page.getByText("4 resolved · 3 with the adjudicator")).toBeVisible();
});

test("a signed off task opens a signed evaluation report, never a draft", async ({ page }) => {
  const rt09 = "00000000-0000-4000-8007-000000000009";
  await page.goto(`/tasks/${rt09}/evaluation`);
  await expect(page.getByText(/Signed by .* on /).first()).toBeVisible();
  await expect(page.getByText("Not signed yet.")).toHaveCount(0);
});

test("Daniel sends T4 to Anna, she decides it on the drawn slide, and sign-off shows it", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T4 / }).click();
  const decide = page.getByRole("complementary", { name: "Decide" });
  await decide.getByRole("button", { name: "Ask an adjudicator" }).click();
  const modal = page.getByRole("dialog", { name: "Send to an adjudicator" });
  await modal.getByRole("combobox").fill("Anna");
  await modal.getByRole("option", { name: /Anna Kopecká/ }).click();
  await modal.getByRole("button", { name: /Send 1 object/ }).click();
  await expect(page.getByText("1 with the adjudicator")).toBeVisible();

  await goInApp(page, `${base}/adjudicate`);
  await expect(badge(page)).toContainText("Anna Kopecká");
  await expect(page.getByText("0 of 1 decided").first()).toBeVisible();
  await slideDrawn(page);
  await page.getByRole("textbox", { name: /Note for the record/ }).fill("Reactive sinus");
  await page.getByRole("button", { name: /Disagree/ }).click();
  await expect(page.getByText(/All 1 decided/).first()).toBeVisible();

  await goInApp(page, `${base}/sign-off`);
  const signOff = page.getByRole("dialog", { name: "Sign off RT-14" });
  const rows = signOff.getByRole("list", { name: "Adjudications" });
  await expect(rows).toContainText("T4");
  await expect(rows).toContainText("Anna Kopecká");
  await expect(rows).toContainText("Disagree");
  await expect(rows).toContainText("Reactive sinus");
  await expect(rows).toContainText("Kept beside 2 reviewer decisions");
});

test("the evaluation lists each adjudication beside the reviewers' decisions", async ({ page }) => {
  await page.goto(`${base}/evaluation`);
  const rows = page.getByRole("list", { name: "Adjudications" });
  await expect(rows.getByRole("listitem")).toHaveCount(3);
  await expect(rows).toContainText("Anna Kopecká");
});

test("the adjudicator decides all three and the researcher sees them in the queue", async ({
  page,
}) => {
  await page.goto(`${base}/adjudicate?stage=sent`);
  await expect(page.getByText("Reviewer A", { exact: true })).toBeVisible();
  await expect(page.getByText("Lenka Malá")).toHaveCount(0);
  await expect(page.getByText("One reviewer asked for a second look, the other")).toBeVisible();
  await expect(page.getByText("Do you agree that T4 is tumor?")).toBeVisible();
  await page.keyboard.press("x");
  await expect(
    page.getByText("One reviewer agrees with the AI, the other disagrees"),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: /Note for the record/ })
    .fill("Crush artefact at the edge");
  await page.getByRole("button", { name: /Disagree/ }).click();
  await expect(page.getByText("Do you agree that this is a tumor cell?")).toBeVisible();
  await expect(page.getByText("Both reviewers disagree with the AI")).toBeVisible();
  await page.getByRole("button", { name: /Not sure/ }).click();
  await expect(page.getByText("All 3 decided. Daniel is told.")).toBeVisible();
  await goInApp(page, `${base}/disagreements`);
  await expect(page.getByText("3 resolved")).toBeVisible();
  const done = page.getByRole("row", { name: /T5/ });
  await expect(done).toContainText("Disagree");
  await expect(page.getByRole("row", { name: /T1·C145/ })).toContainText("Not sure");
});

test("the adjudicator opens the object on the whole slide in Review and comes back", async ({
  page,
}) => {
  await page.goto(`${base}/adjudicate?stage=sent`);
  await slideDrawn(page);
  const open = page.getByTestId("open-in-review");
  await expect(open).toHaveText("Open in Review");
  const object = (await objectStage(page).getAttribute("data-object")) ?? "";
  await open.click();
  await expect(page).toHaveURL(new RegExp(`task=${rt14}&mode=review&object=${object}`));
  await expect(page.getByTestId("live-top-bar")).toBeVisible();
  const back = page.getByTestId("viewer-back");
  await expect(back).toHaveText("Adjudication");
  await back.click();
  await expect(page).toHaveURL(new RegExp(`${base}/adjudicate`));
});

test("the adjudicator can go back to My work once everything is decided", async ({ page }) => {
  await page.goto(`${base}/adjudicate?stage=sent`);
  for (let at = 0; at < 3; at += 1) await page.getByRole("button", { name: /Agree/ }).click();
  await page.getByRole("button", { name: "Back to My work" }).click();
  await expect(page).toHaveURL(/\/my-work$/);
});

test("a password signs when single sign-on fails, and v2 needs a reason", async ({ page }) => {
  await page.goto(`${base}/sign-off?scene=ssofail`);
  const modal = page.getByRole("dialog", { name: "Sign off RT-14" });
  await modal.getByRole("button", { name: "Try again" }).click();
  await modal
    .getByRole("textbox", { name: /^Password for/ })
    .fill(scenarioAdmin.signInSecrets.password);
  await modal.getByRole("button", { name: /^Sign with password/ }).click();
  await expect(modal.getByText("Evaluation v1 · signed")).toBeVisible();
  await modal.getByRole("button", { name: "Start v2" }).click();
  const amend = page.getByRole("dialog", { name: "Start Evaluation v2" });
  await amend.getByRole("button", { name: /Start v2/ }).click();
  await expect(amend.getByText("Give a reason of at least 10 characters.").first()).toBeVisible();
  await amend.getByRole("textbox", { name: "Reason" }).fill("Measured again on deeper levels");
  await amend.getByRole("button", { name: /Start v2/ }).click();
  await expect(modal.getByText("Evaluation v2 · draft")).toBeVisible();
  await modal.getByRole("button", { name: /Open the evaluation report/ }).click();
  await expect(page).toHaveURL(/\/evaluation$/);
  await expect(
    page.getByRole("heading", { name: /Round 2 · CAMELYON tumor model v1.0/ }),
  ).toBeVisible();
});

test("a started v2 offers Sign v2, which opens the checks for v2", async ({ page }) => {
  await page.goto(`${base}/sign-off?scene=amend`);
  const amend = page.getByRole("dialog", { name: "Start Evaluation v2" });
  await amend.getByRole("textbox", { name: "Reason" }).fill("Measured again on deeper levels");
  await amend.getByRole("button", { name: /Start v2/ }).click();
  const modal = page.getByRole("dialog", { name: "Sign off RT-14" });
  await expect(modal.getByText("Evaluation v2 · draft")).toBeVisible();
  await expect(modal.getByRole("button", { name: "Start v2" })).toHaveCount(0);
  await modal.getByRole("button", { name: "Sign v2" }).click();
  await expect(page.getByRole("dialog", { name: "Sign off RT-14 · v2" })).toBeVisible();
});

test("the report arranges blocks, previews the PDF and keeps the arrangement", async ({ page }) => {
  await page.goto(`${base}/evaluation`);
  await page.getByRole("button", { name: "Arrange blocks and format" }).click();
  await expect(page).toHaveURL(/scene=arrange/);
  await page.getByRole("group", { name: "Block 1, Results" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Move down" }).first().click();
  await page.getByRole("button", { name: "Save for this task" }).click();
  await expect(page.getByText("Arranged for this task.").first()).toBeVisible();
  await page.getByRole("button", { name: "Preview the PDF" }).click();
  const preview = page.getByRole("dialog", { name: "PDF preview" });
  await preview.getByRole("button", { name: "Page 3" }).click();
  await expect(preview.getByText("3 / 3")).toBeVisible();
  await preview.getByRole("button", { name: "Close the preview" }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.getByText("Arranged for this task.").first()).toBeVisible();
});

async function drawOnStage(page: Page) {
  await objectStage(page).scrollIntoViewIfNeeded();
  const box = (await objectStage(page).boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  for (const [x, y] of [
    [0.4, 0.4],
    [0.6, 0.4],
    [0.6, 0.6],
    [0.4, 0.6],
  ] as const) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
  await expect(page.getByTestId("redraw-vertex")).toHaveCount(4);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("outline-editor")).toHaveAttribute("data-points", "4");
  await page.keyboard.press("Enter");
}

const outlineRequest = (page: Page, method: string, prefix: string) =>
  page.waitForRequest(
    (request) =>
      request.method() === method && new RegExp(`/${prefix}/[^/]+/T5/outline$`).test(request.url()),
  );

test("the owner picks one reviewer's outline for an object and undoes it", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T5 / }).click();
  await slideDrawn(page, "T5");
  const settle = page.getByTestId("outline-settle");
  await expect(settle).toHaveAttribute("data-settled", "none");
  const picked = outlineRequest(page, "PUT", "disagreement-queue");
  await settle.getByRole("button", { name: "Use this outline" }).first().click();
  expect(Object.keys((await picked).postDataJSON() as object)).toEqual(["from_user_id"]);
  await expect(settle).toHaveAttribute("data-settled", "picked");
  await expect(settle.getByRole("button", { name: "Settled" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const frame = objectStage(page).getByTestId("object-frame");
  await expect(frame).toHaveAttribute("data-outlines", "3");
  const cleared = outlineRequest(page, "DELETE", "disagreement-queue");
  await page.getByRole("button", { name: "Undo" }).click();
  await cleared;
  await expect(settle).toHaveAttribute("data-settled", "none");
  await expect(frame).toHaveAttribute("data-outlines", "2");
});

test("the owner draws a new outline for an object and undoes it", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T5 / }).click();
  await slideDrawn(page, "T5");
  const settle = page.getByTestId("outline-settle");
  await settle.getByRole("button", { name: "Adjust the outline" }).click();
  await settle.getByRole("button", { name: "Draw from scratch" }).click();
  const frame = objectStage(page).getByTestId("object-frame");
  await expect(frame).toHaveAttribute("data-drawing", "true");
  const drawn = outlineRequest(page, "PUT", "disagreement-queue");
  await drawOnStage(page);
  const body = (await drawn).postDataJSON() as {
    geometry: { type: string; coordinates: number[][][] };
  };
  expect(body.geometry.type).toBe("Polygon");
  expect(body.geometry.coordinates[0]).toHaveLength(5);
  await expect(settle).toHaveAttribute("data-settled", "drawn");
  await expect(frame).toHaveAttribute("data-drawing", "false");
  await expect(settle).toContainText("A new outline is settled.");
  const cleared = outlineRequest(page, "DELETE", "disagreement-queue");
  await page.getByRole("button", { name: "Undo" }).click();
  await cleared;
  await expect(settle).toHaveAttribute("data-settled", "none");
});

test("the adjudicator picks a reviewer's outline by letter, draws a new one and undoes it", async ({
  page,
}) => {
  await page.goto(`${base}/adjudicate?stage=sent`);
  await expect(page.getByText("Do you agree that T4 is tumor?")).toBeVisible();
  await page.keyboard.press("x");
  await slideDrawn(page);
  await expect(objectStage(page)).toHaveAttribute("data-object", "T5");
  const settle = page.getByTestId("outline-settle");
  await expect(settle).toContainText("Outline of reviewer A");
  await expect(settle).toContainText("Outline of reviewer B");
  await expect(page.getByText("Lenka Malá")).toHaveCount(0);
  const picked = outlineRequest(page, "PUT", "adjudication");
  await settle.getByRole("button", { name: "Use this outline" }).last().click();
  expect((await picked).postDataJSON()).toEqual({ reviewer: "B" });
  await expect(settle).toHaveAttribute("data-settled", "picked");
  await settle.getByRole("button", { name: "Adjust the outline" }).click();
  await settle.getByRole("button", { name: "Draw from scratch" }).click();
  const drawn = outlineRequest(page, "PUT", "adjudication");
  await drawOnStage(page);
  expect(Object.keys((await drawn).postDataJSON() as object)).toEqual(["geometry"]);
  await expect(settle).toHaveAttribute("data-settled", "drawn");
  const back = outlineRequest(page, "PUT", "adjudication");
  await page.getByRole("button", { name: "Undo" }).click();
  expect((await back).postDataJSON()).toEqual({ reviewer: "B" });
  await expect(settle).toHaveAttribute("data-settled", "picked");
});

test("decision keys wait while the adjudicator draws and Finish outline closes the outline", async ({
  page,
}) => {
  await page.goto(`${base}/adjudicate?stage=sent`);
  await expect(page.getByText("Do you agree that T4 is tumor?")).toBeVisible();
  await page.keyboard.press("x");
  await slideDrawn(page);
  await expect(objectStage(page)).toHaveAttribute("data-object", "T5");
  const settle = page.getByTestId("outline-settle");
  await settle.getByRole("button", { name: "Adjust the outline" }).click();
  const finish = settle.getByRole("button", { name: "Finish outline" });
  await expect(finish).toBeDisabled();
  await objectStage(page).scrollIntoViewIfNeeded();
  const box = (await objectStage(page).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  for (const [x, y] of [
    [0.4, 0.4],
    [0.6, 0.4],
    [0.6, 0.6],
    [0.5, 0.7],
    [0.4, 0.6],
  ] as const) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
  }
  await expect(page.getByTestId("redraw-layer")).toHaveAttribute("data-points", "5");
  await page.keyboard.press("k");
  await page.keyboard.press("x");
  await expect(page.getByTestId("redraw-layer")).toHaveAttribute("data-points", "5");
  await expect(objectStage(page)).toHaveAttribute("data-object", "T5");
  await expect(page.getByRole("banner").getByText("1 of 3 decided")).toBeVisible();
  const drawn = outlineRequest(page, "PUT", "adjudication");
  await finish.click();
  await settle.getByRole("button", { name: "Done" }).click();
  expect(Object.keys((await drawn).postDataJSON() as object)).toEqual(["geometry"]);
  await expect(settle).toHaveAttribute("data-settled", "drawn");
  await expect(page.getByTestId("redraw-layer")).toHaveCount(0);
});

const queueSizes = [
  { name: "narrow", width: 1024, height: 700 },
  { name: "wide", width: 1600, height: 900 },
] as const;

const longSlide = "CMU-1-Small-Region-tumor_031.svs";

for (const size of queueSizes) {
  for (const style of ["agree", "certainty"] as const) {
    test(`the Decide panel keeps its chip and ${style} buttons inside it on a ${size.name} window`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(`${base}/disagreements?stage=open&style=${style}`);
      await page.getByRole("button", { name: /^T1 CMU-1-Small-Region/ }).click();
      const panel = page.getByRole("complementary", { name: "Decide" });
      const group = panel.getByRole("group", { name: "Your decision on T1" });
      const buttons = group.getByRole("button");
      await expect(buttons).toHaveCount(style === "certainty" ? 5 : 3);
      const heading = panel.locator('[data-slot="object-id-tag"]').first();
      await expect(heading).toContainText(longSlide);
      const chip = panel.locator('[data-slot="status-tag"]').first();
      await expect(chip).toBeVisible();
      const outer = await panel.boundingBox();
      if (outer === null) throw new Error("the Decide panel has no box");
      const targets = [heading, chip, ...(await buttons.all())];
      for (const target of targets) {
        const box = await target.boundingBox();
        if (box === null) throw new Error("a Decide panel part has no box");
        expect(box.x).toBeGreaterThanOrEqual(outer.x - 0.5);
        expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
      }
      const overflow = await panel.evaluate((element) => ({
        panel: element.scrollWidth - element.clientWidth,
        buttons: [...element.querySelectorAll("button")].map(
          (button) => button.scrollWidth - button.clientWidth,
        ),
      }));
      expect(overflow.panel).toBeLessThanOrEqual(0);
      for (const extra of overflow.buttons) expect(extra).toBeLessThanOrEqual(0);
      const view = await page.evaluate(() => {
        const root = document.documentElement;
        const main = document.querySelector("main");
        return [
          root.scrollWidth - root.clientWidth,
          main ? main.scrollWidth - main.clientWidth : 0,
        ];
      });
      expect(view).toEqual([0, 0]);
      await expect(heading).toHaveAttribute("title", `T1 on ${longSlide}`);
    });
  }
}

test("the adjudicator opens her task from the queue row in one click and decides", async ({
  page,
}) => {
  await page.goto(`${base}/disagreements?stage=sent&as=AK`);
  await page.getByRole("button", { name: /^T4 / }).click();
  const decide = page.getByRole("complementary", { name: "Decide" });
  const link = decide.getByRole("link", { name: /as the adjudicator/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${base}/adjudicate`));
  await expect(page.getByText("0 of 3 decided").first()).toBeVisible();
  await slideDrawn(page);
  await page.getByRole("button", { name: /Disagree/ }).click();
  await expect(page.getByText("1 of 3 decided").first()).toBeVisible();
});

test("a researcher who is not the adjudicator gets no link on the sent row", async ({ page }) => {
  await page.goto(`${base}/disagreements?stage=sent`);
  await page.getByRole("button", { name: /^T4 / }).click();
  const decide = page.getByRole("complementary", { name: "Decide" });
  await expect(decide.getByText(/decides/)).toBeVisible();
  await expect(decide.getByRole("link", { name: /as the adjudicator/ })).toHaveCount(0);
});

test("the Decide panel keeps a long slide name inside itself", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 700 });
  await page.goto(`${base}/disagreements?stage=open`);
  await page.getByRole("button", { name: /^T1 CMU-1-Small-Region/ }).click();
  const panel = page.getByRole("complementary", { name: "Decide" });
  const tag = panel.locator('[data-slot="object-id-tag"]').first();
  await expect(tag).toContainText(longSlide);
  const outer = await panel.boundingBox();
  const box = await tag.boundingBox();
  if (outer === null || box === null) throw new Error("nothing to measure");
  expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
});
