import { Trans, useLingui } from "@lingui/react/macro";
import {
  ExportKind,
  getDownloadSavedStudyTemplatePreviewUrl,
  getDownloadStudyTemplatePreviewUrl,
  previewTaskEvaluation,
  type ReportPreview,
  type TemplatePreviewDraft,
  usePreviewSavedStudyTemplate,
  usePreviewStudyTemplate,
  usePreviewTaskEvaluation,
} from "@parfocal/api-client";
import { PdfPreview } from "@parfocal/ui/components/report-templates";
import { useEffect, useRef, useState } from "react";
import { readerZone } from "../../clock.ts";
import { saveBlob } from "../../shell/device.ts";
import { okData } from "../placeholder.tsx";
import { exportUrl } from "./download-export.ts";
import { fetchPdf, paperLabel, printPages, svgSource } from "./pdf-file.ts";

type ViewerProps = {
  preview: ReportPreview | undefined;
  loading: boolean;
  failed: boolean;
  loadPdf: () => Promise<Blob>;
  loadPages?: (offset: number) => Promise<string[]>;
  onClose: () => void;
};

const PAGES_AHEAD = 2;

function useLaterPages(
  preview: ReportPreview | undefined,
  reading: number,
  loadPages: ViewerProps["loadPages"],
) {
  const [later, setLater] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [stuck, setStuck] = useState(false);
  const pages = [...(preview?.pages ?? []), ...later];
  const wanted = Math.min(preview?.page_count ?? 0, reading + PAGES_AHEAD);
  const have = pages.length;
  useEffect(() => {
    if (!loadPages || asking || stuck || have >= wanted) return;
    setAsking(true);
    loadPages(have).then(
      (more) => {
        if (more.length) setLater((known) => [...known, ...more]);
        else setStuck(true);
        setAsking(false);
      },
      () => {
        setStuck(true);
        setAsking(false);
      },
    );
  }, [loadPages, asking, stuck, have, wanted]);
  const allPages = async () => {
    const whole = [...pages];
    const count = preview?.page_count ?? whole.length;
    while (loadPages && whole.length < count) {
      const more = await loadPages(whole.length);
      if (!more.length) break;
      whole.push(...more);
    }
    if (whole.length < count) throw new Error("The pages could not be loaded");
    const fetched = whole.slice(preview?.pages.length ?? 0);
    setLater((known) => (fetched.length > known.length ? fetched : known));
    return whole;
  };
  return { pages, allPages };
}

function PdfViewer({ preview, loading, failed, loadPdf, loadPages, onClose }: ViewerProps) {
  const { t } = useLingui();

  const [page, setPage] = useState(1);
  const [fileFailed, setFileFailed] = useState(false);
  const file = useRef<Promise<Blob> | null>(null);
  const { pages, allPages } = useLaterPages(preview, page, loadPages);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const name = preview?.file_name ?? "report.pdf";
  const landscape = preview?.orientation === "landscape";
  const act = (use: (blob: Blob) => void) => () => {
    file.current ??= loadPdf();
    file.current.then(use, () => {
      file.current = null;
      setFileFailed(true);
    });
  };
  const print = () => {
    if (!preview) return;
    allPages().then(
      (whole) => printPages(whole, preview),
      () => setFileFailed(true),
    );
  };
  return (
    <div
      className="fixed inset-x-0 top-12 bottom-0 z-40 bg-page"
      role="dialog"
      aria-label={t`PDF preview`}
    >
      <PdfPreview
        className="h-full rounded-none border-0"
        title={name.replace(/\.pdf$/, "")}
        meta={
          preview
            ? `${paperLabel(preview.paper)} · ${preview.orientation} · ${preview.page_count} ${preview.page_count === 1 ? "page" : "pages"}${preview.sample ? t` · sample numbers` : ""}`
            : undefined
        }
        pages={Math.max(1, preview?.page_count ?? 1)}
        pageWidth={landscape ? 1123 : 794}
        current={page}
        onCurrentChange={setPage}
        loading={loading}
        failed={failed || fileFailed}
        renderPage={(number) => {
          const svg = pages[number - 1];
          return svg === undefined ? (
            <div
              aria-busy="true"
              className={`block w-full bg-white shadow-pop ${landscape ? "aspect-[297/210]" : "aspect-[210/297]"}`}
            >
              <span className="sr-only">
                <Trans>Page {number} is loading</Trans>
              </span>
            </div>
          ) : (
            <img
              src={svgSource(svg)}
              alt={t`Page ${number} of the report`}
              className="block h-auto w-full bg-white shadow-pop"
            />
          );
        }}
        renderThumbnail={(number) => {
          const svg = pages[number - 1];
          return svg === undefined ? null : (
            <img src={svgSource(svg)} alt="" className="h-full w-full object-contain" />
          );
        }}
        onPrint={print}
        onDownload={act((blob) => saveBlob(blob, name))}
        onClose={onClose}
      />
    </div>
  );
}

const laterPagesOf = (taskId: string) => async (offset: number) => {
  const found = okData(await previewTaskEvaluation(taskId, { offset, zone: readerZone() }));
  if (!found) throw new Error("The pages could not be loaded");
  return found.pages;
};

export function TaskPdfOverlay({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const query = usePreviewTaskEvaluation(taskId, { zone: readerZone() });
  const preview = okData(query.data);
  const url = exportUrl(taskId, ExportKind.reportpdf);
  const [loadPages] = useState(() => laterPagesOf(taskId));
  return (
    <PdfViewer
      preview={preview}
      loading={query.isPending}
      failed={query.isError || (query.data !== undefined && preview === undefined)}
      loadPdf={() => fetchPdf(() => fetch(url, { credentials: "same-origin" }))}
      loadPages={loadPages}
      onClose={onClose}
    />
  );
}

export function TemplatePdfOverlay({
  draft,
  onClose,
}: {
  draft: TemplatePreviewDraft;
  onClose: () => void;
}) {
  const made = usePreviewStudyTemplate();
  const [asked] = useState(draft);
  const { mutate } = made;
  useEffect(() => {
    mutate({ data: asked });
  }, [mutate, asked]);
  const preview = okData(made.data);
  const url = getDownloadStudyTemplatePreviewUrl();
  return (
    <PdfViewer
      preview={preview}
      loading={made.isPending || made.isIdle}
      failed={made.isError}
      loadPdf={() =>
        fetchPdf(() =>
          fetch(url, {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(asked),
          }),
        )
      }
      onClose={onClose}
    />
  );
}

export function SavedTemplatePdfOverlay({
  templateId,
  onClose,
}: {
  templateId: string;
  onClose: () => void;
}) {
  const query = usePreviewSavedStudyTemplate(templateId, undefined);
  const preview = okData(query.data);
  const url = getDownloadSavedStudyTemplatePreviewUrl(templateId);
  return (
    <PdfViewer
      preview={preview}
      loading={query.isPending}
      failed={query.isError || (query.data !== undefined && preview === undefined)}
      loadPdf={() => fetchPdf(() => fetch(url, { credentials: "same-origin" }))}
      onClose={onClose}
    />
  );
}
