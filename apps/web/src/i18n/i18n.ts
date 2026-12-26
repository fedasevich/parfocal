import { i18n, type Messages } from "@lingui/core";
import { compileMessage } from "@lingui/message-utils/compileMessage";
import { type AppLocale, sourceLocale } from "./locale.ts";

type Catalogue = () => Promise<{ messages: Messages }>;

const loaders: Partial<Record<AppLocale, Catalogue>> =
  import.meta.env.PARFOCAL_PUBLIC_APP_ENV === "prod"
    ? {}
    : {
        cs: () => import("../locales/cs.po"),
        "en-XA": () => import("../locales/en-XA.po"),
      };

i18n.setMessagesCompiler(compileMessage);
i18n.load(sourceLocale, {});
i18n.activate(sourceLocale);

const loaded = new Set<string>([sourceLocale]);

export async function activateLocale(locale: AppLocale): Promise<void> {
  const load = loaders[locale];
  if (load !== undefined && !loaded.has(locale)) {
    const { messages } = await load();
    i18n.load(locale, messages);
    loaded.add(locale);
  }
  const shown = loaded.has(locale) ? locale : sourceLocale;
  if (i18n.locale !== shown) i18n.activate(shown);
}

export { i18n };
