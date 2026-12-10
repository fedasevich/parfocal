import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { type ReactNode, useState } from "react";
import {
  dataZipName,
  type FetchedExport,
  fetchExport,
  saveBlob,
  zipExports,
} from "./download-export.ts";

export const dataFiles = lazyText(() => [
  {
    format: "decisions",
    file: "decisions.csv",
    title: t`Decisions per object`,
    detail: t`One line per reviewer answer, with the decision, the reasons and the consensus.`,
  },
  {
    format: "objects",
    file: "objects.csv",
    title: t`Objects with full IDs`,
    detail: t`One line per object, with its AI class, the agree, disagree and unsure counts and the consensus.`,
  },
  {
    format: "geojson",
    file: "annotations.geojson",
    title: t`Reviewed annotations, GeoJSON`,
    detail: t`The reviewed objects and their outlines as GeoJSON, for other slide tools.`,
  },
  {
    format: "json",
    file: "annotations.json",
    title: t`Reviewed annotations, Parfocal JSON`,
    detail: t`The reviewed objects and their outlines in the Parfocal JSON format.`,
  },
  {
    format: "first-reads",
    file: "first-reads.csv",
    title: t`First reads and aided answers`,
    detail: t`One line per unaided answer, next to the answer after the AI was shown.`,
  },
]);

export const dataFormats = (): string[] => dataFiles.map((item) => item.format);

export function DataFileList({
  onDownload,
  busy = false,
  blocked = false,
}: {
  onDownload: (formats: string[]) => void;
  busy?: boolean;
  blocked?: boolean;
}) {
  const { t } = useLingui();
  const count = dataFiles.length;
  const [pressed, setPressed] = useState<string | null>(null);
  const download = (key: string, formats: string[]) => {
    setPressed(key);
    onDownload(formats);
  };
  return (
    <div className="grid gap-2.5" data-testid="data-files">
      <ul className="m-0 grid list-none gap-2.5 p-0">
        {dataFiles.map((item) => (
          <li
            key={item.format}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5"
          >
            <span className="grid min-w-0 gap-0.5">
              <span className="text-body-sm font-medium text-fg">{item.title}</span>
              <span className="font-mono text-caption text-fg-faint">{item.file}</span>
              <span className="text-caption text-fg-dim">{item.detail}</span>
            </span>
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={blocked || (busy && pressed !== item.format)}
              busy={busy && pressed === item.format}
              aria-label={t`Download ${item.file}`}
              title={t`Download ${item.file}`}
              onClick={() => download(item.format, [item.format])}
            >
              <Icon name="download" />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        size="sm"
        disabled={blocked || (busy && pressed !== "all")}
        busy={busy && pressed === "all"}
        onClick={() => download("all", dataFormats())}
      >
        <Icon name="download" />
        <Trans>Download all {count} files</Trans>
      </Button>
    </div>
  );
}

export async function saveExports(
  taskId: string,
  formats: string[],
  notify: (message: ReactNode) => void,
  version?: number,
): Promise<boolean> {
  const fetched = await Promise.all(formats.map((format) => fetchExport(taskId, format, version)));
  const files = fetched.filter((file): file is FetchedExport => file !== null);
  const [first] = files;
  if (files.length === 1 && first !== undefined) saveBlob(first.name, first.blob);
  else if (files.length > 1) saveBlob(dataZipName, await zipExports(files));
  const saved = files.map((file) => file.name);
  if (saved.length === formats.length) {
    const [only] = saved;
    const count = saved.length;
    notify(
      only !== undefined && count === 1
        ? t`${only} saved to Downloads`
        : t`${count} files saved to Downloads`,
    );
    return true;
  }
  const done = saved.length;
  const wanted = formats.length;
  notify(t`${done} of ${wanted} files saved. Try the others again.`);
  return false;
}
