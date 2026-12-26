import { Button } from "@parfocal/ui/components/button";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { Zone } from "@parfocal/ui/components/zone";
import { cn } from "@parfocal/ui/lib/utils";

export type TaskCardProps = {
  selected?: boolean;
  quiet?: boolean;
  colour: string;
  title: string;
  sub: string;
  description?: string | undefined;
  progress?: { value: number; label: string };
  tags: React.ReactNode;
  action?: { label: string; primary: boolean; run: () => void };
  onSelect: () => void;
};

export function TaskCard({
  selected = false,
  quiet = false,
  colour,
  title,
  sub,
  description,
  progress,
  tags,
  action,
  onSelect,
}: TaskCardProps) {
  return (
    <Zone
      as="li"
      highlight={selected}
      data-task-card=""
      className={cn(
        "m-0 list-none items-center gap-3.5 px-3.5 py-(--density-list-row-y)",
        action ? "grid-cols-[6px_1fr_auto_auto]" : "grid-cols-[6px_1fr_auto]",
        !selected && "hover:border-line-strong",
      )}
    >
      <button
        type="button"
        aria-pressed={quiet ? undefined : selected}
        data-list-row={quiet ? undefined : ""}
        data-tour="my-work-task"
        data-vt-source={quiet ? undefined : ""}
        {...(quiet ? { "data-tour": undefined } : {})}
        onClick={onSelect}
        className={`grid cursor-pointer grid-cols-subgrid items-center gap-3.5 border-0 bg-transparent p-0 text-left font-[inherit] text-[inherit] col-span-3`}
      >
        <span
          aria-hidden="true"
          data-task-bar=""
          className="h-10 rounded-[3px] max-[1240px]:row-span-2"
          style={{ background: colour }}
        />
        <div className="min-w-0 max-[1240px]:col-span-2">
          <b className={`text-body ${quiet ? "font-medium text-fg-dim" : "font-semibold text-fg"}`}>
            {title}
          </b>
          <small
            className={`mt-0.5 block text-caption text-fg-dim ${progress || description ? "mb-1.5" : ""}`}
          >
            {sub}
          </small>
          {description ? (
            <p
              data-phi=""
              className="m-0 mb-1.5 line-clamp-2 text-body-sm whitespace-pre-line text-fg-dim"
            >
              {description}
            </p>
          ) : null}
          {progress ? (
            <ProgressBar
              className="max-w-85"
              value={progress.value}
              label={progress.label}
              valueText={`${progress.value}%`}
            />
          ) : null}
        </div>
        <span className="flex items-center gap-2 max-[1240px]:col-span-2 max-[1240px]:col-start-2 max-[1240px]:row-start-2">
          {tags}
        </span>
      </button>
      {action ? (
        <Button variant={action.primary ? "primary" : "secondary"} onClick={action.run}>
          {action.label}
        </Button>
      ) : null}
    </Zone>
  );
}
