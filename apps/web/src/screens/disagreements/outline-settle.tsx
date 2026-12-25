import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { type ReactNode, useState } from "react";
import { OutlineToolButtons } from "../../viewer/stage-outline-tools.tsx";
import type { OutlineDrawing } from "./outline-drawing.ts";

export type OutlineChoice = {
  readonly key: string;
  readonly label: ReactNode;
  readonly hex: string;
};

export type SettledFrom = string | null | undefined;

export function OutlineSettle({
  choices,
  settledFrom,
  drawing,
  canCopy,
  active,
  busy,
  onPick,
  onOriginal,
  onDraw,
  onDone,
  drawn = false,
}: {
  choices: readonly OutlineChoice[];
  settledFrom: SettledFrom;
  drawing: OutlineDrawing;
  canCopy: boolean;
  active: boolean;
  busy: boolean;
  onPick: (key: string) => void;
  onOriginal?: (() => void) | undefined;
  onDraw: (how: "copy" | "scratch") => void;
  onDone: () => void;
  drawn?: boolean;
}) {
  const { t } = useLingui();
  const settled = settledFrom === undefined ? "none" : settledFrom === null ? "drawn" : "picked";
  const [pressed, setPressed] = useState<string | null>(null);
  return (
    <section
      aria-label={t`Final outline`}
      data-testid="outline-settle"
      data-settled={settled}
      className="grid gap-1.5 rounded-zone bg-surf-panel px-3 py-2 text-body-sm"
    >
      <b className="font-semibold">
        <Trans>Final outline</Trans>
      </b>
      {choices.map((choice) => (
        <span key={choice.key} className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="inline-block h-0.5 w-5 rounded-full"
              style={{ backgroundColor: choice.hex }}
            />
            {choice.label}
          </span>
          <Button
            size="xs"
            variant={settledFrom === choice.key ? "primary" : "secondary"}
            aria-pressed={settledFrom === choice.key}
            disabled={(busy && pressed !== choice.key) || active}
            busy={busy && pressed === choice.key}
            onClick={() => {
              setPressed(choice.key);
              onPick(choice.key);
            }}
          >
            {settledFrom === choice.key ? <Trans>Settled</Trans> : <Trans>Use this outline</Trans>}
          </Button>
        </span>
      ))}
      {onOriginal ? (
        <Button
          size="xs"
          variant="secondary"
          className="justify-self-end"
          disabled={busy || active}
          onClick={onOriginal}
        >
          {drawn ? <Trans>Use the original outline</Trans> : <Trans>Use the AI's outline</Trans>}
        </Button>
      ) : null}
      {active ? (
        <span className="grid gap-1.5">
          <small className="text-caption text-fg-dim">
            {drawing.work?.sketch ? (
              <Trans>
                Click to place points. Double click, Enter or Finish outline closes the outline,
                then you can adjust it. Decision keys wait until you finish.
              </Trans>
            ) : (
              <Trans>
                Drag a point, or a small dot between two points to add one. To remove a point,
                select it and use Remove point or Backspace. Done settles the outline, and decision
                keys wait until then.
              </Trans>
            )}
          </small>
          {drawing.crossing ? (
            <small role="status" className="text-caption text-bad">
              <Trans>Outline crosses itself</Trans>
            </small>
          ) : null}
          <OutlineToolButtons
            size="xs"
            work={drawing.work}
            crossing={drawing.crossing}
            drawn={drawn}
            onWork={drawing.onWork}
            onCommit={onDone}
            onDiscard={drawing.stop}
          />
        </span>
      ) : (
        <span className="flex items-center justify-between gap-2">
          <small className="text-caption text-fg-dim">
            {settled === "drawn" ? (
              <Trans>A new outline is settled.</Trans>
            ) : settled !== "none" ? null : choices.length === 0 && drawn ? (
              <Trans>Adjust the drawn outline if it is wrong.</Trans>
            ) : choices.length === 0 ? (
              <Trans>Adjust the AI's outline if it is wrong.</Trans>
            ) : canCopy ? (
              <Trans>Pick one outline, or adjust it yourself.</Trans>
            ) : (
              <Trans>Pick one outline or draw a new one.</Trans>
            )}
          </small>
          <Button
            size="xs"
            variant="secondary"
            disabled={busy}
            onClick={() => onDraw(canCopy ? "copy" : "scratch")}
          >
            {canCopy ? <Trans>Adjust the outline</Trans> : <Trans>Draw a new outline</Trans>}
          </Button>
        </span>
      )}
    </section>
  );
}
