export const onMac = (): boolean =>
  typeof navigator === "undefined" || /mac|iphone|ipad/i.test(navigator.platform);

const namesOf = (mods: string): string[] => [
  ...(/[⌃⌘]/.test(mods) ? ["Ctrl"] : []),
  ...(mods.includes("⌃") && mods.includes("⌘") ? ["Win"] : []),
  ...(mods.includes("⌥") ? ["Alt"] : []),
  ...(mods.includes("⇧") ? ["Shift"] : []),
];

export function keyText(text: string, mac: boolean = onMac()): string {
  if (mac) return text;
  return text
    .replace(/([⌃⌥⇧⌘]+)(?=(\S?)(\s|$)?)/g, (_, mods: string, next: string, end?: string) => {
      const alone =
        next === "" ||
        (next === "." && end !== undefined) ||
        (next === "," && end?.trim() === "" && end !== "");
      return `${namesOf(mods).join("+")}${alone ? "" : "+"}`;
    })
    .replace(/⌫/g, "Backspace")
    .replace(/Ctrl(?:, | or )Ctrl/g, "Ctrl");
}
