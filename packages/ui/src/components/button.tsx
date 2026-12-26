import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { Icon } from "@parfocal/ui/components/icon";
import { type BusyLayout, busyLayout, pressWhileBusy } from "@parfocal/ui/lib/busy-press";
import { cn } from "@parfocal/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-1.5 rounded-ctl border font-medium leading-none whitespace-nowrap transition-colors outline-none select-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent data-[state=focus]:outline-2 data-[state=focus]:outline-solid data-[state=focus]:outline-offset-2 data-[state=focus]:outline-accent active:not-disabled:not-aria-disabled:not-aria-[haspopup]:translate-y-px data-[state=pressed]:not-disabled:not-aria-disabled:translate-y-px disabled:cursor-not-allowed aria-disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        secondary:
          "border-line-strong bg-btn-bg text-fg hover:not-disabled:not-aria-disabled:border-fg-faint data-[state=hover]:border-fg-faint active:not-disabled:not-aria-disabled:bg-chrome-3 data-[state=pressed]:bg-chrome-3 disabled:border-line disabled:bg-chrome-2 disabled:text-fg-faint aria-disabled:border-line aria-disabled:bg-chrome-2 aria-disabled:text-fg-faint aria-expanded:border-fg-faint",
        default:
          "border-line-strong bg-btn-bg text-fg hover:not-disabled:not-aria-disabled:border-fg-faint data-[state=hover]:border-fg-faint active:not-disabled:not-aria-disabled:bg-chrome-3 data-[state=pressed]:bg-chrome-3 disabled:border-line disabled:bg-chrome-2 disabled:text-fg-faint aria-disabled:border-line aria-disabled:bg-chrome-2 aria-disabled:text-fg-faint aria-expanded:border-fg-faint",
        outline:
          "border-line-strong bg-btn-bg text-fg hover:not-disabled:not-aria-disabled:border-fg-faint data-[state=hover]:border-fg-faint active:not-disabled:not-aria-disabled:bg-chrome-3 data-[state=pressed]:bg-chrome-3 disabled:border-line disabled:bg-chrome-2 disabled:text-fg-faint aria-disabled:border-line aria-disabled:bg-chrome-2 aria-disabled:text-fg-faint aria-expanded:border-fg-faint",
        primary:
          "border-accent-fill bg-accent-fill text-on-accent hover:not-disabled:not-aria-disabled:border-transparent hover:not-disabled:not-aria-disabled:bg-[color-mix(in_srgb,var(--accent-fill)_88%,#000)] data-[state=hover]:border-transparent data-[state=hover]:bg-[color-mix(in_srgb,var(--accent-fill)_88%,#000)] active:not-disabled:not-aria-disabled:bg-[color-mix(in_srgb,var(--accent-fill)_76%,#000)] data-[state=pressed]:bg-[color-mix(in_srgb,var(--accent-fill)_76%,#000)] disabled:border-line disabled:bg-chrome-3 disabled:text-fg-dim aria-disabled:border-line aria-disabled:bg-chrome-3 aria-disabled:text-fg-dim",
        ghost:
          "border-transparent bg-transparent text-fg-dim hover:not-disabled:not-aria-disabled:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)] hover:not-disabled:not-aria-disabled:text-fg data-[state=hover]:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)] data-[state=hover]:text-fg aria-expanded:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)] aria-expanded:text-fg active:not-disabled:not-aria-disabled:bg-[color-mix(in_srgb,var(--fg)_14%,transparent)] data-[state=pressed]:bg-[color-mix(in_srgb,var(--fg)_14%,transparent)] data-[state=pressed]:text-fg disabled:text-fg-faint aria-disabled:text-fg-faint",
        selected: "border-accent bg-accent-soft text-fg [&_svg]:text-accent",
        destructive:
          "border-line-strong bg-btn-bg text-bad hover:not-disabled:not-aria-disabled:border-bad disabled:border-line disabled:text-fg-faint",
        link: "border-transparent bg-transparent text-accent underline-offset-2 hover:underline disabled:text-fg-faint aria-disabled:text-fg-faint",
      },
      size: {
        default: "h-8 px-3 text-body-sm",
        md: "h-8 px-3 text-body-sm",
        xs: "h-6 gap-1 px-2 text-caption [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 px-2.5 text-caption",
        lg: "h-10 gap-2 px-4 text-body",
        text: "border-0 p-0 leading-[inherit]",
        icon: "size-8 p-0",
        "icon-xs": "size-6 p-0 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 p-0",
        "icon-lg": "size-10 p-0",
      },
      block: {
        true: "w-full",
        false: "",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
      block: false,
    },
  },
);

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    state?: "hover" | "pressed" | "focus" | undefined;
    busy?: boolean | undefined;
  };

const busyClasses: Record<BusyLayout, string> = {
  idle: "",
  icon: "cursor-progress [&>[data-slot=button-spinner]+svg]:hidden",
  cover: "relative cursor-progress",
};

function ButtonSpinner({ cover }: { cover: boolean }) {
  return (
    <svg
      data-slot="button-spinner"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={cn("animate-spin", cover && "absolute inset-0 m-auto")}
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Button({
  className,
  variant,
  size,
  block,
  state,
  busy = false,
  children,
  onClick,
  ...props
}: ButtonProps) {
  const layout = busyLayout(busy, children, [Icon]);
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant ?? "secondary"}
      data-state={state}
      data-busy={busy || undefined}
      aria-busy={busy || undefined}
      className={cn(buttonVariants({ variant, size, block }), busyClasses[layout], className)}
      onClick={pressWhileBusy(busy, onClick)}
      {...props}
    >
      {layout === "idle" ? (
        children
      ) : layout === "icon" ? (
        <>
          <ButtonSpinner cover={false} />
          {children}
        </>
      ) : (
        <>
          <ButtonSpinner cover />
          <span
            data-slot="button-label"
            className="inline-flex items-center justify-center gap-[inherit] opacity-0"
          >
            {children}
          </span>
        </>
      )}
    </ButtonPrimitive>
  );
}

export { Button, type ButtonProps, buttonVariants };
