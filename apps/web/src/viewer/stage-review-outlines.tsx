import type { ReviewObject } from "@parfocal/api-client";
import type { DisplaySettings } from "@parfocal/ui/components/display-panel";
import { ClassVisibility } from "@parfocal/ui/components/visualize";
import type { ShownAlpha } from "@parfocal/viewer-engine";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Whole } from "../annotations/whole-shape.ts";
import { currentType, type Retype, retypesKey, retypesOf } from "../screens/review/current-type.ts";
import { showsClaim } from "../screens/review/decision-style.ts";
import { reviewedSetKey, shownSetsOf } from "../screens/review/display-model.ts";
import { drawChoicesOf } from "../screens/review/display-tab.tsx";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { useDisplayDefaults } from "../shell/display-defaults.ts";
import { paintFor } from "./class-paint.ts";
import { wholeOfItem } from "./current-shape.ts";
import {
  isClassHidden,
  useClassSwitches,
  useHiddenClasses,
  useNamedClasses,
  useTellHiddenObjects,
} from "./hidden-classes.ts";
import { DockCard } from "./inspector-slots.tsx";
import type { ViewerModule } from "./magnification-control.tsx";
import { ringOfFix } from "./ring-of-fix.ts";
import { taskSide, useMapHost, useSlideMap } from "./slide-maps.ts";
import { placedObjects } from "./stage-geometry.ts";
import type { ReviewFate, ReviewFix } from "./stage-review-fixes.ts";
import { sampleOf, useCellsBigEnough } from "./stage-slide-marks.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

const noIds: readonly string[] = [];

const overlayId = "review-objects";

const dimmedShare = 0.35;

const decisionNames = new Set(["agree", "disagree", "unsure"]);

function decisionNameOf(value: string | undefined) {
  return value !== undefined && decisionNames.has(value)
    ? (value as "agree" | "disagree" | "unsure")
    : null;
}

const withoutClaim = (objects: readonly ReviewObject[]): readonly ReviewObject[] =>
  objects.map((item) => ({ ...item, class_name: "", score: null }));

type Placed = ReturnType<typeof placedObjects>;

function useDrawing(
  engine: ViewerEngine,
  module: ViewerModule,
  id: string,
  kind: "nuclei" | "human-annotations",
  objects: Placed,
  choices: ReturnType<typeof drawChoicesOf>,
  current: string | null,
): ShownAlpha[] {
  const host = useMapHost(engine, taskSide);
  const drawing = useMemo(
    () => module.createObjectDrawing({ id, host, kind }),
    [module, host, id, kind],
  );
  const [shown, setShown] = useState<ShownAlpha[]>([]);
  useEffect(() => () => drawing.clear(), [drawing]);
  useEffect(() => {
    drawing.setObjects(objects);
    drawing.setChoices(choices);
    drawing.setCurrent(current);
    setShown([...(drawing.result()?.shown ?? [])]);
  }, [drawing, objects, choices, current]);
  return shown;
}

function withDecisions(shown: Placed, decisionKey: string): Placed {
  if (decisionKey === "") return shown;
  const decided = new Map(JSON.parse(decisionKey) as [string, string][]);
  return shown.map((item) => ({ ...item, decision: decisionNameOf(decided.get(item.id)) }));
}

const wholeRecord = (whole: Whole | undefined) => (whole === undefined ? null : { ...whole });

function reviewedObjects(
  objects: readonly ReviewObject[],
  fixed: ReadonlyMap<string, ReviewFix>,
  fates: ReadonlyMap<string, ReviewFate>,
  classes: readonly { id: string; name: string }[],
  retypes: ReadonlyMap<string, Retype>,
): ReviewObject[] {
  return objects.flatMap((item) => {
    const fate = fates.get(item.object);
    if (fate?.kind === "merged") return [];
    if (fate?.kind === "split") {
      return fate.parts.map((part) => ({
        ...item,
        object: part.object,
        outline: part.outline,
        whole: wholeRecord(part.whole),
      }));
    }
    const fix = fixed.get(item.object);
    if (fix === undefined || fix.deleted) return [];
    return [
      {
        ...item,
        outline: ringOfFix(fix) ?? item.outline ?? null,
        whole: wholeRecord(wholeOfItem(item, fix)),
        class_name: currentType(item, classes, retypes.get(item.object), fix),
      },
    ];
  });
}

function ReviewClassSwitches({
  engine,
  objects,
  projectClasses,
}: {
  engine: ViewerEngine;
  objects: readonly ReviewObject[];
  projectClasses: Parameters<typeof placedObjects>[1];
}) {
  const { classPalette } = useDisplayDefaults();
  const counts = useMemo(() => {
    const found = new Map<string, number>();
    for (const item of objects) found.set(item.class_name, (found.get(item.class_name) ?? 0) + 1);
    return [...found].sort(([a], [b]) => a.localeCompare(b));
  }, [objects]);
  useNamedClasses(
    engine,
    "review",
    counts.map(([name]) => name),
  );
  const switches = useClassSwitches(
    engine,
    counts.map(([name, count]) => ({
      name,
      count,
      color: paintFor(name, projectClasses ?? [], null, classPalette).hex,
    })),
  );
  return switches.rows.length === 0 ? null : (
    <DockCard section="classes">
      <ClassVisibility {...switches} />
    </DockCard>
  );
}

export function ObjectOutlines({
  engine,
  module,
  objects: given,
  session,
  current,
  collapsed,
  settings,
  fixed,
  fates,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  objects: readonly ReviewObject[];
  session: ReviewSession;
  current: string | null;
  collapsed: boolean;
  settings: DisplaySettings;
  fixed: ReadonlyMap<string, ReviewFix>;
  fates: ReadonlyMap<string, ReviewFate>;
}) {
  const { classes, decisions } = session;
  const claimHidden = !showsClaim(session.style);
  const objects = useMemo(() => (claimHidden ? withoutClaim(given) : given), [claimHidden, given]);
  const own = shownSetsOf(session.myDisplay?.settings)[reviewedSetKey] ?? true;
  const hidden = useHiddenClasses(engine);
  const defaults = useDisplayDefaults();
  const classKey = JSON.stringify(classes.map((item) => [item.id, item.name, item.color]));
  const projectClasses = useMemo(
    () =>
      (JSON.parse(classKey) as [string, string, string][]).map(([id, name, colour]) => ({
        id,
        name,
        colour,
      })),
    [classKey],
  );
  const decisionKey =
    settings.colorBy === "decision"
      ? JSON.stringify([...decisions].map(([id, decision]) => [id, decision.value]))
      : "";
  const uncollapsed = useCallback(
    (items: readonly ReviewObject[]) =>
      collapsed ? items.filter((item) => item.kind !== "cell") : items,
    [collapsed],
  );
  const shownObjects = useMemo(() => uncollapsed(objects), [uncollapsed, objects]);
  const retypes = retypesKey(decisions);
  const typed = useMemo(() => {
    const retyped = retypesOf(retypes);
    return objects.map((item) =>
      fixed.has(item.object) || !retyped.has(item.object)
        ? item
        : { ...item, class_name: currentType(item, projectClasses, retyped.get(item.object)) },
    );
  }, [objects, fixed, projectClasses, retypes]);
  const typedObjects = useMemo(() => uncollapsed(typed), [uncollapsed, typed]);
  const { map } = useSlideMap(engine);
  const agreementOn = map === "ai-agreement" || map === "reviewer-agreement";
  const seen = useCallback(
    (item: ReviewObject) =>
      !(agreementOn && item.kind === "region") &&
      (item.object === current || !isClassHidden(hidden, item.class_name)),
    [hidden, current, agreementOn],
  );
  const placed = useMemo(
    () =>
      withDecisions(
        placedObjects(
          hidden.size === 0 && !agreementOn ? typedObjects : typedObjects.filter(seen),
          projectClasses,
          defaults.classPalette,
        ),
        decisionKey,
      ),
    [typedObjects, hidden, agreementOn, seen, projectClasses, decisionKey, defaults.classPalette],
  );
  const reviewed = useMemo(
    () =>
      withDecisions(
        placedObjects(
          !own
            ? []
            : reviewedObjects(
                shownObjects,
                fixed,
                fates,
                projectClasses,
                retypesOf(retypes),
              ).filter(seen),
          projectClasses,
          defaults.classPalette,
        ),
        decisionKey,
      ),
    [
      own,
      seen,
      shownObjects,
      fixed,
      fates,
      projectClasses,
      retypes,
      decisionKey,
      defaults.classPalette,
    ],
  );
  const kept = useMemo(
    () => placed.filter((item) => !own || (!fixed.has(item.id) && !fates.has(item.id))),
    [own, placed, fixed, fates],
  );
  const dimmed = useMemo(
    () => placed.filter((item) => own && (fixed.has(item.id) || fates.has(item.id))),
    [own, placed, fixed, fates],
  );
  const drawnIds = new Set([...kept, ...reviewed].map((item) => item.id));
  const hiddenIds =
    hidden.size === 0
      ? noIds
      : typedObjects.map((item) => item.object).filter((id) => !drawnIds.has(id));
  useTellHiddenObjects(engine, hiddenIds);
  const sample = useMemo(() => sampleOf(objects), [objects]);
  const outlinesFit = useCellsBigEnough(engine, sample);
  const choices = useMemo(() => {
    const chosen = drawChoicesOf(settings);
    return chosen.draw === "dots" && outlinesFit ? { ...chosen, draw: "outline" as const } : chosen;
  }, [settings, outlinesFit]);
  const dimmedChoices = useMemo(
    () => ({ ...choices, opacity: Math.round((choices.opacity ?? 100) * dimmedShare) }),
    [choices],
  );
  const currentReviewed = current !== null && reviewed.some((item) => item.id === current);
  const keptShown = useDrawing(
    engine,
    module,
    overlayId,
    "nuclei",
    kept,
    choices,
    currentReviewed ? null : current,
  );
  useDrawing(engine, module, `${overlayId}-ai-dimmed`, "nuclei", dimmed, dimmedChoices, null);
  const reviewedShown = useDrawing(
    engine,
    module,
    `${overlayId}-reviewed`,
    "human-annotations",
    reviewed,
    choices,
    currentReviewed ? current : null,
  );
  return (
    <>
      {claimHidden ? null : (
        <ReviewClassSwitches engine={engine} objects={typed} projectClasses={projectClasses} />
      )}
      <div
        hidden
        data-testid="review-object-outlines"
        data-objects={placed.length}
        data-hidden={hiddenIds.join(" ")}
        data-dimmed={dimmed.map((item) => item.id).join(" ")}
        data-reviewed={reviewed.map((item) => item.id).join(" ")}
        data-colours={JSON.stringify(
          Object.fromEntries(
            [...kept, ...reviewed].flatMap((item) =>
              item.kind === "cell" && "classColour" in item ? [[item.id, item.classColour]] : [],
            ),
          ),
        )}
        data-draw={choices.draw}
        data-setting-draw={settings.draw}
        data-width={choices.width}
        data-opacity={choices.opacity}
        data-shown={JSON.stringify([...keptShown, ...reviewedShown])}
        data-color-by={choices.colorBy}
        data-cutoff={choices.cutoff}
      />
    </>
  );
}
