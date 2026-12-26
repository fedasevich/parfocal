import {
  ApiError,
  getGetMeQueryKey,
  getGetMyAvailabilityQueryKey,
  getGetMyHomeQueryKey,
  getGetPlatformStatusQueryKey,
  getGetSessionPolicyQueryKey,
  getListMyAdjudicationsQueryKey,
  getListMyReviewTasksQueryKey,
  getListMySlidesQueryKey,
  getListNotificationPreferencesQueryKey,
  getListProjectsQueryKey,
  getListTenantMembersQueryKey,
  getReopenSlideReviewMutationKey,
  getSubmitSlideReviewMutationKey,
  isDraftNotAvailable,
  type listReviewObjectsResponse,
} from "@parfocal/api-client";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { isSessionLocked, needsSecondFactor } from "./session/lock-rules.ts";
import { rememberAnswer, rememberRefusal } from "./session/seen-before.ts";
import { needsFreshSignIn } from "./session/signature-sign-in.ts";
import { isMaintenanceError } from "./shell/maintenance-notice.ts";

const maxRetries = 3;
const firstRetryDelayMs = 250;
const maxRetryDelayMs = 4000;

export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= maxRetries) return false;
  return error instanceof ApiError && (error.kind === "network" || error.kind === "server");
}

const maxBusyWriteRetries = 2;
const busyRetryDelayMs = 2000;

export function isDatabaseBusy(error: unknown): boolean {
  return (
    error instanceof ApiError && error.status === 503 && error.problem?.code === "database-busy"
  );
}

export function shouldRetryWrite(failureCount: number, error: unknown): boolean {
  return failureCount < maxBusyWriteRetries && isDatabaseBusy(error);
}

export function writeRetryDelay(): number {
  return busyRetryDelayMs;
}

export function retryDelay(attempt: number): number {
  return Math.min(firstRetryDelayMs * 2 ** attempt, maxRetryDelayMs);
}

export function toastsMutationError(error: unknown, handledByCaller: boolean): error is ApiError {
  if (isDraftNotAvailable(error)) return true;
  return (
    !handledByCaller &&
    error instanceof ApiError &&
    error.kind !== "validation" &&
    !isSessionLocked(error) &&
    !needsSecondFactor(error) &&
    !needsFreshSignIn(error)
  );
}

export function createQueryClient(
  onMutationError?: (error: ApiError) => void,
  onAnyError?: (error: unknown, queryKey?: readonly unknown[]) => void,
): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onSuccess: (answer, query) => rememberAnswer(query.queryKey[0], answer),
      onError: (error, query) => {
        rememberRefusal(query.queryKey[0], error instanceof ApiError ? error.kind : null);
        if (query.meta?.["askedAhead"] !== true) onAnyError?.(error, query.queryKey);
      },
    }),
    mutationCache: new MutationCache({
      onSuccess: (_data, _variables, _context, mutation) => {
        const done = mutation.options.mutationKey?.[0];
        const moves = [getSubmitSlideReviewMutationKey()[0], getReopenSlideReviewMutationKey()[0]];
        if (!moves.some((move) => move === done)) return;
        if (hidesTheClaim(client)) {
          void client.invalidateQueries();
          return;
        }
        void client.invalidateQueries({ queryKey: getListMyReviewTasksQueryKey() });
        void client.invalidateQueries({ queryKey: getGetMyHomeQueryKey() });
        void client.invalidateQueries({ queryKey: getListMySlidesQueryKey() });
      },
      onError: (error, _variables, _context, mutation) => {
        onAnyError?.(error);
        if (isMaintenanceError(error)) {
          void client.invalidateQueries({ queryKey: getGetPlatformStatusQueryKey() });
        }
        if (toastsMutationError(error, mutation.options.onError !== undefined)) {
          onMutationError?.(error);
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: shouldRetry,
        retryDelay,
      },
      mutations: {
        retry: shouldRetryWrite,
        retryDelay: writeRetryDelay,
      },
    },
  });
  for (const queryKey of shellQueryKeys()) {
    client.setQueryDefaults(queryKey, { staleTime: shellStaleMs });
  }
  client.setQueryDefaults(getGetMeQueryKey(), { staleTime: shellStaleMs, retryOnMount: false });
  return client;
}

const hidesTheClaim = (client: QueryClient) =>
  client
    .getQueriesData<listReviewObjectsResponse>({
      predicate: ({ queryKey }) => /\/slides\/[^/]+\/objects$/.test(String(queryKey[0])),
    })
    .some(([, answer]) => answer?.status === 200 && answer.data.claim_hidden === true);

const shellStaleMs = 5 * 60_000;

function shellQueryKeys() {
  return [
    getGetMeQueryKey(),
    getListProjectsQueryKey(),
    getListNotificationPreferencesQueryKey(),
    getGetMyHomeQueryKey(),
    getListMyReviewTasksQueryKey(),
    getListMyAdjudicationsQueryKey(),
    getListTenantMembersQueryKey(),
    getGetSessionPolicyQueryKey(),
    getGetMyAvailabilityQueryKey(),
  ];
}
