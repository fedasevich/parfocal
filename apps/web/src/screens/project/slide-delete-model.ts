import { ApiError } from "@parfocal/api-client";

export const reasonOf = (error: unknown): string => {
  if (error instanceof ApiError && error.kind !== "network") {
    return error.problem?.detail ?? error.message;
  }
  return "Could not reach the server. Try again.";
};

export const taskNames = (tasks: readonly { code: string; name: string }[]): string =>
  tasks.map((task) => `${task.code} ${task.name}`).join(", ");
