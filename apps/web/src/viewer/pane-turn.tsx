import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import type { PaneSide } from "@parfocal/ui/components/viewer-tools";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";
import { paneName } from "../screens/viewer-tools/compare-layout.ts";
import {
  formatDegrees,
  parseDegrees,
  rotationStep,
  type TurnChange,
  wrapDegrees,
} from "../screens/viewer-tools/link-camera.ts";
import { useToolsLayout } from "../shell/tools-layout.ts";

const fineStep = 1;

export function PaneTurn({
  side,
  rotation,
  together,
  onTurn,
}: {
  side: PaneSide;
  rotation: number;
  together: boolean;
  onTurn: (change: TurnChange) => void;
}) {
  const { t } = useLingui();
  const name = paneName[side];
  const shown = formatDegrees(rotation);
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const invalid = draft !== null && parseDegrees(draft) === null;

  const commit = () => {
    const typed = draft;
    setDraft(null);
    if (cancelled.current || typed === null) {
      cancelled.current = false;
      return;
    }
    const angle = parseDegrees(typed);
    if (angle !== null && angle !== wrapDegrees(rotation)) onTurn({ to: angle });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.currentTarget.blur();
      return;
    }
    if (event.key === "Escape") {
      cancelled.current = true;
      event.currentTarget.blur();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step = (event.shiftKey ? rotationStep : fineStep) * (event.key === "ArrowUp" ? 1 : -1);
    const from = parseDegrees(draft ?? shown) ?? rotation;
    const next = wrapDegrees(from + step);
    setDraft(formatDegrees(next));
    onTurn({ to: next });
  };

  return (
    <fieldset
      aria-label={t`Rotate ${name} pane`}
      data-theme="dark"
      data-together={together ? "on" : "off"}
      className="m-0 flex min-w-0 items-center gap-1 rounded-full border-0 bg-chrome px-1.5 py-1 text-body-sm text-fg"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Button
        aria-label={t`Rotate ${name} pane left`}
        size="icon-xs"
        variant="ghost"
        className="rounded-full text-fg"
        onClick={() => onTurn({ by: -rotationStep })}
      >
        ↺
      </Button>
      <span className="flex items-center rounded-md bg-white/10 pr-1.5 font-mono focus-within:ring-1 focus-within:ring-white/60">
        <input
          data-testid={`rotation-${side}`}
          aria-label={t`Angle of the ${name} pane in degrees`}
          aria-invalid={invalid || undefined}
          title={t`Type an angle and press Enter. Arrow keys turn by 1°, with Shift by ${rotationStep}°.`}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          size={5}
          className={`h-6 w-12 bg-transparent py-0.5 pl-1.5 text-right outline-none ${invalid ? "text-bad" : ""}`}
          value={draft ?? shown}
          onFocus={(event) => {
            setDraft(shown);
            event.currentTarget.select();
          }}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
        <span aria-hidden="true">°</span>
      </span>
      <Button
        aria-label={t`Rotate ${name} pane right`}
        size="icon-xs"
        variant="ghost"
        className="rounded-full text-fg"
        onClick={() => onTurn({ by: rotationStep })}
      >
        ↻
      </Button>
      <Button
        aria-label={t`Reset ${name} pane rotation to 0°`}
        size="icon-xs"
        variant="ghost"
        className="rounded-full text-fg"
        onClick={() => onTurn({ to: 0 })}
      >
        0°
      </Button>
    </fieldset>
  );
}

export function PaneTurnPlace({ children }: { children: ReactNode }) {
  const docked = useToolsLayout() === "dock";
  return (
    <div
      className={`pointer-events-auto absolute right-3 z-4 ${docked ? "bottom-36" : "bottom-20"}`}
    >
      {children}
    </div>
  );
}
