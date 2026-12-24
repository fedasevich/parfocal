import type { Ref } from "react";
import { type DroppedItem, fromFileList } from "../../upload/drop.ts";

export function FileInput({
  ref,
  label,
  testId,
  multiple = false,
  folder = false,
  accept,
  onFiles,
}: {
  ref: Ref<HTMLInputElement>;
  label: string;
  testId: string;
  multiple?: boolean;
  folder?: boolean;
  accept?: string | undefined;
  onFiles: (items: DroppedItem[]) => void;
}) {
  return (
    <input
      ref={ref}
      type="file"
      multiple={multiple || folder}
      accept={accept}
      data-testid={testId}
      aria-label={label}
      className="sr-only"
      {...(folder ? { webkitdirectory: "" } : {})}
      onChange={(event) => {
        const items = fromFileList(event.currentTarget.files);
        event.currentTarget.value = "";
        onFiles(items);
      }}
    />
  );
}
