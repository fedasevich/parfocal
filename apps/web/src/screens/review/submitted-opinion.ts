import { getGetOpinionQueryKey, type getOpinionResponse } from "@parfocal/api-client";
import type { QueryClient } from "@tanstack/react-query";

export async function markOpinionSubmitted(
  queryClient: QueryClient,
  taskId: string,
  slideId: string,
): Promise<void> {
  const queryKey = getGetOpinionQueryKey(taskId, slideId);
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueryData<getOpinionResponse>(queryKey, (before) =>
    before?.status === 200 ? { ...before, data: { ...before.data, draft: false } } : before,
  );
  if (queryClient.getQueryData(queryKey) === undefined) {
    void queryClient.invalidateQueries({ queryKey });
  }
}
