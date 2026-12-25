import { ApiError } from "@parfocal/api-client";

export const refusedByServer = (error: unknown): boolean =>
  error instanceof ApiError && error.status >= 400 && error.status < 500;
