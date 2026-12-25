import { useGetSlideResultStats, useListProjects } from "@parfocal/api-client";
import { objectIdPath } from "@parfocal/ui/lib/object-id";
import { useFormat } from "../format.ts";
import { downloadCsv } from "../lab/pan-sweep.ts";
import { okData } from "../screens/placeholder.tsx";
import type { ReviewSession } from "../screens/review/review-data.ts";
import { ObjectTablePanel } from "../screens/viewer/object-table.tsx";
import { tableColumns, tableCsv, tableRows } from "../screens/viewer/object-table-rows.ts";
import { addedSize } from "../screens/viewer/viewer-model-types.ts";
import { DockCard } from "./inspector-slots.tsx";
import { sessionAnswer } from "./stage-objects-panel.tsx";

export function StageObjectTable({
  session,
  current,
  cutoff,
  showScore,
  onPick,
}: {
  session: ReviewSession;
  current: string | null;
  cutoff: number;
  showScore: boolean;
  onPick: (object: string) => void;
}) {
  const format = useFormat();
  const stats = okData(useGetSlideResultStats(session.taskId, session.slideId).data);
  const project = okData(useListProjects().data)?.find(
    (item) => item.id === session.task?.project_id,
  );
  const slideLabel = session.slideName.split(" · ")[0] ?? "";
  const preset =
    session.myDisplay && session.myDisplay.preset_id !== null ? session.myDisplay.preset : null;
  const pathOf = (object: string) =>
    objectIdPath({
      project: project?.code ?? "",
      folder: session.folderName,
      slide: slideLabel,
      object,
    });
  const rows = tableRows(
    session.objects,
    session.added.map((item) => ({
      object: item.object,
      size: addedSize(item.note),
      note: item.note,
    })),
    sessionAnswer(session),
    format,
    preset ?? "",
  );
  const presetUsed = preset !== null;
  return (
    <DockCard section="under-slide" order={1}>
      <div data-testid="stage-object-table" className="@container min-w-0">
        <ObjectTablePanel
          slideLabel={slideLabel}
          pathOf={pathOf}
          rows={rows}
          stats={stats}
          classColour={(name) =>
            session.classes.find((item) => item.name === name)?.color ?? "var(--fg-faint)"
          }
          showScore={showScore}
          presetUsed={presetUsed}
          cutoff={cutoff}
          selected={current}
          onPick={onPick}
          onCsv={() =>
            downloadCsv(
              tableCsv(rows, tableColumns({ showScore, presetUsed }), pathOf),
              `objects-${slideLabel}.csv`,
            )
          }
        />
      </div>
    </DockCard>
  );
}
