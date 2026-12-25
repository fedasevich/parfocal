import { CheckStateTag, OriginMark } from "@parfocal/ui/components/annotate-task";
import { Button } from "@parfocal/ui/components/button";
import { type ComponentProps, memo } from "react";
import type { CheckedAiObject } from "../annotations/annotate-task.ts";

export const AiObjectRow = memo(function AiObjectRow({
  object,
  pressed,
  author,
  onPick,
}: {
  object: CheckedAiObject;
  pressed: boolean;
  author: ComponentProps<typeof OriginMark>["author"];
  onPick: (object: string) => void;
}) {
  return (
    <li>
      <Button
        variant="ghost"
        size="text"
        block
        aria-pressed={pressed}
        data-list-item=""
        tabIndex={-1}
        data-testid="task-object"
        data-origin={object.origin}
        onClick={() => onPick(object.object)}
        className="justify-start gap-2 px-1.5 py-1 text-body-sm font-normal text-fg aria-pressed:bg-accent-soft"
      >
        <span className="w-9 shrink-0 font-mono">{object.object}</span>
        <OriginMark origin={object.origin} author={author} />
        <CheckStateTag state={object.check} className="ml-auto" />
      </Button>
    </li>
  );
});
