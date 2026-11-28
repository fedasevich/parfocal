export type ExpiryWhen =
  | { day: "today"; time: string }
  | { day: "tomorrow"; time: string }
  | { day: "later"; dateTime: string };

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function expiryWhen(iso: string, now: Date = new Date()): ExpiryWhen {
  const at = new Date(iso);
  const time = timeOf(iso);
  const days = Math.round((startOfDay(at).getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (days === 0) return { day: "today", time };
  if (days === 1) return { day: "tomorrow", time };
  const dateTime = at.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return { day: "later", dateTime };
}
