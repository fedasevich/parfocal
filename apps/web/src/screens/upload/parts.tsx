import { Trans, useLingui } from "@lingui/react/macro";
import type { LinkRenderer } from "@parfocal/ui/components/app-shell";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { TextLink } from "@parfocal/ui/components/text-link";
import { cn } from "@parfocal/ui/lib/utils";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { type DroppedItem, fromFileList, readDropped } from "../../upload/drop.ts";

export function useCrumbLink(): LinkRenderer {
  const router = useRouter();
  return ({ href, children, ...props }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      {children}
    </a>
  );
}

export function Thumb({ className }: { className?: string }) {
  return (
    <i
      aria-hidden="true"
      className={cn("h-7 w-10 flex-none rounded-sm border border-line bg-surf-section", className)}
    />
  );
}

export function FileIcon() {
  return (
    <span className="grid w-10 place-items-center text-fg-faint">
      <Icon name="file" />
    </span>
  );
}

export function FileName({ name, detail }: { name: ReactNode; detail: ReactNode }) {
  return (
    <span className="grid min-w-0 gap-0.5">
      <b className="truncate font-mono text-body-sm font-medium text-fg">{name}</b>
      <small className="truncate text-caption text-fg-faint">{detail}</small>
    </span>
  );
}

export function FileRow({
  lead,
  name,
  detail,
  end,
}: {
  lead: ReactNode;
  name: ReactNode;
  detail: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className="grid min-h-12 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-line py-1.5 pr-2 pl-3 [&+&]:border-t">
      {lead}
      <FileName name={name} detail={detail} />
      {end}
    </div>
  );
}

export function FileList({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      data-phi=""
      className={cn(
        "grid min-w-0 overflow-hidden rounded-[10px] border border-surf-edge bg-surf-panel",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function FileDropZone({
  title,
  label,
  lead,
  pick,
  detail,
  inputLabel,
  accept,
  multiple = false,
  testId = "drop-zone",
  inputTestId = "file-input",
  compact = false,
  pickerRef,
  onFiles,
}: {
  title: ReactNode;
  label: string;
  lead?: ReactNode;
  pick: ReactNode;
  detail: ReactNode;
  inputLabel: string;
  accept?: string;
  multiple?: boolean;
  testId?: string;
  inputTestId?: string;
  compact?: boolean;
  pickerRef?: RefObject<HTMLInputElement | null>;
  onFiles: (items: DroppedItem[]) => void;
}) {
  const ownPicker = useRef<HTMLInputElement>(null);
  const picker = pickerRef ?? ownPicker;
  const [dragging, setDragging] = useState(false);
  return (
    <section
      data-testid={testId}
      aria-label={label}
      onDragOver={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        void readDropped(event.dataTransfer).then((items) => {
          if (items.length > 0) onFiles(items);
        });
      }}
      className={cn(
        "grid justify-items-center gap-2 rounded-xl border-2 border-dashed text-center",
        compact ? "px-4 py-5" : "px-6 py-8",
        dragging ? "border-accent bg-chrome-2" : "border-line-strong",
      )}
    >
      <Icon name="upload" size={compact ? "md" : "lg"} className="text-accent" />
      <b className="text-body text-fg">{title}</b>
      <span className="text-body-sm text-fg-dim">
        {lead}
        <TextLink onClick={() => picker.current?.click()}>{pick}</TextLink>
        {detail}
      </span>
      <input
        ref={picker}
        type="file"
        multiple={multiple}
        accept={accept}
        data-testid={inputTestId}
        aria-label={inputLabel}
        className="sr-only"
        onChange={(event) => {
          const items = fromFileList(event.currentTarget.files);
          event.currentTarget.value = "";
          if (items.length > 0) onFiles(items);
        }}
      />
    </section>
  );
}

export function FormatsLink(props: { onClick: () => void; "data-tour"?: string }) {
  return (
    <TextLink tone="quiet" {...props}>
      <Icon name="help" />
      <Trans>What files work?</Trans>
    </TextLink>
  );
}

export function StepsToggle({
  done,
  total,
  open,
  label,
  onToggle,
}: {
  done: number;
  total: number;
  open: boolean;
  label?: string;
  onToggle: () => void;
}) {
  const { t } = useLingui();
  return (
    <Button
      size="xs"
      aria-expanded={open}
      aria-label={label}
      title={t`${open ? "Hide" : "Show"} the processing steps`}
      onClick={onToggle}
    >
      <span className="font-mono">
        <Trans>
          {done} of {total}
        </Trans>
      </span>
      <Icon name="down" className={cn(open && "rotate-180")} />
    </Button>
  );
}

export function CheckRow({ tone, children }: { tone: "ok" | "warn"; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[16px_minmax(0,1fr)] items-start gap-2.5 text-body-sm leading-[1.45] text-fg">
      <Icon
        name={tone === "ok" ? "check" : "warn"}
        className={cn("mt-0.5", tone === "ok" ? "text-ok" : "text-warn")}
      />
      <span>{children}</span>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-body-sm font-semibold text-fg">{label}</span>
      {children}
    </div>
  );
}

export function ReadOnly({ value, end }: { value: string; end?: ReactNode }) {
  return (
    <div className="flex min-h-8 items-center gap-2 rounded-ctl border border-line-strong bg-surf-field px-2.5">
      <span className="min-w-0 flex-1 truncate font-mono text-body-sm text-fg">{value}</span>
      {end}
    </div>
  );
}

export function SlideOverlay({
  kind,
  height = 160,
}: {
  kind: "off" | "heat" | "regions";
  height?: number;
}) {
  const width = Math.round(height * 1.45);
  return (
    <span
      aria-hidden="true"
      className="relative block overflow-hidden rounded-md border border-line bg-white"
      style={{ height, width }}
    >
      <span className="absolute inset-0 bg-surf-section" />
      {kind === "regions" ? (
        <span className="absolute inset-[22%_30%_28%_24%] rounded-[40%] border-2 border-dashed border-[#22d3ee] bg-[rgb(34_211_238/0.18)]" />
      ) : (
        <span
          className={cn(
            "absolute bg-accent-soft",
            kind === "off" ? "top-0 left-0 h-1/4 w-1/4" : "inset-0",
          )}
        />
      )}
    </span>
  );
}
