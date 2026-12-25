import type { Page } from "@playwright/test";

type Counted = { reactDraws?: number; __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };

export async function countDraws(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const counted = window as unknown as Counted;
    counted.reactDraws = 0;
    counted.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      renderers: new Map(),
      inject: () => 1,
      onCommitFiberRoot: () => {
        counted.reactDraws = (counted.reactDraws ?? 0) + 1;
      },
      onCommitFiberUnmount: () => undefined,
      onPostCommitFiberRoot: () => undefined,
    };
  });
}

export const drawsSoFar = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as Counted).reactDraws ?? 0);
