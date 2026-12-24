import type { Page } from "@playwright/test";

export type SystemPlatform = "MacIntel" | "Win32" | "Linux x86_64";

export const onSystem = (page: Page, platform: SystemPlatform) =>
  page.addInitScript((value) => {
    Object.defineProperty(Navigator.prototype, "platform", { get: () => value });
  }, platform);
