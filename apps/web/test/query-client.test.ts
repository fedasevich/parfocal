import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ApiError,
  DraftNotAvailableError,
  getGetMyHomeQueryKey,
  getListMyReviewTasksQueryKey,
  getListMySlidesQueryKey,
  getListProjectsQueryKey,
  getSubmitSlideReviewMutationKey,
} from "@parfocal/api-client";
import {
  createQueryClient,
  retryDelay,
  shouldRetry,
  shouldRetryWrite,
  toastsMutationError,
} from "../src/query-client.ts";

test("only network and server failures retry, at most three times", () => {
  assert.equal(shouldRetry(0, new ApiError("network", 0)), true);
  assert.equal(shouldRetry(2, new ApiError("server", 503)), true);
  assert.equal(shouldRetry(3, new ApiError("server", 503)), false);
  assert.equal(shouldRetry(0, new ApiError("not-found", 404)), false);
  assert.equal(shouldRetry(0, new ApiError("unauthenticated", 401)), false);
  assert.equal(shouldRetry(0, new Error("boom")), false);
});

test("a write retries twice only when the database is busy", () => {
  const busy = new ApiError("server", 503, {
    type: "https://parfocal.eu/problems/database-busy",
    title: "The database is busy, try again shortly",
    status: 503,
    code: "database-busy",
  });
  assert.equal(shouldRetryWrite(0, busy), true);
  assert.equal(shouldRetryWrite(1, busy), true);
  assert.equal(shouldRetryWrite(2, busy), false);
  assert.equal(shouldRetryWrite(0, new ApiError("server", 500)), false);
  assert.equal(shouldRetryWrite(0, new ApiError("network", 0)), false);
});

test("retry delays start at 250 ms and double up to 4 s", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(retryDelay), [250, 500, 1000, 2000, 4000, 4000]);
});

test("the query client carries ADR 0049's defaults", () => {
  const queries = createQueryClient().getDefaultOptions().queries;
  assert.equal(queries?.staleTime, 30_000);
  assert.equal(queries?.gcTime, 300_000);
  assert.equal(queries?.refetchOnWindowFocus, true);
});

test("a failed mutation toasts unless its caller handles it or it is a field error", () => {
  const forbidden = new ApiError("forbidden", 403);
  assert.equal(toastsMutationError(forbidden, false), true);
  assert.equal(toastsMutationError(forbidden, true), false);
  assert.equal(toastsMutationError(new ApiError("validation", 422), false), false);
  assert.equal(toastsMutationError(new Error("boom"), false), false);
  const locked = new ApiError("unauthenticated", 401, {
    type: "about:blank",
    title: "Session locked",
    status: 401,
    code: "session-locked",
  });
  assert.equal(toastsMutationError(locked, false), false);
  assert.equal(toastsMutationError(new ApiError("unauthenticated", 401), false), true);
  const stale = new ApiError("forbidden", 403, {
    type: "about:blank",
    title: "Sign in again",
    status: 403,
    code: "fresh-sign-in-needed",
  });
  assert.equal(toastsMutationError(stale, false), false);
});

test("the query client hands an unhandled mutation failure to the toast", async () => {
  const seen: string[] = [];
  const client = createQueryClient((error) => seen.push(error.kind));
  const failing = () => Promise.reject(new ApiError("forbidden", 403));
  await client
    .getMutationCache()
    .build(client, { mutationFn: failing })
    .execute(undefined)
    .catch(() => {});
  await client
    .getMutationCache()
    .build(client, { mutationFn: failing, onError: () => {} })
    .execute(undefined)
    .catch(() => {});
  assert.deepEqual(seen, ["forbidden"]);
});

test("a submitted slide marks My work and the home resume out of date", async () => {
  const client = createQueryClient();
  client.setQueryData(getListMyReviewTasksQueryKey(), { data: [], status: 200 });
  client.setQueryData(getGetMyHomeQueryKey(), { data: {}, status: 200 });
  client.setQueryData(getListProjectsQueryKey(), { data: [], status: 200 });
  client.setQueryData(getListMySlidesQueryKey({ project_id: "p", limit: 200 }), {
    data: {},
    status: 200,
  });
  await client
    .getMutationCache()
    .build(client, {
      mutationKey: getSubmitSlideReviewMutationKey(),
      mutationFn: () => Promise.resolve(null),
    })
    .execute(undefined);
  const stale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
  assert.equal(stale(getListMyReviewTasksQueryKey()), true);
  assert.equal(stale(getGetMyHomeQueryKey()), true);
  assert.equal(stale(getListMySlidesQueryKey({ project_id: "p", limit: 200 })), true);
  assert.equal(stale(getListProjectsQueryKey()), false);
  client.clear();
});

test("a draft route missing in production always toasts and never retries", () => {
  const missing = new DraftNotAvailableError("listThings", 404);
  assert.equal(toastsMutationError(missing, true), true);
  assert.equal(toastsMutationError(missing, false), true);
  assert.equal(shouldRetry(0, missing), false);
});
