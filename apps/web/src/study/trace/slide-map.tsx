import { Trans, useLingui } from "@lingui/react/macro";
import { magnificationAtZoom } from "@parfocal/viewer-engine";
import { SlideThumb } from "../../screens/slide-thumb.tsx";
import { studySlideThumbUrl } from "../../screens/slide-thumb-url.ts";
import { type CameraSample, viewBoxOf } from "./trace-model.ts";

export function SlideMap({ camera }: { camera: CameraSample }) {
  const { t } = useLingui();
  const box = viewBoxOf(camera);
  const width = Math.max(1, camera.w);
  const height = Math.max(1, camera.h);
  const left = Math.min(width, Math.max(0, box.left));
  const top = Math.min(height, Math.max(0, box.top));
  const right = Math.min(width, Math.max(left, box.left + box.width));
  const bottom = Math.min(height, Math.max(top, box.top + box.height));
  const percent = (value: number, whole: number) => `${(value / whole) * 100}%`;
  const magnification =
    camera.mpp === undefined ? undefined : magnificationAtZoom(camera.mpp, camera.zoom);
  const shown =
    magnification === undefined
      ? undefined
      : magnification < 10
        ? Math.round(magnification * 10) / 10
        : Math.round(magnification);
  return (
    <section
      className="grid gap-2"
      aria-label={t`Where the participant was on the slide`}
      data-testid="replay-camera"
      data-slide={camera.slide}
      data-camera={`${camera.x},${camera.y},${camera.zoom}`}
    >
      <div className="flex items-baseline justify-between gap-2 text-body-sm">
        <span className="truncate font-semibold text-fg" data-testid="replay-slide-name">
          {camera.name ?? <Trans>Slide</Trans>}
        </span>
        {shown === undefined ? null : (
          <span className="shrink-0 font-mono text-fg-dim" data-testid="replay-magnification">
            {shown}×
          </span>
        )}
      </div>
      <div
        className="relative mx-auto max-h-60 max-w-full overflow-hidden rounded-ctl border border-line bg-surf-section"
        style={{
          aspectRatio: `${width} / ${height}`,
          width: `min(100%, ${(240 * width) / height}px)`,
        }}
      >
        <SlideThumb
          slideId={camera.slide}
          src={studySlideThumbUrl(camera.slide)}
          file={camera.name ?? ""}
          className="absolute inset-0 size-full object-fill"
        />
        <span
          className="absolute min-h-1 min-w-1 border-2 border-accent bg-accent/10"
          style={{
            left: percent(left, width),
            top: percent(top, height),
            width: percent(right - left, width),
            height: percent(bottom - top, height),
          }}
          data-testid="replay-camera-box"
        />
      </div>
    </section>
  );
}
