import { useLingui } from "@lingui/react/macro";
import type { TemplatePreviewDraft } from "@parfocal/api-client";
import { Loader } from "@parfocal/ui/components/loader";
import { lazy, Suspense, useEffect } from "react";

const TaskOverlay = lazy(async () => ({
  default: (await import("./pdf-overlay.tsx")).TaskPdfOverlay,
}));
const TemplateOverlay = lazy(async () => ({
  default: (await import("./pdf-overlay.tsx")).TemplatePdfOverlay,
}));

export const preloadPdfOverlay = () => void import("./pdf-overlay.tsx").catch(() => undefined);

function PdfFrame({ onClose }: { onClose: () => void }) {
  const { t } = useLingui();
  useEffect(() => {
    const leave = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", leave);
    return () => window.removeEventListener("keydown", leave);
  }, [onClose]);
  return (
    <div
      className="fixed inset-x-0 top-12 bottom-0 z-40 grid place-items-center bg-page"
      role="dialog"
      aria-label={t`PDF preview`}
    >
      <Loader label={t`Opening the preview`} />
    </div>
  );
}

const SavedTemplateOverlay = lazy(async () => ({
  default: (await import("./pdf-overlay.tsx")).SavedTemplatePdfOverlay,
}));

export function LazySavedTemplatePdf({
  templateId,
  onClose,
}: {
  templateId: string;
  onClose: () => void;
}) {
  return (
    <Suspense fallback={<PdfFrame onClose={onClose} />}>
      <SavedTemplateOverlay templateId={templateId} onClose={onClose} />
    </Suspense>
  );
}

export function LazyTaskPdf({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  return (
    <Suspense fallback={<PdfFrame onClose={onClose} />}>
      <TaskOverlay taskId={taskId} onClose={onClose} />
    </Suspense>
  );
}

export function LazyTemplatePdf({
  draft,
  onClose,
}: {
  draft: TemplatePreviewDraft;
  onClose: () => void;
}) {
  return (
    <Suspense fallback={<PdfFrame onClose={onClose} />}>
      <TemplateOverlay draft={draft} onClose={onClose} />
    </Suspense>
  );
}
