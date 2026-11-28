import { type MyJob, useListMyJobs } from "@parfocal/api-client";
import { isFinished } from "../screens/jobs/model.ts";
import { okData } from "../screens/placeholder.tsx";

export const busyPollMs = 5_000;
export const idlePollMs = 30_000;

export function myJobsPollMs(jobs: readonly MyJob[] | undefined): number {
  return jobs?.some((job) => !isFinished(job)) ? busyPollMs : idlePollMs;
}

export function useMyJobs() {
  const found = useListMyJobs({
    query: { refetchInterval: (query) => myJobsPollMs(okData(query.state.data)) },
  });
  return okData(found.data);
}
