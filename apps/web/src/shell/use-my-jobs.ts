import { type MyJob, useListMyJobs } from "@parfocal/api-client";
import { isFinished } from "../screens/jobs/model.ts";
import { okData } from "../screens/placeholder.tsx";

export const busyPollMs = 5_000;

export function myJobsPollMs(jobs: readonly MyJob[] | undefined): number | false {
  return jobs?.some((job) => !isFinished(job)) ? busyPollMs : false;
}

export function useMyJobs() {
  const found = useListMyJobs({
    query: {
      staleTime: 0,
      refetchOnMount: "always",
      refetchOnWindowFocus: true,
      refetchIntervalInBackground: false,
      refetchInterval: (query) => myJobsPollMs(okData(query.state.data)),
    },
  });
  return { jobs: okData(found.data), refresh: found.refetch };
}
