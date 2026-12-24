import { Trans, useLingui } from "@lingui/react/macro";
import type { AiLaunch, AiRunSlide } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { ProgressBar } from "@parfocal/ui/components/progress-meter";
import { StatusTag } from "@parfocal/ui/components/tag";
import { cn } from "@parfocal/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import { SlideThumb } from "../slide-thumb.tsx";
import { useAiRunActions } from "./ai-run-actions.ts";
import { launchStatusLook, slideName, slideStatusLook } from "./ai-runs-model.ts";

export function RunStatus({ launch }: { launch: AiLaunch }) {
  const look = launchStatusLook(launch);
  return <StatusTag tone={look.tone}>{look.text}</StatusTag>;
}

export function RunProgress({ launch }: { launch: AiLaunch }) {
  const { t } = useLingui();
  return (
    <ProgressBar
      aria-label={t`Slides done`}
      value={Math.round((100 * launch.done) / Math.max(1, launch.slides.length))}
    />
  );
}

const toneClass = {
  running: "text-accent",
  done: "text-fg-dim",
  failed: "text-warn",
  muted: "text-fg-dim",
};

export function SlideStatus({ slide }: { slide: AiRunSlide }) {
  const look = slideStatusLook(slide);
  return <span className={toneClass[look.tone]}>{look.text}</span>;
}

export function Thumb({ slide }: { slide: AiRunSlide }) {
  const frame = cn(
    "h-7.5 w-11 flex-none rounded",
    slide.status === "failed" && "outline-2 outline-warn",
  );
  if (slide.blinded)
    return (
      <span
        aria-hidden="true"
        className={cn(frame, "grid place-content-center bg-chrome-3 text-fg-faint")}
      >
        <Icon name="eye-off" />
      </span>
    );
  return <SlideThumb slideId={slide.slide_id} file={slide.name ?? ""} className={frame} />;
}

export function SlideLink({
  launch,
  slide,
  className,
}: {
  launch: AiLaunch;
  slide: AiRunSlide;
  className?: string;
}) {
  const actions = useAiRunActions();
  return (
    <a
      data-phi
      href={actions.viewerHref(launch, slide)}
      className={cn("text-fg no-underline wrap-anywhere hover:underline", className)}
    >
      {slideName(slide, launch.slides.length)}
    </a>
  );
}

export function UsedIn({ launch }: { launch: AiLaunch }) {
  return (
    <span className="text-fg-dim">
      <Trans>Used in</Trans>{" "}
      {launch.tasks.map((task, index) => (
        <Fragment key={task.id}>
          {index > 0 ? ", " : null}
          <Link to="/tasks/$taskId" params={{ taskId: task.id }} className="text-accent">
            {task.name}
          </Link>
        </Fragment>
      ))}
    </span>
  );
}

export function TextButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant="link"
      size="xs"
      className={cn("h-auto w-fit justify-start px-0", className)}
      {...props}
    />
  );
}
