import { Icon } from "@parfocal/ui/components/icon";
import { useState } from "react";
import { formatNameOf } from "./format-name.ts";
import { slideThumbUrl } from "./slide-thumb-url.ts";

const STORAGE_KEY = "parfocal.missing-thumbs";

const rememberedMissing = (): Set<string> => {
  try {
    const stored: unknown = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) ?? "[]");
    return new Set(
      Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
};

const missingThumbs = rememberedMissing();

const remember = (slideId: string) => {
  missingThumbs.add(slideId);
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify([...missingThumbs]));
  } catch {
    return;
  }
};

export function SlideThumb({
  slideId,
  file,
  className,
  src = slideThumbUrl(slideId),
}: {
  slideId: string;
  file: string;
  className?: string;
  src?: string;
}) {
  const seen = src === slideThumbUrl(slideId) ? slideId : src;
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === seen || missingThumbs.has(seen)) {
    return (
      <span
        aria-hidden="true"
        data-testid="slide-thumb-fallback"
        className={`grid place-content-center bg-surf-section font-mono text-caption text-fg-faint ${className ?? ""}`}
      >
        {formatNameOf(file) || <Icon name="slides" />}
      </span>
    );
  }
  return (
    <img
      key={seen}
      alt=""
      aria-hidden="true"
      data-testid="slide-thumb"
      src={src}
      loading="lazy"
      draggable={false}
      onError={() => {
        remember(seen);
        setFailed(seen);
      }}
      className={`object-cover ${className ?? ""}`}
    />
  );
}
