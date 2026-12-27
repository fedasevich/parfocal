import assert from "node:assert/strict";
import { test } from "node:test";
import { getGetOpinionQueryKey } from "@parfocal/api-client";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { markOpinionSubmitted } from "../src/screens/review/submitted-opinion.ts";

const opinion = (draft: boolean) => ({ status: 200, data: { draft, answers: {} } });

const isDraft = (client: QueryClient, key: readonly unknown[]) =>
  client.getQueryData<ReturnType<typeof opinion>>(key)?.data.draft;

test("a reload of the draft that answers after the submit does not open the slide again", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const key = getGetOpinionQueryKey("task", "slide");
  let onServer = opinion(true);
  const answers: (() => void)[] = [];
  const observer = new QueryObserver(client, {
    queryKey: key,
    queryFn: () => {
      const read = onServer;
      return new Promise<typeof read>((done) => answers.push(() => done(read)));
    },
    initialData: opinion(true),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const stop = observer.subscribe(() => undefined);
  const settle = () => new Promise((done) => setTimeout(done, 5));

  void client.invalidateQueries({ queryKey: key });
  await settle();
  assert.equal(answers.length, 1);
  onServer = opinion(false);
  await markOpinionSubmitted(client, "task", "slide");
  assert.equal(isDraft(client, key), false);

  answers[0]?.();
  await settle();
  assert.equal(isDraft(client, key), false);
  assert.equal(answers.length, 1);
  stop();
  client.clear();
});

test("an opinion that was still loading for the first time is loaded again after the submit", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const key = getGetOpinionQueryKey("task", "slide");
  const answers: ((value: ReturnType<typeof opinion>) => void)[] = [];
  const observer = new QueryObserver(client, {
    queryKey: key,
    queryFn: () =>
      new Promise<ReturnType<typeof opinion>>((done) => {
        answers.push(done);
      }),
  });
  const stop = observer.subscribe(() => undefined);
  const settle = () => new Promise((done) => setTimeout(done, 5));

  await settle();
  await markOpinionSubmitted(client, "task", "slide");
  await settle();
  assert.equal(answers.length, 2);
  answers[0]?.(opinion(true));
  answers[1]?.(opinion(false));
  await settle();
  assert.equal(isDraft(client, key), false);
  stop();
  client.clear();
});
