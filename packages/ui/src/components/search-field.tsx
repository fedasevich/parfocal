import { Icon } from "@parfocal/ui/components/icon";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type SearchFieldProps = Omit<React.ComponentProps<"input">, "onChange" | "value" | "size"> & {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  size?: "default" | "lg";
};

const fieldSizes = {
  default: "h-7 gap-2 rounded-ctl px-2.5 text-caption",
  lg: "h-11 gap-2.5 rounded-lg px-3.5 text-lead",
} as const;

function SearchField({
  label,
  value,
  onValueChange,
  size = "default",
  className,
  ...props
}: SearchFieldProps) {
  return (
    <label
      data-slot="search-field"
      className={cn(
        "flex pointer-coarse:h-11 w-64 max-w-full items-center border border-line-strong bg-surf-field text-fg-faint focus-within:border-accent",
        fieldSizes[size],
        className,
      )}
    >
      <Icon name="search" size={size === "lg" ? "md" : "sm"} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent text-fg outline-none placeholder:text-fg-faint [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
    </label>
  );
}

export type { SearchFieldProps };
export { SearchField };
