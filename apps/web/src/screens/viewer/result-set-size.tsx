import { plural } from "@lingui/core/macro";
import type { ResultSet } from "@parfocal/api-client";
import { resultSetNote } from "./result-set-name.ts";

export function ResultSetSize({ set }: { set: ResultSet }) {
  const file = set.model_version?.trim() ? null : resultSetNote(set.name, null, set.source_file);
  const regions = plural(set.region_count, { one: "# region", other: "# regions" });
  const cells = plural(set.cell_count, { one: "# cell", other: "# cells" });
  const counts = [
    ...(set.region_count > 0 || set.cell_count === 0 ? [regions] : []),
    ...(set.cell_count > 0 ? [cells] : []),
  ].join(", ");
  return file === null ? counts : `${file} · ${counts}`;
}
