import { cn } from "@parfocal/ui/lib/utils";

const paths = {
  split: "M12 3v2.5M12 9v2.5M12 15v2.5M12 21v-.5M8.5 6H4v12h4.5M15.5 6H20v12h-4.5",
  merge: "M4 5h9v5M4 5v9h5M20 19h-9v-5M20 19v-9h-5M9 14h2M13 10h2",
  type: "M4 4.5h7.5L20 13l-7 7-9-8.5zM8 8.5h.01",
} as const;

export type EditIconName = keyof typeof paths;

export function EditIcon({ name, className }: { name: EditIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4 shrink-0", className)}
    >
      <path d={paths[name]} />
    </svg>
  );
}
