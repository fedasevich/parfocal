import { buttonVariants } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Link } from "@tanstack/react-router";
import { slideLink } from "../shell/slide-link.ts";

export type ViewerTarget = {
  projectId: string;
  slideId: string;
  taskId?: string | undefined;
  object?: string | undefined;
};

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

export function ViewerLink({ target, label }: { target: ViewerTarget; label: string }) {
  return (
    <Link
      {...slideLink(target)}
      aria-label={label}
      title={label}
      data-testid="viewer-link"
      onClick={stop}
      className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
    >
      <Icon name="eye" />
    </Link>
  );
}
