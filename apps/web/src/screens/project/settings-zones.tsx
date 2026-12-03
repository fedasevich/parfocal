import { Trans, useLingui } from "@lingui/react/macro";
import { getGetProjectQueryKey, type Project, useUpdateProject } from "@parfocal/api-client";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { matchLimits } from "./settings-model.ts";

type Toast = (message: ReactNode, onUndo?: () => void) => void;

type Defaults = Partial<
  Pick<
    Project,
    | "blinded"
    | "ai_hidden_first_read"
    | "study_template_id"
    | "clinical_template"
    | "match_iou"
    | "match_distance_um"
  >
>;

export function useProjectChange(project: Project, toast: Toast) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const [shown, setShown] = useState<Defaults>({});
  const { mutate } = useUpdateProject();
  const change = (next: Defaults) => {
    const before = shown;
    setShown({ ...shown, ...next });
    mutate(
      { projectId: project.id, data: next },
      {
        onSuccess: (response) => {
          if (response.status !== 200) {
            setShown(before);
            toast(t`Only an owner of this project changes its settings.`);
            return;
          }
          queryClient.setQueryData(getGetProjectQueryKey(project.id), response);
        },
        onError: () => {
          setShown(before);
          toast(t`The setting was not saved. Try again.`);
        },
      },
    );
  };
  return { value: { ...project, ...shown }, change };
}

export function IdMatchingZone({
  iou,
  distance,
  onChange,
}: {
  iou: number;
  distance: number;
  onChange: (change: Defaults) => void;
}) {
  const { t } = useLingui();

  return (
    <Zone
      title={t`ID matching`}
      sub={t`A new result set keeps the IDs of the objects it overlaps.`}
    >
      <div className="grid gap-2 text-body-sm text-fg" data-testid="id-matching">
        <div className="flex items-center justify-between gap-4">
          <span>
            <Trans>Regions match at an overlap (IoU) of at least</Trans>
          </span>
          <NumberStepper
            label={t`Region overlap`}
            value={iou}
            {...matchLimits.iou}
            onValueChange={(next) => next !== null && onChange({ match_iou: next })}
          />
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>
            <Trans>Cells match when their centres are at most this many µm apart</Trans>
          </span>
          <NumberStepper
            label={t`Cell distance`}
            value={distance}
            {...matchLimits.distance}
            onValueChange={(next) => next !== null && onChange({ match_distance_um: next })}
          />
        </div>
      </div>
    </Zone>
  );
}
