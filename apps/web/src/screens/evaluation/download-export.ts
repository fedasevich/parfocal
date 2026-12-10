import {
  ExportKind,
  getExportEvaluationVersionUrl,
  getExportTaskEvaluationUrl,
  VersionExportKind,
} from "@parfocal/api-client";
import { readerZone } from "../../clock.ts";
import { zipStore } from "./zip.ts";

const kindOfFormat: Record<string, ExportKind> = {
  pdf: ExportKind.reportpdf,
  docx: ExportKind.reportdocx,
  html: ExportKind.reporthtml,
  decisions: ExportKind.decisionscsv,
  objects: ExportKind.objectscsv,
  geojson: ExportKind.annotationsgeojson,
  json: ExportKind.annotationsjson,
  "first-reads": ExportKind["first-readscsv"],
};

const zonedKinds: ReadonlySet<ExportKind> = new Set([
  ExportKind.reportpdf,
  ExportKind.reportdocx,
  ExportKind.reporthtml,
]);

const versionKinds: Partial<Record<ExportKind, VersionExportKind>> = {
  [ExportKind.reportpdf]: VersionExportKind.reportpdf,
  [ExportKind.reportdocx]: VersionExportKind.reportdocx,
  [ExportKind.reporthtml]: VersionExportKind.reporthtml,
};

export const exportUrl = (
  taskId: string,
  kind: ExportKind,
  zone: string = readerZone(),
  version?: number,
) => {
  const earlier = versionKinds[kind];
  if (version !== undefined && earlier !== undefined) {
    return getExportEvaluationVersionUrl(taskId, version, earlier, { zone });
  }
  return getExportTaskEvaluationUrl(taskId, kind, zonedKinds.has(kind) ? { zone } : undefined);
};

const fileNameOf = (response: Response, fallback: string) => {
  const header = response.headers.get("Content-Disposition") ?? "";
  return /filename="([^"]+)"/.exec(header)?.[1] ?? fallback;
};

export const dataZipName = "evaluation-data-files.zip";

export type FetchedExport = { name: string; blob: Blob };

export async function fetchExport(
  taskId: string,
  format: string,
  version?: number,
): Promise<FetchedExport | null> {
  const kind = kindOfFormat[format];
  if (kind === undefined) return null;
  const response = await fetch(exportUrl(taskId, kind, undefined, version), {
    credentials: "same-origin",
  });
  if (!response.ok) return null;
  return { name: fileNameOf(response, kind), blob: await response.blob() };
}

export function saveBlob(name: string, blob: Blob) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export async function zipExports(files: FetchedExport[]): Promise<Blob> {
  const entries = await Promise.all(
    files.map(async (file) => ({
      name: file.name,
      bytes: new Uint8Array(await file.blob.arrayBuffer()),
    })),
  );
  return new Blob([zipStore(entries) as BlobPart], { type: "application/zip" });
}

export async function downloadExport(taskId: string, format: string): Promise<string | null> {
  const file = await fetchExport(taskId, format);
  if (file === null) return null;
  saveBlob(file.name, file.blob);
  return file.name;
}
