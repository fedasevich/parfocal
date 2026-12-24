import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const USAGE = [
  "Usage: pnpm --filter @parfocal/web deployed-quick-tour --state FILE [--state FILE] [--app URL]",
  "Each FILE is a session from python3 scripts/agent_session.py --role ROLE --out FILE.",
  "Takes the tour from Home and from Help as each account, stops and resumes it once,",
  "prints one line per step and puts the saved place of the account back.",
].join("\n");

const { values } = parseArgs({
  options: {
    app: { type: "string", default: "https://app.parfocal.eu" },
    state: { type: "string", multiple: true, default: [] },
    help: { type: "boolean", default: false },
  },
});

if (values.help || values.state.length === 0 || !values.state.every((file) => existsSync(file))) {
  process.stdout.write(`${USAGE}\n`);
  process.exit(values.help ? 0 : 1);
}

type Layers = { personal: { tour_progress?: number } };

const say = (line: string) => process.stdout.write(`${line}\n`);
const settings = `${values.app}/api/me/setting-layers`;
const browser = await chromium.launch({ channel: "chrome", headless: true });
let failures = 0;

async function walkAs(state: string) {
  const context = await browser.newContext({
    storageState: state,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => {
    failures += 1;
    say(`page error ${error.message}`);
  });
  const savePlace = (place: number | null) =>
    context.request.put(settings, {
      headers: { origin: values.app },
      data: { values: { tour_progress: place } },
    });
  const layers = (await (await context.request.get(settings)).json()) as Layers;
  const tour = page.getByRole("dialog", { name: "Quick tour" });
  const step = async () => {
    const ringed = await page
      .getByTestId("tour-ring")
      .waitFor({ timeout: 20_000 })
      .then(
        () => true,
        () => false,
      );
    if (!ringed) failures += 1;
    const title = await tour.locator("p").first().textContent();
    const anchor = await tour.getAttribute("data-anchor");
    say(`${title} ${anchor} ${ringed ? "ringed" : "MISSING"} ${new URL(page.url()).pathname}`);
  };
  const walk = async () => {
    for (;;) {
      await step();
      const last = (await tour.getByRole("button", { name: "Done" }).count()) > 0;
      await tour.getByRole("button", { name: last ? "Done" : "Next" }).click();
      if (last) return tour.waitFor({ state: "hidden" });
    }
  };
  const fromHelp = async (name: string) => {
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Help and what's new" }).click();
    await page.getByRole("dialog", { name: "Help" }).getByRole("button", { name }).click();
    await tour.waitFor();
  };
  try {
    await savePlace(null);
    await page.goto(`${values.app}/`);
    await page
      .getByRole("region", { name: "Tour offer" })
      .getByRole("button", { name: "Take the tour" })
      .click();
    say(`${state} from Home`);
    await walk();
    say("from Help, stopped at step 3 and resumed");
    await fromHelp("Take the tour");
    for (let count = 0; count < 2; count += 1) {
      await step();
      await tour.getByRole("button", { name: "Next" }).click();
    }
    await tour.getByRole("button", { name: "Stop" }).click();
    await page.goto(`${values.app}/`);
    await fromHelp("Resume the tour");
    const resumed = await tour.locator("p").first().textContent();
    if (!resumed?.includes("Step 3 of")) {
      failures += 1;
      say(`resumed at the wrong place, ${resumed}`);
    }
    await walk();
  } catch (error) {
    failures += 1;
    say(`stopped on ${page.url()}, ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    await savePlace(layers.personal.tour_progress ?? null);
    await context.close();
  }
}

for (const state of values.state) await walkAs(state);
await browser.close();
say(failures === 0 ? "every step ringed its control" : `${failures} faults`);
process.exit(failures === 0 ? 0 : 1);
