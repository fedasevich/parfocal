import { useBindings } from "../../keys/personal-keys.ts";
import type { Fired } from "../../keys/registry.ts";
import { useHotkeys } from "../../keys/use-hotkeys.ts";

export const stayTools = ["hand", "ruler", "comment"] as const;

export const railKeyActions = ["annotate", "aitools"];

type RailItem = { tool: string; action?: string | undefined };

export function railKeyIds(
  groups: readonly (readonly RailItem[])[],
  keys: Record<string, string> = {},
): string[] {
  const own = groups
    .flat()
    .flatMap((item) =>
      item.action !== undefined && railKeyActions.includes(item.action) ? [item.action] : [],
    );
  return [...new Set([...own, ...Object.keys(keys)])];
}

export function railToolOf(
  groups: readonly (readonly RailItem[])[],
  fired: Fired,
  keys: Record<string, string> = {},
): string | null {
  if (fired.phase !== "press") return null;
  return (
    groups.flat().find((item) => item.action === fired.action)?.tool ?? keys[fired.action] ?? null
  );
}

export function useRailKeys(
  groups: readonly (readonly RailItem[])[],
  onTool: ((tool: string) => void) | undefined,
  keys: Record<string, string> = {},
) {
  const bindings = useBindings(["review"], railKeyIds(groups, keys), onTool !== undefined);
  useHotkeys(bindings, (fired: Fired) => {
    const tool = railToolOf(groups, fired, keys);
    if (tool !== null) onTool?.(tool);
  });
}
