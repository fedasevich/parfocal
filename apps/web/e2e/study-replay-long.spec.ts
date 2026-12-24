import { pilotTasks } from "../src/study/study-model.ts";
import { expect, type Page, test } from "./a11y.ts";

test.use({ viewport: { width: 1280, height: 900 } });

const minutes = 90;
const stoppedFrom = 80;
const pictureBytes = 38_500;

type Shape = { minutes: number; stoppedFrom: number; pictureBytes: number; apart: boolean };

const colourAt = (second: number) => [
  40 + (second % 200),
  40 + (Math.floor(second / 200) % 200),
  200,
];

async function writeRecording(page: Page, shape: Shape): Promise<void> {
  await page.evaluate(async (plan) => {
    const study = (Object.values(localStorage) as string[]).join("");
    const id = /"id":"(s\d+-\d+)"/.exec(study)?.[1];
    const start = 1_800_000_000_000;
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("parfocal-study-trace", 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore("batches", { keyPath: ["sessionId", "index"] });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("The trace store did not open"));
    });
    const put = (batch: object) =>
      new Promise<void>((resolve, reject) => {
        const write = database.transaction("batches", "readwrite");
        write.objectStore("batches").put({ sessionId: id, ...batch });
        write.oncomplete = () => resolve();
        write.onerror = () => reject(new Error("The trace store is full"));
      });
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("No canvas");
    const pictureOf = async (second: number) => {
      const green = 40 + (Math.floor(second / 200) % 200);
      context.fillStyle = `rgb(${40 + (second % 200)} ${green} 200)`;
      context.fillRect(0, 0, 64, 64);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 1),
      );
      if (blob === null) throw new Error("No picture");
      const image = new Uint8Array(await blob.arrayBuffer());
      const bytes = new Uint8Array(plan.pictureBytes);
      crypto.getRandomValues(bytes);
      bytes.set(image);
      let binary = "";
      for (let from = 0; from < bytes.length; from += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(from, from + 0x8000));
      return btoa(binary);
    };
    const element = (
      nodeId: number,
      tagName: string,
      attributes: Record<string, string>,
      childNodes: unknown[],
    ) => ({ type: 2, tagName, attributes, childNodes, id: nodeId });
    const snapshot = (t: number) => [
      {
        t,
        k: "screen",
        event: { type: 4, timestamp: t, data: { href: "/slides/a", width: 1280, height: 800 } },
      },
      {
        t: t + 1,
        k: "screen",
        event: {
          type: 2,
          timestamp: t + 1,
          data: {
            node: {
              type: 0,
              id: 1,
              childNodes: [
                element(2, "html", {}, [
                  element(3, "head", {}, []),
                  element(4, "body", { style: "margin:0" }, [
                    element(
                      5,
                      "canvas",
                      { "data-testid": "slide-host", width: "1280", height: "700" },
                      [],
                    ),
                    element(6, "p", { id: "clock" }, [{ type: 3, textContent: "", id: 7 }]),
                  ]),
                ]),
              ],
            },
            initialOffset: { top: 0, left: 0 },
          },
        },
      },
    ];
    const pageChange = () =>
      Array.from(crypto.getRandomValues(new Uint8Array(5000)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
    let index = 0;
    let log: unknown[] = [
      { t: start, k: "load", path: "/slides/a", reload: false, w: 1280, h: 800, head: [] },
      { t: start, k: "task", taskId: "t1", edge: "start" },
    ];
    for (let minute = 0; minute < plan.minutes; minute += 1) {
      let pictures: unknown[] = [];
      let part = index;
      if (plan.apart) index += 1;
      if (minute % 5 === 0) log.push(...snapshot(start + minute * 60_000 + 1));
      for (let second = minute * 60; second < (minute + 1) * 60; second += 1) {
        const t = start + second * 1000 + 10;
        for (let step = 0; step < 20; step += 1)
          log.push({ t: t + step * 45, k: "move", x: 100 + (second % 900), y: 100 + step * 20 });
        log.push({
          t: t + 5,
          k: "screen",
          event: {
            type: 3,
            timestamp: t + 5,
            data: {
              source: 0,
              texts: [{ id: 7, value: String(second) }],
              attributes: [{ id: 6, attributes: { "data-page": pageChange() } }],
              removes: [],
              adds: [],
            },
          },
        });
        if (minute >= plan.stoppedFrom) {
          if (second === plan.stoppedFrom * 60)
            log.push({
              t,
              k: "screen",
              event: { type: 5, timestamp: t, data: { tag: "pictures-stopped", payload: {} } },
            });
          continue;
        }
        const picture = {
          t,
          k: "screen",
          event: {
            type: 3,
            timestamp: t,
            data: {
              source: 9,
              id: 5,
              type: 0,
              commands: [
                { property: "clearRect", args: [0, 0, 1280, 700] },
                {
                  property: "drawImage",
                  args: [
                    {
                      rr_type: "ImageBitmap",
                      args: [
                        {
                          rr_type: "Blob",
                          type: "image/webp",
                          data: [{ rr_type: "ArrayBuffer", base64: await pictureOf(second) }],
                        },
                      ],
                    },
                    0,
                    0,
                  ],
                },
              ],
            },
          },
        };
        if (!plan.apart) {
          log.push(picture);
          continue;
        }
        log.push({ t, k: "picture", canvas: 5, part, n: pictures.length });
        pictures.push(picture);
        if (pictures.length === 20) {
          await put({ index: part, events: pictures, pictures: true });
          pictures = [];
          part = index;
          index += 1;
        }
      }
      if (minute === 29)
        log.push({ t: start + 1_799_900, k: "task", taskId: "t1", edge: "end", outcome: "done" });
      if (minute === 40) log.push({ t: start + 2_459_900, k: "task", taskId: "t2", edge: "start" });
      await put({ index, events: log });
      log = [];
      index += 1;
    }
    database.close();
  }, shape);
}

async function openLong(page: Page, shape: Shape): Promise<number> {
  await page.goto("/study/console");
  await page.getByLabel("Task set JSON").fill(JSON.stringify(pilotTasks));
  await page.getByRole("button", { name: "Save tasks" }).click();
  await page.getByLabel("Participant code").fill("P90");
  await page.getByRole("button", { name: "Start session" }).click();
  await writeRecording(page, shape);
  await page.reload();
  const button = page.locator('[data-testid^="study-replay-"]').first();
  await expect(button).toBeVisible();
  const began = Date.now();
  await button.click();
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-ready", "true", {
    timeout: 120_000,
  });
  return Date.now() - began;
}

const hostOf = (page: Page) =>
  page.getByTestId("replay-screen").frameLocator("iframe").getByTestId("slide-host");

async function heapMegabytes(page: Page): Promise<number> {
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("HeapProfiler.collectGarbage");
  const { usedSize } = await devtools.send("Runtime.getHeapUsage");
  await devtools.detach();
  return Math.round(usedSize / 1024 / 1024);
}

async function seek(page: Page, minute: number): Promise<number> {
  const strip = page.getByTestId("replay-strip");
  const box = await strip.boundingBox();
  if (box === null) throw new Error("The strip has no box");
  await strip.click({ position: { x: (box.width * minute) / minutes, y: 12 } });
  return Number(await page.getByTestId("replay-playhead").getAttribute("data-time"));
}

async function shownColour(page: Page): Promise<number[]> {
  const style = (await hostOf(page).getAttribute("style")) ?? "";
  const url = /url\("([^"]+)"\)/.exec(style)?.[1];
  if (url === undefined) return [];
  return page.evaluate(async (address) => {
    const bitmap = await createImageBitmap(await (await fetch(address)).blob());
    const context = new OffscreenCanvas(1, 1).getContext("2d");
    context?.drawImage(bitmap, 0, 0, 1, 1);
    return [...(context?.getImageData(0, 0, 1, 1).data ?? [])].slice(0, 3);
  }, url);
}

const near = (shown: readonly number[], wanted: readonly number[]) =>
  shown.length === 3 &&
  shown.every((channel, index) => Math.abs(channel - (wanted[index] ?? 0)) <= 4);

async function expectPictureOf(page: Page, time: number) {
  await expect(page.getByTestId("replay-stage")).toHaveAttribute("data-pictures", "shown");
  const second = Math.floor((time - 10) / 1000);
  await expect
    .poll(async () => {
      const shown = await shownColour(page);
      return [second - 1, second, second + 1].some((entry) => near(shown, colourAt(entry)));
    })
    .toBe(true);
}

for (const apart of [true, false]) {
  test(`ninety minutes of panning open and scrub with bounded memory, ${apart ? "pictures in their own parts" : "pictures inside the log as recorded before"}`, async ({
    page,
  }) => {
    test.setTimeout(400_000);
    test.info().annotations.push({
      type: "skip-axe",
      description: "axe cannot enter the sandboxed replay frame",
    });
    const opened = await openLong(page, { minutes, stoppedFrom, pictureBytes, apart });
    await expect(page.getByTestId("replay-time")).toContainText("/ 89:59");
    await expect(page.getByTestId("replay-gap-names")).toContainText(
      "Between task 1 and task 2, 29:59 - 40:59",
    );
    const atOpen = await heapMegabytes(page);
    let most = atOpen;
    let slowest = 0;
    for (const minute of [45, 3, 79, 14.5, 60, 20, 71, 33, 52, 8]) {
      const asked = Date.now();
      const time = await seek(page, minute);
      await expectPictureOf(page, time);
      slowest = Math.max(slowest, Date.now() - asked);
      most = Math.max(most, await heapMegabytes(page));
    }
    console.info(
      JSON.stringify({
        apart,
        openedMs: opened,
        heapAtOpenMb: atOpen,
        heapMostMb: most,
        slowestSeekMs: slowest,
      }),
    );
    expect(most).toBeLessThan(200);

    await seek(page, 85);
    await expect(page.getByTestId("replay-pictures")).toContainText("Slide pictures stopped here");
    await expect(hostOf(page)).not.toHaveAttribute("style", /url/);

    await page.evaluate(() => {
      const known = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
      const decode = known?.value as (this: HTMLImageElement) => Promise<void>;
      HTMLImageElement.prototype.decode = async function slow(this: HTMLImageElement) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return decode.call(this);
      };
    });
    const time = await seek(page, 66);
    await expect(page.getByTestId("replay-pictures")).toHaveText("Loading the slide picture");
    await expect(hostOf(page)).not.toHaveAttribute("style", /url/);
    await expectPictureOf(page, time);
    await expect(page.getByTestId("replay-pictures")).toHaveCount(0);
  });
}
