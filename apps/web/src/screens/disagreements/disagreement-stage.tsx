import { useListReviewObjects } from "@parfocal/api-client";
import { ObjectStage, type StageDraw, type StageOutline } from "../../viewer/object-stage.tsx";
import { okData } from "../placeholder.tsx";

type DisagreementStageProps = {
  taskId: string;
  slideId: string;
  object: string;
  claimHidden?: boolean;
  outlines?: readonly StageOutline[];
  draw?: StageDraw | null;
  className?: string;
};

const noOutlines: readonly StageOutline[] = [];

export function DisagreementStage({
  taskId,
  slideId,
  object,
  claimHidden = false,
  outlines = noOutlines,
  draw = null,
  className = "",
}: DisagreementStageProps) {
  const listed = useListReviewObjects(taskId, slideId);
  const found = okData(listed.data);
  return (
    <ObjectStage
      slideId={slideId}
      objectId={object}
      objectPending={listed.isPending}
      object={found?.objects.find((item) => item.object === object)}
      claimHidden={claimHidden}
      outlines={outlines}
      draw={draw}
      className={className}
    />
  );
}
