import type { Page } from "@playwright/test";

export type PressTiming = { readonly paintMs: number; readonly longTasksMs: number };

declare global {
  interface Window {
    pressTiming: Promise<PressTiming>;
  }
}

export async function armPressTiming(
  page: Page,
  probe: { selector: string; attribute: string; pattern?: string },
) {
  await page.evaluate(({ selector, attribute, pattern }) => {
    const read = () => {
      if (pattern !== undefined) {
        return new RegExp(pattern).exec(document.body.textContent ?? "")?.[0] ?? "";
      }
      const node = document.querySelector(selector);
      if (node === null) return "";
      return attribute === "text" ? (node.textContent ?? "") : (node.getAttribute(attribute) ?? "");
    };
    const before = read();
    const longTasks: number[] = [];
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTasks.push(entry.duration);
    });
    observer.observe({ type: "longtask", buffered: false });
    window.pressTiming = new Promise<PressTiming>((resolve) => {
      let pressedAt = 0;
      window.addEventListener(
        "keydown",
        (event) => {
          pressedAt = event.timeStamp;
        },
        { capture: true, once: true },
      );
      const watcher = new MutationObserver(() => {
        if (pressedAt === 0 || read() === before) return;
        watcher.disconnect();
        requestAnimationFrame(() => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => {
            observer.disconnect();
            resolve({
              paintMs: performance.now() - pressedAt,
              longTasksMs: longTasks.reduce((sum, item) => sum + item, 0),
            });
          };
          channel.port2.postMessage(null);
        });
      });
      watcher.observe(document.documentElement, {
        attributes: true,
        subtree: true,
        childList: true,
        characterData: true,
      });
    });
  }, probe);
}

export const pressTimingResult = (page: Page) => page.evaluate(() => window.pressTiming);
