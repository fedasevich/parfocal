import type { SettingValues } from "@parfocal/api-client";
import { destinations } from "../../shell/destinations.ts";
import { homeLayoutOfSetup, type SetupRole } from "../home/home-layout.ts";

export type SetupFirst = "sample" | "create" | "wait";
export type SetupDevice = "mouse" | "trackpad" | "spacemouse" | "gamepad" | "pen" | "keyboard";

export type WorkspaceMove =
  | { kind: "none" }
  | { kind: "join"; workspaceId: string }
  | { kind: "ask"; workspaceId: string }
  | { kind: "create"; name: string };

export const recommendedFirst = (role: SetupRole): SetupFirst =>
  role === "res" ? "create" : "sample";

export const shortcutPresetOf = (viewer: string): SettingValues["shortcut_preset"] =>
  viewer === "QuPath" ? "qupath" : "default";

export const wheelModeOf = (device: SetupDevice): SettingValues["wheel_mode"] =>
  device === "trackpad" ? "pan" : "zoom";

export const personalValuesOf = (choice: {
  role: SetupRole;
  viewer: string;
}): Pick<SettingValues, "home_layout" | "shortcut_preset"> => ({
  home_layout: homeLayoutOfSetup[choice.role],
  shortcut_preset: shortcutPresetOf(choice.viewer),
});

export const newWorkspaceColour = "#2f6fdf";

export const logoMarkOf = (name: string): string =>
  name
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== "")
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

export const specialtiesOf = (picked: string[], other: string | null): string[] => {
  const typed = other?.trim() ?? "";
  return [...new Set([...picked, ...(typed === "" ? [] : [typed])])];
};

export const workspaceMoveOf = (choice: {
  picked: string;
  matchedId: string | undefined;
  askedId: string | undefined;
  name: string;
}): WorkspaceMove => {
  if (choice.picked === "new") {
    const name = choice.name.trim();
    if (name === "") return { kind: "none" };
    return { kind: "create", name };
  }
  if (choice.picked !== "" && choice.picked === choice.askedId) {
    return { kind: "ask", workspaceId: choice.picked };
  }
  if (choice.picked !== "" && choice.picked === choice.matchedId) {
    return { kind: "join", workspaceId: choice.picked };
  }
  return { kind: "none" };
};

const longestWorkspaceName = 120;

export const ownWorkspaceNameOf = (name: string): string => {
  const person = name.trim();
  if (person === "") return "My workspace";
  const ending = "'s workspace";
  return `${person.slice(0, longestWorkspaceName - ending.length).trim()}${ending}`;
};

export const needsOwnWorkspace = (choice: {
  workspaces: number | undefined;
  first: SetupFirst;
}): boolean => choice.workspaces === 0 && choice.first !== "wait";

export const firstDestination = (first: SetupFirst, sampleProjectId?: string): string => {
  if (first === "sample" && sampleProjectId !== undefined) {
    return destinations.project(sampleProjectId);
  }
  if (first === "create") return destinations.newProject();
  return destinations.home();
};

export type WorkspaceOutcome = "none" | "joined" | "asked" | "new";

export const workspaceOutcomeOf = (move: WorkspaceMove, movedKey: string): WorkspaceOutcome => {
  if (move.kind === "none" || JSON.stringify(move) !== movedKey) return "none";
  return move.kind === "join" ? "joined" : move.kind === "ask" ? "asked" : "new";
};

export const creatorNote = "Creating a workspace gives you admin rights on it as a researcher.";
