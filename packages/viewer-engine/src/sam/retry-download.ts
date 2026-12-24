import { ModelDownloadError } from "./model-cache.ts";

export const downloadRetryMs = 1000;

function mayPass(error: unknown): boolean {
  if (!(error instanceof ModelDownloadError)) return true;
  if (error.reason === "http") return error.status === null || error.status >= 500;
  return error.reason === "truncated";
}

export async function retryDownload<T>(
  download: () => Promise<T>,
  waitMs: number = downloadRetryMs,
): Promise<T> {
  try {
    return await download();
  } catch (error) {
    if (!mayPass(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    return download();
  }
}
