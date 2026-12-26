import type { DeviceStorage } from "../shell/device-settings.ts";
import { freshRun, type ParticipantRun } from "./participant-run.ts";
import type { StudyState } from "./study-model.ts";

const linkKey = "parfocal.study.link";

const browserStorage = (): DeviceStorage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export function rememberLinkCode(code: string, storage = browserStorage()): void {
  try {
    storage?.setItem(linkKey, code);
  } catch {
    return;
  }
}

export function openLinkCode(state: StudyState, storage = browserStorage()): string | undefined {
  try {
    const code = storage?.getItem(linkKey) ?? undefined;
    const finished = state.sessions.some(
      (session) => session.participant === code && (session.final?.finishedAt ?? null) !== null,
    );
    return finished ? undefined : code;
  } catch {
    return undefined;
  }
}

export function firstRun(state: StudyState, storage = browserStorage()): ParticipantRun {
  const code = openLinkCode(state, storage);
  return code === undefined ? freshRun() : { ...freshRun(code), byLink: true };
}
