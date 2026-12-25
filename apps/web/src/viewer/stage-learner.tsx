import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Zone } from "@parfocal/ui/components/zone";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSharedSmartServices } from "../aiseg/shared-smart-services.ts";
import { loadSmartServices } from "../aiseg/smart-services.ts";
import {
  createLazyEmbeddingFeatures,
  type LazyEmbeddingFeatures,
} from "../screens/viewer/lazy-embedding-features.ts";
import { loadLearnerServices } from "../screens/viewer/load-learner-services.ts";
import { changedCellIds, type PooledFeaturesOf } from "../screens/viewer/slide-learner.ts";
import { emptyLearnerView, useSlideLearner } from "../screens/viewer/use-slide-learner.ts";
import { showUndoToast } from "../shell/undo-toasts.tsx";
import type { TypeLabels } from "./learner-offer.ts";
import { loadViewerEngine } from "./load-engine.ts";
import { grantFor } from "./tile-grant.ts";

async function openRequestFor(slideId: string) {
  const engine = await loadViewerEngine();
  const access = engine.createSlideAccess((previous) => grantFor(slideId, previous));
  const grant = await access.grant();
  return engine.signedOpenRequest({
    access: access.access,
    basePath: grant.basePath,
    original: grant.original,
    identifiedFormat: grant.format ?? null,
  });
}

function useCellFeatures(slideId: string, cells: TypeLabels["cells"]) {
  const shared = useSharedSmartServices() ?? loadSmartServices;
  const latest = useRef(cells);
  latest.current = cells;
  const lazy = useRef<LazyEmbeddingFeatures | null>(null);
  useEffect(() => {
    const made = createLazyEmbeddingFeatures({
      slideKey: slideId,
      preset: "nuclei",
      ringOf: (object) => {
        const outline = latest.current.find((cell) => cell.object === object)?.outline;
        return outline && outline.length >= 6 ? Float32Array.from(outline) : undefined;
      },
      load: () => loadLearnerServices(shared, () => openRequestFor(slideId)),
    });
    lazy.current = made;
    return () => {
      lazy.current = null;
      made.close();
    };
  }, [slideId, shared]);
  return useCallback<PooledFeaturesOf>(
    (wanted) => lazy.current?.features(wanted) ?? Promise.resolve(new Map()),
    [],
  );
}

export function StageLearner({
  slideId,
  taught,
  decided,
  current,
  onPick,
  onRetype,
}: {
  slideId: string;
  taught: TypeLabels;
  decided: ReadonlySet<string>;
  current: string | null;
  onPick: (object: string) => void;
  onRetype: (object: string, typeId: string, next: string | null) => void;
}) {
  const { t } = useLingui();
  const [view, setView] = useState(emptyLearnerView);
  const features = useCellFeatures(slideId, taught.cells);
  const learner = useSlideLearner({
    slideKey: slideId,
    enabled: true,
    pooledFeaturesOf: features,
    input: {
      cells: taught.cells,
      labels: taught.labels,
      decided: (object) => decided.has(object),
    },
    onView: setView,
  });
  const open = changedCellIds(view.changes).filter((object) => !decided.has(object));
  const offered = useRef(false);
  const waiting = open.length > 0;
  useEffect(() => {
    if (waiting && !offered.current) {
      showUndoToast({ message: t`Cells like the ones you corrected are ready to look at.` });
    }
    offered.current = waiting;
  }, [waiting, t]);
  const [first] = open;
  if (first === undefined) return null;
  const change = current === null ? undefined : view.changes.get(current);
  const shown = current !== null && open.includes(current) ? change : undefined;
  const at = shown === undefined || current === null ? -1 : open.indexOf(current);
  const next = at < 0 ? first : (open[at + 1] ?? open.find((object) => object !== current) ?? null);
  return (
    <Zone
      data-testid="learner-offer"
      data-open={open.length}
      title={t`Similar cells`}
      sub={t`Learned from the ${taught.corrections} cells you corrected on this slide.`}
    >
      <p className="m-0 text-body-sm">
        {shown === undefined ? (
          <Plural
            value={open.length}
            one="# open cell looks like one you corrected."
            other="# open cells look like the ones you corrected."
          />
        ) : (
          <Trans>
            The AI says {shown.from}. After your corrections it looks like {shown.to}.
          </Trans>
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {shown === undefined || current === null ? (
          <Button size="sm" onClick={() => onPick(first)}>
            <Trans>Look at the first one</Trans>
          </Button>
        ) : (
          <>
            <Button size="sm" onClick={() => onRetype(current, shown.to, next)}>
              <Trans>Retype to {shown.to}</Trans>
            </Button>
            {next === null ? null : (
              <Button size="sm" variant="ghost" onClick={() => onPick(next)}>
                <Trans>Next one</Trans>
              </Button>
            )}
          </>
        )}
        <Button size="sm" variant="ghost" onClick={learner.undoAll}>
          <Trans>Dismiss</Trans>
        </Button>
      </div>
    </Zone>
  );
}
