import { readRun } from "./participant-run.ts";
import { insideTaskWindow } from "./study-window.ts";

export const isRecordedWindow = (): boolean =>
  insideTaskWindow() || readRun()?.sessionId !== undefined;
