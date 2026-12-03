export function lockAfterText(minutes: number | undefined): string {
  return minutes === undefined ? "" : `${minutes} min`;
}
