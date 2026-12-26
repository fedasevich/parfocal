import { useLingui } from "@lingui/react/macro";
import {
  resetSlideLook,
  SlideLookRows,
  slideLookChanged,
} from "@parfocal/ui/components/brightness-popover";
import { Button } from "@parfocal/ui/components/button";
import { Zone } from "@parfocal/ui/components/zone";
import { useEffect } from "react";
import { useSlideLook } from "./slide-look.ts";
import type { ViewerEngine } from "./viewer-engine.ts";

export function SlideLookLink({
  engine,
  taskId,
}: {
  engine: ViewerEngine;
  taskId: string | undefined;
}) {
  const { brightness, contrast } = useSlideLook(taskId);
  useEffect(() => engine.setSlideBrightness(brightness), [engine, brightness]);
  useEffect(() => engine.setSlideContrast(contrast), [engine, contrast]);
  return null;
}

export function SlideLookZone({ taskId }: { taskId: string | undefined }) {
  const { t } = useLingui();
  const look = useSlideLook(taskId);
  return (
    <div className="@container min-w-0">
      <Zone
        title={t`Slide light`}
        sub={
          <span className="@max-[230px]:hidden">{t`Changes how slides look to you on this device, never the file.`}</span>
        }
        end={
          <Button
            size="sm"
            variant="ghost"
            aria-label={t`Reset slide light`}
            disabled={!slideLookChanged(look)}
            onClick={() => resetSlideLook(look)}
          >
            {t`Reset`}
          </Button>
        }
        data-testid="display-slide-look"
      >
        <SlideLookRows look={look} />
      </Zone>
    </div>
  );
}
