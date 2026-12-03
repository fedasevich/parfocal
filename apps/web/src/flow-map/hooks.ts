import { useGetMyHome, useListTenantMembers } from "@parfocal/api-client";
import { avatarColour } from "@parfocal/ui/lib/avatar-colours";
import { useSyncExternalStore } from "react";
import { okData } from "../screens/placeholder.tsx";
import { createOriginStore } from "./origin.ts";
import type { PersonaKey } from "./review-flow.ts";
import { scenarioIdsFrom } from "./scenario-ids.ts";
import type { ScenarioIds } from "./targets.ts";

export const originStore = createOriginStore(
  typeof sessionStorage === "undefined" ? undefined : sessionStorage,
);

export function useOrigin() {
  return useSyncExternalStore(originStore.subscribe, originStore.get);
}

export function useScenarioIds(): ScenarioIds | undefined {
  return scenarioIdsFrom(okData(useGetMyHome().data));
}

export type Persona = { initials: string; name: string; color: string };

export function usePeople(): (key: PersonaKey) => Persona {
  const members = okData(useListTenantMembers().data) ?? [];
  return (key) => {
    const member = members.find((candidate) => candidate.initials === key);
    return {
      initials: key,
      name: member?.display_name ?? key,
      color: avatarColour(member?.avatar_colour ?? 0),
    };
  };
}
