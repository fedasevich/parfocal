import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetProjectQueryKey,
  getListProjectsQueryKey,
  type Project,
  useUpdateProject,
} from "@parfocal/api-client";
import { Input } from "@parfocal/ui/components/input";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { projectColour } from "../palette.ts";
import { matchLimits } from "./settings-model.ts";

type Toast = (message: ReactNode, onUndo?: () => void) => void;

type Defaults = Partial<
  Pick<
    Project,
    | "name"
    | "blinded"
    | "ai_hidden_first_read"
    | "study_template_id"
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
          if (next.name !== undefined) {
            void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
            toast(t`Project renamed.`);
          }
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

export function NameZone({
  project,
  name,
  onRename,
}: {
  project: Project;
  name: string;
  onRename: (name: string) => void;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState(name);
  const commit = () => {
    const next = draft.trim();
    if (next === "" || next === name) {
      setDraft(name);
      return;
    }
    setDraft(next);
    onRename(next);
  };
  return (
    <Zone title={t`Name`}>
      <div className="relative">
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-2.5 -translate-y-1/2 rounded-[3px]"
          style={{ background: projectColour(project.colour) }}
        />
        <Input
          aria-label={t`Project name`}
          className="pl-7 font-medium"
          maxLength={120}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") setDraft(name);
          }}
        />
      </div>
      <Hint className="mt-1.5">
        <Trans>Press Enter to save. The colour stays when you rename.</Trans>
      </Hint>
    </Zone>
  );
}
