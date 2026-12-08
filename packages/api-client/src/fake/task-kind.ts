import type { CheckOptions, CheckPreset, DecisionSettings, TaskKind } from "../generated/api.ts";

export type KindSwitch = {
  kind: TaskKind;
  preset: CheckPreset | null;
  decision: DecisionSettings | null;
  blindFirst: boolean;
};

const switched = new Map<string, KindSwitch>();

export const kindSwitchOf = (taskId: string) => switched.get(taskId);

export const setKindSwitch = (taskId: string, change: KindSwitch) => {
  switched.set(taskId, change);
};

export const checkOptionsOf = (preset: CheckPreset | null): CheckOptions => ({
  preset,
  scope: [{ kind: "all-objects" }],
  order: "least-sure-first",
  sign_off: "all-checked",
  unchecked_export: "leave-out",
});
