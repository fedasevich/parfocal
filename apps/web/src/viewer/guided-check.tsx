import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Keycap } from "@parfocal/ui/components/keycap";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CheckedAiObject } from "../annotations/annotate-task.ts";
import { confirmAction } from "../annotations/check-state.ts";
import {
  areaAround,
  checkQueueOf,
  classAction,
  currentOf,
  deleteAction,
  guidedActions,
  nextAction,
  skippedState,
  startState,
} from "../annotations/guided-check.ts";
import { useBindings } from "../keys/personal-keys.ts";
import type { Fired } from "../keys/registry.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { guidedZoomLimit } from "./stage-geometry.ts";
import { useScoreHidden } from "./use-score-hidden.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

type GuidedCheckProps = {
  engine: ViewerEngine;
  objects: readonly CheckedAiObject[];
  storedOrder: readonly string[] | null;
  locked: boolean;
  canReclass: boolean;
  onCurrent: (object: string | null) => void;
  onConfirm: () => void;
  onDelete: () => void;
  onReclass: () => void;
  onLeave: () => void;
};

export function GuidedCheck({
  engine,
  objects,
  storedOrder,
  locked,
  canReclass,
  onCurrent,
  onConfirm,
  onDelete,
  onReclass,
  onLeave,
}: GuidedCheckProps) {
  const { t } = useLingui();
  const scoreHidden = useScoreHidden();
  const [state, setState] = useState(startState);
  const queue = useMemo(
    () => checkQueueOf(objects, state.skipped, storedOrder),
    [objects, state.skipped, storedOrder],
  );
  const current = currentOf(queue, state);
  const object = objects.find((item) => item.object === current);
  const outside = objects.filter((item) => item.check === "unchecked").length;
  const allChecked =
    outside === 0
      ? t`Every AI object is checked.`
      : t`Every AI object this task asks about is checked. ${plural(outside, { one: "# more on the slide is", other: "# more on the slide are" })} not checked.`;

  useLayoutEffect(() => {
    onCurrent(current);
  }, [current, onCurrent]);

  const flownTo = useRef<string | null>(null);
  useEffect(() => {
    if (object === undefined || flownTo.current === object.object) return;
    flownTo.current = object.object;
    const area = areaAround(object.geometry);
    if (area !== null) void engine.flyToArea(area, guidedZoomLimit);
  }, [object, engine]);

  const latest = useRef({ queue, state, locked, onDelete, onReclass });
  latest.current = { queue, state, locked, onDelete, onReclass };
  const bindings = useBindings(["annotate"], guidedActions);
  const onFire = useCallback((fired: Fired) => {
    if (fired.phase !== "press") return;
    const now = latest.current;
    if (fired.action === nextAction) setState(skippedState(now.queue, now.state));
    if (now.locked) return;
    if (fired.action === deleteAction) now.onDelete();
    if (fired.action === classAction) now.onReclass();
  }, []);
  useHotkeys(bindings, onFire);

  return (
    <section
      aria-label={t`Guided check`}
      data-testid="guided-check"
      data-current={current ?? ""}
      data-left={queue.length}
      className="grid gap-2 rounded-ctl border border-line bg-chrome-2 p-2"
    >
      <p className="m-0 text-body-sm" data-testid="guided-line">
        {object === undefined
          ? allChecked
          : scoreHidden
            ? t`${object.object} · ${queue.length} left`
            : object.score === null
              ? t`${object.object} · no score · ${queue.length} left`
              : t`${object.object} · score ${object.score.toFixed(2)} · ${queue.length} left`}
      </p>
      {object === undefined ? null : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" disabled={locked} onClick={onConfirm}>
            <Trans>Confirm</Trans> <Keycap action={confirmAction} keys="D" size="sm" />
          </Button>
          <Button size="sm" disabled={locked || !canReclass} onClick={onReclass}>
            <Trans>Next class</Trans> <Keycap action={classAction} keys="⇧Y" size="sm" />
          </Button>
          <Button size="sm" disabled={locked} onClick={onDelete}>
            <Trans>Delete</Trans> <Keycap action={deleteAction} keys="⇧X" size="sm" />
          </Button>
          <Button size="sm" onClick={() => setState(skippedState(queue, state))}>
            <Trans>Skip</Trans> <Keycap action={nextAction} keys="⇧E" size="sm" />
          </Button>
        </div>
      )}
      <Button size="sm" variant="secondary" onClick={onLeave}>
        <Trans>Leave the guided check</Trans>
      </Button>
    </section>
  );
}
