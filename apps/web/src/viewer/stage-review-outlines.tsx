import type { ReviewObject } from "@parfocal/api-client";
import type { DisplaySettings } from "@parfocal/ui/components/display-panel";
import type { ShownAlpha } from "@parfocal/viewer-engine";
import { useEffect, useMemo, useState } from "react";
import { currentType, type Retype, retypesKey, retypesOf } from "../screens/review/current-type.ts";
import { drawChoicesOf } from "../screens/review/display-tab.tsx";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { useDisplayDefaults } from "../shell/display-defaults.ts";
import type { ViewerModule } from "./magnification-control.tsx";
import { ringOfFix } from "./ring-of-fix.ts";
import { placedObjects } from "./stage-geometry.ts";
import type { ReviewFate, ReviewFix } from "./stage-review-fixes.ts";
import { sampleOf, useCellsBigEnough } from "./stage-slide-marks.tsx";
import type { ViewerEngine } from "./viewer-engine.ts";

const overlayId = "review-objects";

const dimmedShare = 0.35;

const decisionNames = new Set(["agree", "disagree", "unsure"]);

function decisionNameOf(value: string | undefined) {
  return value !== undefined && decisionNames.has(value)
    ? (value as "agree" | "disagree" | "unsure")
    : null;
}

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
  const drawing = useMemo(
    () => module.createObjectDrawing({ id, host: engine, kind }),
    [module, engine, id, kind],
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
      return fate.parts.map((part) => ({ ...item, object: part.object, outline: part.outline }));
    }
    const fix = fixed.get(item.object);
    if (fix === undefined || fix.deleted) return [];
    return [
      {
        ...item,
        outline: ringOfFix(fix) ?? item.outline ?? null,
        class_name: currentType(item, classes, retypes.get(item.object), fix),
      },
    ];
  });
}

export function ObjectOutlines({
  engine,
  module,
  objects,
  classes,
  current,
  collapsed,
  decisions,
  settings,
  fixed,
  fates,
}: {
  engine: ViewerEngine;
  module: ViewerModule;
  objects: readonly ReviewObject[];
  classes: ReviewSession["classes"];
  current: string | null;
  collapsed: boolean;
  decisions: ReviewSession["decisions"];
  settings: DisplaySettings;
  fixed: ReadonlyMap<string, ReviewFix>;
  fates: ReadonlyMap<string, ReviewFate>;
}) {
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
  const shownObjects = useMemo(
    () => (collapsed ? objects.filter((item) => item.kind !== "cell") : objects),
    [collapsed, objects],
  );
  const retypes = retypesKey(decisions);
  const typedObjects = useMemo(() => {
    const retyped = retypesOf(retypes);
    return shownObjects.map((item) =>
      fixed.has(item.object) || !retyped.has(item.object)
        ? item
        : { ...item, class_name: currentType(item, projectClasses, retyped.get(item.object)) },
    );
  }, [shownObjects, fixed, projectClasses, retypes]);
  const placed = useMemo(
    () =>
      withDecisions(
        placedObjects(typedObjects, projectClasses, defaults.classPalette),
        decisionKey,
      ),
    [typedObjects, projectClasses, decisionKey, defaults.classPalette],
  );
  const reviewed = useMemo(
    () =>
      withDecisions(
        placedObjects(
          reviewedObjects(shownObjects, fixed, fates, projectClasses, retypesOf(retypes)),
          projectClasses,
          defaults.classPalette,
        ),
        decisionKey,
      ),
    [shownObjects, fixed, fates, projectClasses, retypes, decisionKey, defaults.classPalette],
  );
  const kept = useMemo(
    () => placed.filter((item) => !fixed.has(item.id) && !fates.has(item.id)),
    [placed, fixed, fates],
  );
  const dimmed = useMemo(
    () => placed.filter((item) => fixed.has(item.id) || fates.has(item.id)),
    [placed, fixed, fates],
  );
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
    <div
      hidden
      data-testid="review-object-outlines"
      data-objects={placed.length}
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
  );
}
