let current: string | null = null;

export function setEditReason(reason: string | null): void {
  current = reason;
}

export function editReasonParams(): { reason: string } | undefined {
  return current === null ? undefined : { reason: current };
}

export function withEditReason(url: string): string {
  if (current === null || url.includes("reason=") || !url.includes("/shared-layer/")) return url;
  return `${url}${url.includes("?") ? "&" : "?"}reason=${encodeURIComponent(current)}`;
}
