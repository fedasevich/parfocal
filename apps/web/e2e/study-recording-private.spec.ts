import { pilotTasks } from "../src/study/study-model.ts";
import { expect, type Page, test } from "./a11y.ts";

const fieldIds = ["typed", "password", "area", "editable"] as const;
const wordFor = (id: (typeof fieldIds)[number]) => `ZQ${id}`;

const fields = `
<input id="typed" type="text" title="ZQinputtitle" placeholder="ZQplaceholder" aria-label="ZQinputlabel" data-value="ZQinputdata" value="ZQinputvalue">
<input id="password" type="password" value="ZQpasswordvalue"><input type="hidden" value="ZQhidden">
<textarea id="area" aria-label="ZQarealabel">ZQareainitial</textarea>
<div id="editable" contenteditable="true" title="ZQeditabletitle" aria-label="ZQeditablelabel"></div>
<select aria-label="ZQselectlabel"><option selected label="ZQoptionlabel">ZQoption</option></select>
<div id="private" data-private title="ZQprivatetitle" aria-label="ZQprivatelabel" aria-description="ZQdescription" id="ZQid" data-anything="ZQdata" style="--name: 'ZQstyle'">ZQprivatetext
  <a href="/people?name=ZQlink" title="ZQlinktitle">ZQlinktext</a><img alt="ZQalt" src="/ZQimage.png">
</div>
<div role="textbox" title="ZQboxtitle" aria-label="ZQboxlabel" aria-valuetext="ZQboxvalue">ZQboxtext</div>
<p title="PUBLICtitle">PUBLICtext</p>`;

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

test("no word of a private field reaches the recording, in its text or any attribute", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto("/study/console");
  await page.getByLabel("Task set JSON").fill(JSON.stringify(pilotTasks));
  await page.getByRole("button", { name: "Save tasks" }).click();
  await page.getByLabel("Participant code").fill("P1");
  await page.getByRole("button", { name: "Start session" }).click();
  const popup = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Start task" }).click();
  const task = await popup;
  await expect(task.getByTestId("slide-row").first()).toBeVisible({ timeout: 30_000 });
  await task.waitForTimeout(1500);
  await task.evaluate((html) => {
    const box = document.createElement("div");
    box.innerHTML = html;
    box.style.cssText = "position:fixed;inset:0;z-index:99999;background:white";
    document.body.append(box);
  }, fields);
  for (const id of fieldIds) {
    await task.locator(`#${id}`).click();
    await task.keyboard.type(wordFor(id), { delay: 15 });
  }
  await task.evaluate(() => {
    const node = document.querySelector("#private");
    node?.setAttribute("title", "ZQretitled");
    node?.setAttribute("aria-label", "ZQrelabelled");
    node?.setAttribute("data-later", "ZQlater");
    node?.insertAdjacentHTML("beforeend", '<b title="ZQaddedtitle">ZQaddedtext</b>');
    const box = document.querySelector("[role=textbox]");
    box?.setAttribute("aria-valuetext", "ZQboxchanged");
  });
  await task.waitForTimeout(1500);
  await task.locator('[title="PUBLICtitle"]').click();
  await task.evaluate(() => document.querySelector("#private")?.closest("div[style]")?.remove());
  await page.getByRole("button", { name: "Gave up" }).click();
  await expect.poll(() => storedTrace(page)).toContain("PUBLICtext");
  const stored = await storedTrace(page);
  expect(stored).toContain('"k":"screen"');
  expect(stored).toContain("PUBLICtitle");
  const planted = [...fields.matchAll(/ZQ[a-z]+/g)].map(([word]) => word);
  const all = [
    ...planted,
    ...fieldIds.map(wordFor),
    "ZQretitled",
    "ZQrelabelled",
    "ZQlater",
    "ZQaddedtitle",
    "ZQaddedtext",
    "ZQboxchanged",
  ];
  expect(all.filter((word) => stored.includes(word))).toEqual([]);
});
