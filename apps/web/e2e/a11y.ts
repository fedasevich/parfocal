import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { test as base, type Page } from "@playwright/test";
import { isAllowed } from "./a11y-allowlist.ts";

export * from "@playwright/test";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

const settlesWithMotion = new Set(["color-contrast", "target-size"]);

const scannedStates = new Set<string>();

export function stateOfPage(): string[] {
  const parts = new Set<string>();
  for (const element of document.querySelectorAll("[data-slot], [data-testid]")) {
    if (!element.checkVisibility()) continue;
    const slot = element.getAttribute("data-slot");
    const testId = element.getAttribute("data-testid");
    if (slot !== null) parts.add(`slot:${slot}`);
    if (testId !== null) parts.add(`testid:${testId}`);
  }
  return [...parts].sort();
}

export function routeOf(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (!url.protocol.startsWith("http")) return null;
  const path = url.pathname
    .split("/")
    .map((part) => (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(part) || /^\d+$/.test(part) ? ":id" : part))
    .join("/");
  const scene = url.searchParams.get("scene");
  return scene === null ? path : `${path}?scene=${scene}`;
}

const slowdown = Number(process.env["PARFOCAL_E2E_SLOWDOWN"] ?? 1);

async function slowDown(page: Page): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
}

export const test = base.extend<{ accessible: undefined }>({
  context: async ({ context }, use) => {
    if (slowdown > 1) context.on("page", (page) => void slowDown(page).catch(() => undefined));
    await use(context);
  },
  accessible: [
    async ({ page }, use, testInfo) => {
      await use(undefined);
      if (testInfo.status !== testInfo.expectedStatus) return;
      if (testInfo.annotations.some((note) => note.type === "skip-axe")) return;
      if (page.isClosed()) return;
      const route = routeOf(page.url());
      if (route === null) return;
      await page
        .locator('[data-slot="app-shell"] [data-pending]')
        .waitFor({ state: "detached", timeout: 30_000 });
      await page.mouse.move(0, 0);
      await page.evaluate(async () => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
        const running = () =>
          document
            .getAnimations()
            .filter(
              (animation) =>
                animation.playState === "running" &&
                Number.isFinite(animation.effect?.getComputedTiming().endTime),
            );
        const deadline = performance.now() + 5000;
        let quiet = 0;
        while (quiet < 2 && performance.now() < deadline) {
          const busy = running();
          if (busy.length === 0) {
            quiet += 1;
          } else {
            quiet = 0;
            await Promise.race([
              Promise.allSettled(busy.map((animation) => animation.finished)),
              new Promise((resolve) => setTimeout(resolve, 500)),
            ]);
          }
          await frame();
        }
      });
      const state = await page.evaluate(stateOfPage);
      const scanKey = `${route} ${createHash("sha1").update(state.join("\n")).digest("hex")}`;
      if (scannedStates.has(scanKey)) return;
      scannedStates.add(scanKey);
      const scan = async () => {
        const results = await new AxeBuilder({ page })
          .setLegacyMode()
          .options({ resultTypes: ["violations"] })
          .withTags(wcagTags)
          .exclude("[data-base-ui-focus-guard]")
          .analyze();
        return results.violations.map((violation) => ({
          rule: violation.id,
          targets: violation.nodes.map((node) => node.target.join(" ")).slice(0, 5),
          nodes: violation.nodes.slice(0, 3).map((node) => ({
            html: node.html.slice(0, 300),
            summary: (node.failureSummary ?? "").slice(0, 300),
          })),
        }));
      };
      let found = await scan();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const open = found.filter((violation) => !isAllowed(violation.rule, route));
        if (open.length === 0 || open.some((violation) => !settlesWithMotion.has(violation.rule))) {
          break;
        }
        await page.waitForTimeout(500);
        found = await scan();
      }
      const recordFile = process.env["PARFOCAL_A11Y_RECORD"];
      if (recordFile !== undefined && recordFile !== "") {
        for (const violation of found) {
          appendFileSync(recordFile, `${JSON.stringify({ route, ...violation })}\n`);
        }
        return;
      }
      const fresh = found.filter((violation) => !isAllowed(violation.rule, route));
      if (fresh.length > 0) {
        throw new Error(
          `axe found accessibility violations on ${route}:\n${JSON.stringify(fresh, null, 2)}`,
        );
      }
    },
    { auto: true, timeout: 60_000 },
  ],
});
