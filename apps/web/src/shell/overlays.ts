import { useNavigate, useSearch } from "@tanstack/react-router";
import * as z from "zod/mini";
import { settingsSectionKeys } from "../screens/settings/section-keys.ts";
import { lenientSearch } from "../search/lenient-search.ts";

export const personaKeys = ["LM", "AK", "SM", "JR", "TB", "PK", "HL", "MV", "DH"] as const;

export type PersonaKey = (typeof personaKeys)[number];

export const overlaySearch = lenientSearch({
  open: z.optional(z.enum(["notifications", "palette"])),
  settings: z.optional(z.enum(settingsSectionKeys)),
  find: z.optional(z.string()),
  as: z.optional(z.enum(personaKeys)),
});

export type Overlay = NonNullable<ReturnType<typeof overlaySearch.read>["open"]>;

export function useOverlay() {
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const open = search.open;
  const set = (next: Overlay | undefined, find?: string) =>
    navigate({
      to: ".",
      replace: true,
      search: (previous: Record<string, unknown>) => ({
        ...previous,
        open: next,
        find: next === "palette" ? find : undefined,
      }),
    });
  return { open, find: search.find, set };
}
