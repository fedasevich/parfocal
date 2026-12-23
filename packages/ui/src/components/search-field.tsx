import { Icon } from "@parfocal/ui/components/icon";
import { cn } from "@parfocal/ui/lib/utils";
import type * as React from "react";

type SearchFieldProps = Omit<React.ComponentProps<"input">, "onChange" | "value"> & {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
};

function SearchField({ label, value, onValueChange, className, ...props }: SearchFieldProps) {
  return (
    <label
      data-slot="search-field"
      className={cn(
        "flex h-7 pointer-coarse:h-11 w-64 max-w-full items-center gap-2 rounded-ctl border border-line-strong bg-surf-field px-2.5 text-caption text-fg-faint focus-within:border-accent",
        className,
      )}
    >
      <Icon name="search" size="sm" />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent text-caption text-fg outline-none placeholder:text-fg-faint [&::-webkit-search-cancel-button]:hidden"
        {...props}
      />
    </label>
  );
}

export type { SearchFieldProps };
export { SearchField };
