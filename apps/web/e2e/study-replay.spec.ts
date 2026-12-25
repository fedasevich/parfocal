import { decodePng } from "@parfocal/golden-images";
import { pilotTasks } from "../src/study/study-model.ts";
import { expect, type Page, test } from "./a11y.ts";
import { inspectRecording } from "./recorded-text.ts";

test.use({ viewport: { width: 1280, height: 900 } });

const secret = "Katerina Novotna 1970-01-01";
const secretWords = ["Katerina", "Novotna", "1970-01"];

const startTask = (page: Page) => page.getByRole("button", { name: "Start task" }).click();

async function startSessionFor(page: Page, participant: string) {
  await page.getByLabel("Participant code").fill(participant);
  await page.getByRole("button", { name: "Start session" }).click();
}

const stageReady = (task: Page) =>
  expect(task.getByTestId("slide-stage")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });

async function openFirstTaskSlide(page: Page) {
  const popup = page.waitForEvent("popup");
  await startTask(page);
  const task = await popup;
  await task.getByTestId("slide-row").filter({ hasText: "tumor_044" }).click();
  await expect(page.getByTestId("study-task-card")).toContainText("2/10", { timeout: 30_000 });
  return task;
}

const storedTrace = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open("parfocal-study-trace", 1);
        open.onerror = () => reject(new Error("The trace store did not open"));
        open.onsuccess = () => {
          const request = open.result
            .transaction("batches", "readonly")
            .objectStore("batches")
            .getAll();
          request.onsuccess = () => resolve(JSON.stringify(request.result));
          request.onerror = () => reject(new Error("The trace store did not read"));
        };
      }),
  );

const timeOf = async (page: Page) =>
  Number(await page.getByTestId("replay-playhead").getAttribute("data-time"));

async function clickStrip(page: Page, share: number) {
  const strip = page.getByTestId("replay-strip");
  const box = await strip.boundingBox();
  if (box === null) throw new Error("The strip has no box");
  await strip.click({ position: { x: box.width * share, y: 12 } });
}

const screenOf = (page: Page) => page.getByTestId("replay-screen").frameLocator("iframe");

async function startStudy(page: Page) {
  await page.goto("/study/console");
  await page.getByLabel("Task set JSON").fill(JSON.stringify(pilotTasks));
  await page.getByRole("button", { name: "Save tasks" }).click();
}

const openReplay = async (page: Page) => {
  await page.locator('[data-testid^="study-replay-"]').first().click();
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-ready", "true");
};

async function paintedShare(page: Page): Promise<number> {
  const host = screenOf(page).getByTestId("slide-host").first();
  const { width, height, data } = decodePng(await host.screenshot());
  let coloured = 0;
  for (let at = 0; at < data.length; at += 4) {
    const channels = [data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0];
    if (Math.max(...channels) - Math.min(...channels) > 15) coloured += 1;
  }
  return coloured / (width * height);
}

test("a recorded session replays the slide and the screen of the moment under the playhead", async ({
  page,
}) => {
  test.setTimeout(180_000);
  test.info().annotations.push({
    type: "skip-axe",
    description: "axe cannot enter the sandboxed replay frame",
  });
  await startStudy(page);
  await expect(page.getByTestId("study-recorder-warning")).toHaveCount(0);
  await startSessionFor(page, "P1");
  const task = await openFirstTaskSlide(page);
  await startTask(page);
  await stageReady(task);
  await task.evaluate((value) => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div id="e2e-probe" style="position:fixed;left:300px;bottom:0;z-index:99"><input id="e2e-name" type="text" value="${value}" /><button id="e2e-silent" type="button">Nothing</button><div id="e2e-dead">Plain text</div><b id="e2e-clock"></b></div>`,
    );
  }, secret);
  await task.locator("#e2e-name").pressSequentially(secret);
  await task.locator("#e2e-silent").click();
  await task.locator("#e2e-dead").click();
  await task.waitForTimeout(1500);
  await task.evaluate(() => {
    window.setInterval(() => {
      const clock = document.querySelector("#e2e-clock");
      if (clock !== null) clock.textContent = String(Date.now());
    }, 100);
  });
  const quietFrom = Date.now() + 1000;
  await task.waitForTimeout(3000);
  const quietTo = Date.now();
  await task.reload();
  await stageReady(task);
  await task.mouse.move(500, 400);
  await task.mouse.wheel(0, -240);
  await task.waitForTimeout(2500);
  await task.keyboard.press("g");
  await task.keyboard.press("2");
  await expect(page.getByTestId("study-task-card")).toContainText("3/10", { timeout: 30_000 });
  await page.waitForTimeout(1500);
  await startTask(page);
  await task.waitForTimeout(1500);

  const stored = await storedTrace(page);
  expect(stored).toContain("Plain text");
  const report = inspectRecording(await storedEvents(page), secretWords);
  expect(report.leaks).toEqual([]);
  expect(report.strayImages).toEqual([]);
  expect(report.images.length).toBeGreaterThan(1);
  expect(new Set(report.images.map((image) => image.host))).toEqual(new Set(["slide-host"]));
  const events = await storedEvents(page);
  const pictureTimes = events.filter((event) => event.k === "picture").map((event) => event.t);
  expect(pictureTimes.length).toBeGreaterThan(1);
  expect(pictureTimes.filter((t) => t > quietFrom && t < quietTo)).toEqual([]);
  const origin = events[0]?.t ?? 0;
  const at = (kind: string, last = false) => {
    const found = events.filter((event) => event.k === kind);
    return ((last ? found.at(-1) : found[0])?.t ?? origin) - origin;
  };

  await openReplay(page);
  const strip = page.getByTestId("replay-strip");
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-source", "recording");
  await expect(strip).toHaveAttribute("data-reloads", "1");
  await expect(strip).not.toHaveAttribute("data-dead-clicks", "0");
  await expect(strip).not.toHaveAttribute("data-silent-control-clicks", "0");
  await expect(page.getByTestId("replay-chip-t1")).toContainText("Done");

  const total = Number(await strip.getAttribute("aria-valuemax"));
  const silentClick = events.filter((event) => event.k === "click").at(-1);
  const during = (silentClick?.t ?? origin) - origin + 3000;
  await clickStrip(page, during / total);
  expect(Math.abs((await timeOf(page)) - during)).toBeLessThan(total / 200);
  const shown = Number(await screenOf(page).locator("#e2e-clock").innerText());
  expect(Math.abs(shown - origin - (await timeOf(page)))).toBeLessThan(400);

  const map = page.getByTestId("replay-camera");
  const zoomedIn = events.filter(
    (event) => event.k === "camera" && event.t - origin > at("load", true),
  );
  expect(zoomedIn.length).toBeGreaterThan(0);
  await clickStrip(page, ((zoomedIn.at(-1)?.t ?? origin) - origin + 1000) / total);
  await expect(map.getByTestId("slide-thumb")).toBeVisible();
  const overview = map.getByTestId("slide-thumb");
  await expect(overview).toHaveAttribute("src", /\/api\/tenant\/study-slides\//);
  await expect
    .poll(() => overview.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.getByTestId("replay-slide-name")).toContainText("tumor_044");
  await expect(page.getByTestId("replay-magnification")).toHaveText(/^[\d.]+×$/);
  await expect.poll(() => paintedShare(page)).toBeGreaterThan(0.5);

  const taskEdge = (taskId: string, edge: string) =>
    (events.find((event) => event.taskId === taskId && event.edge === edge)?.t ?? origin) - origin;
  await clickStrip(page, (taskEdge("t2", "end") + taskEdge("t3", "start")) / 2 / total);
  await expect(page.getByTestId("replay-segment")).toHaveText("Between task 2 and task 3");
  await expect(page.getByTestId("replay-task")).toHaveAttribute("data-segment", "gap");
  await expect(page.getByTestId("replay-gap-names")).toContainText("Between task 2 and task 3");
  await expect(page.getByTestId("replay-task-count")).toContainText("3 of the 10 tasks");
  expect(await page.getByTestId("replay-tick").count()).toBeGreaterThanOrEqual(3);

  await page.getByTestId("replay-chip-t1").click();
  await expect(page.getByTestId("replay-segment")).toHaveText("Task 1 of 10");
  await expect(map).toHaveCount(0);
});

test("a name typed anywhere and pictures from other places never reach a stored part", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await startStudy(page);
  await startSessionFor(page, "P1");
  const popup = page.waitForEvent("popup");
  await startTask(page);
  const task = await popup;
  await expect(task.getByTestId("slide-row").first()).toBeVisible({ timeout: 30_000 });
  await task.evaluate((value) => {
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div style="position:fixed;left:0;bottom:0;z-index:99"><div data-private><canvas id="e2e-private" width="200" height="40"></canvas></div><canvas id="e2e-plain" width="200" height="40"></canvas><video id="e2e-video" muted width="60" height="40"></video><img id="e2e-image" width="60" height="40" alt="" /><textarea id="e2e-note"></textarea><div id="e2e-rich" contenteditable="true">x</div><p id="e2e-echo"></p></div>`,
    );
    const plain = document.querySelector<HTMLCanvasElement>("#e2e-plain");
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>("#e2e-private, #e2e-plain")) {
      let step = 0;
      window.setInterval(() => {
        const context = canvas.getContext("2d");
        if (context === null) return;
        step += 1;
        context.fillStyle = `hsl(${step * 20} 80% 60%)`;
        context.fillRect(0, 0, 200, 40);
        context.fillStyle = "black";
        context.fillText(value, 4, 20);
      }, 200);
    }
    const image = document.querySelector<HTMLImageElement>("#e2e-image");
    const video = document.querySelector<HTMLVideoElement>("#e2e-video");
    if (plain !== null && image !== null && video !== null) {
      image.src = plain.toDataURL();
      image.style.backgroundImage = `url("${plain.toDataURL("image/webp")}")`;
      video.srcObject = plain.captureStream(5);
      void video.play();
    }
    for (const field of document.querySelectorAll("#e2e-note, #e2e-rich"))
      field.addEventListener("input", () => {
        const echo = document.querySelector("#e2e-echo");
        const typed = field instanceof HTMLTextAreaElement ? field.value : field.textContent;
        if (echo !== null) echo.textContent = `Nothing matches ${typed ?? ""}`;
      });
  }, secret);
  await task.locator("#e2e-note").pressSequentially(secret);
  await task.locator("#e2e-rich").pressSequentially(secret);
  await task.waitForTimeout(500);
  const search = await task.evaluate(() => `${location.origin}/search`);
  await task.goto(search);
  const field = task.getByLabel("Search everything");
  await field.fill("Katerina Novotna");
  await expect(task).toHaveURL(/q=Katerina/);
  await expect(task.getByText('Nothing matches "Katerina Novotna"')).toBeVisible();
  await task.waitForTimeout(2500);
  await task.reload();
  await task.waitForTimeout(2500);

  await expect
    .poll(() => storedTrace(page), { timeout: 90_000, intervals: [2000] })
    .toMatch(/"path":"\/search\?[^"]*q=/);
  const report = inspectRecording(await storedEvents(page), secretWords);
  expect(report.leaks).toEqual([]);
  expect(report.strayImages).toEqual([]);
});

const origin = 1_800_000_000_000;
const seconds = (value: number) => origin + value * 1000;
const oldFrame = (text: string) => ({
  body: ["body", { class: "p-4" }, [["h1", { id: "old" }, [text]]]],
  rootAttrs: {},
  scrollX: 0,
  scrollY: 0,
});
const oldRecording = [
  { t: seconds(0), k: "load", path: "/projects", reload: false, w: 1280, h: 800, head: [] },
  { t: seconds(0), k: "task", taskId: "t1", edge: "start" },
  { t: seconds(1), k: "frame", frame: oldFrame("First page") },
  { t: seconds(2), k: "move", x: 40, y: 50 },
  { t: seconds(8), k: "task", taskId: "t1", edge: "end", outcome: "done" },
  { t: seconds(12), k: "task", taskId: "t2", edge: "start" },
  { t: seconds(12.5), k: "frame", frame: oldFrame("Second page") },
  { t: seconds(13), k: "key", key: "g" },
  { t: seconds(73), k: "click", x: 60, y: 70, target: "button", interactive: true },
  { t: seconds(120), k: "task", taskId: "t2", edge: "end", outcome: "gave-up" },
];

async function openStored(page: Page, events: readonly unknown[]) {
  await startStudy(page);
  await startSessionFor(page, "P9");
  await page.evaluate(async (list) => {
    const study = (Object.values(localStorage) as string[]).find((value) =>
      value.includes('"participant":"P9"'),
    );
    const id =
      /"id":"([^"]+)","participant":"P9"/.exec(study ?? "")?.[1] ??
      /"id":"(s\d+-\d+)"/.exec(study ?? "")?.[1];
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("parfocal-study-trace", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("batches", { keyPath: ["sessionId", "index"] });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("The trace store did not open"));
    });
    const write = database.transaction("batches", "readwrite");
    write.objectStore("batches").put({ sessionId: id, index: 0, events: list });
    await new Promise((resolve) => {
      write.oncomplete = resolve;
    });
    database.close();
  }, events);
  await openReplay(page);
}

test("a recording made before the library still opens and follows the timeline", async ({
  page,
}) => {
  test.setTimeout(60_000);
  test.info().annotations.push({
    type: "skip-axe",
    description: "axe cannot enter the sandboxed replay frame",
  });
  await openStored(page, oldRecording);
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-source", "frames");
  const old = page.frameLocator('iframe[title="Replay screen"]').locator("#old");
  await clickStrip(page, 5 / 120);
  await expect(old).toHaveText("First page");
  await expect(page.getByTestId("replay-cursor")).toBeVisible();
  await clickStrip(page, 10 / 120);
  await expect(page.getByTestId("replay-segment")).toHaveText("Between task 1 and task 2");
  await clickStrip(page, 60 / 120);
  await expect(old).toHaveText("Second page");
  await expect(page.getByTestId("replay-time")).toHaveText("1:00 / 2:00");
  await expect(page.getByTestId("replay-chip-t2")).toContainText(
    "Gave up, starts 0:12, takes 1:48",
  );
});

test("the replay plays at each speed, skips idle time and shows pressed keys", async ({ page }) => {
  test.setTimeout(90_000);
  test.info().annotations.push({
    type: "skip-axe",
    description: "axe cannot enter the sandboxed replay frame",
  });
  await openStored(page, oldRecording);
  const skip = page.getByTestId("replay-skip-idle");
  await expect(skip).toBeChecked();
  await skip.click();
  for (const speed of [1, 2, 4, 8]) {
    await page.getByRole("radio", { name: `${speed}×`, exact: true }).click();
    await clickStrip(page, 20 / 120);
    const rate = await (async () => {
      await page.getByRole("button", { name: "Play", exact: true }).click();
      const read = () =>
        page
          .getByTestId("replay-playhead")
          .evaluate((node) => [Number((node as HTMLElement).dataset["time"]), performance.now()]);
      const [from = 0, began = 0] = await read();
      await page.waitForTimeout(2000);
      const [to = 0, ended = 1] = await read();
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      return (to - from) / (ended - began);
    })();
    expect(rate).toBeGreaterThan(speed * 0.9);
    expect(rate).toBeLessThan(speed * 1.1);
  }
  await skip.click();
  await page.getByRole("radio", { name: "1×", exact: true }).click();
  await clickStrip(page, 12.9 / 120);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByTestId("replay-keys")).toHaveText("g");
  await expect.poll(() => timeOf(page)).toBeGreaterThan(72_000);
  expect(await timeOf(page)).toBeLessThan(80_000);
});

test("a blocked recorder warns on the start screen and the replay falls back to pointer only", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.context().route("**/*screen-capture*", (route) => route.abort());
  await page.goto("/study/console");
  await page.getByLabel("Task set JSON").fill(JSON.stringify(pilotTasks));
  await page.getByRole("button", { name: "Save tasks" }).click();
  await expect(page.getByTestId("study-recorder-warning")).toBeVisible();
  await startSessionFor(page, "P1");
  const task = await openFirstTaskSlide(page);
  await task.waitForTimeout(500);

  const stored = await storedTrace(page);
  expect(stored).not.toContain('"k":"screen"');
  expect(stored).toContain('"k":"click"');

  await page.locator('[data-testid^="study-replay-"]').first().click();
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-mode", "pointer-only");
  await expect(page.getByTestId("replay-wireframe")).toBeVisible();
  await expect(page.getByTestId("replay-chip-t1")).toBeVisible();
  await page.getByTestId("replay-strip").press("End");
  await expect(page.getByTestId("replay-cursor")).toBeVisible();
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-path", /.+/);
});

type StoredEvent = { t: number; k: string; x?: number; y?: number; taskId?: string; edge?: string };

const storedEvents = async (page: Page): Promise<StoredEvent[]> =>
  (JSON.parse(await storedTrace(page)) as { events: StoredEvent[] }[])
    .flatMap((batch) => batch.events)
    .sort((a, b) => a.t - b.t);
