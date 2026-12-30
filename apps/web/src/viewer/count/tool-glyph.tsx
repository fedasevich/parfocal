import { Icon, type IconName } from "@parfocal/ui/components/icon";
import type { CountTool } from "./count-tools.ts";

const icons: Readonly<Record<Exclude<CountTool, "count-merge" | "count-reshape">, IconName>> = {
  "count-select": "select",
  "count-hand": "hand",
  "count-loop": "free",
  "count-click": "smart",
  "count-add": "plus",
};

export function ToolGlyph({ tool, small = false }: { tool: CountTool; small?: boolean }) {
  if (tool !== "count-merge" && tool !== "count-reshape")
    return <Icon name={icons[tool]} size={small ? "sm" : "md"} />;
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={small ? "size-4" : "size-4.5"}
    >
      {tool === "count-merge" ? (
        <>
          <path d="M12 6.6a6 6 0 110 10.8 6 6 0 110-10.8z" />
          <path d="M12 9.5v5" strokeDasharray="1.6 1.7" />
        </>
      ) : (
        <>
          <path d="M14 5.2A7.5 7.5 0 106 18.8c3 1 6.5.2 8.3-2" />
          <path d="M14 5.2c3.5 1.2 1.3 4 5.5 6.1-3 2-2.3 3.5-5.2 5.5" />
          <rect x="17.6" y="9.4" width="3.8" height="3.8" rx="0.6" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
