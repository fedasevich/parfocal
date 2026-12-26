import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  getGetProjectQueryKey,
  getListProjectsQueryKey,
  type Project,
  useUpdateProject,
} from "@parfocal/api-client";
import { Input } from "@parfocal/ui/components/input";
import { NumberStepper } from "@parfocal/ui/components/number-stepper";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { Hint, Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { projectColour, projectPalette } from "../palette.ts";
import { matchLimits } from "./settings-model.ts";

type Toast = (message: ReactNode, onUndo?: () => void) => void;

type Defaults = Partial<
  Pick<
    Project,
    | "name"
    | "colour"
    | "blinded"
    | "ai_hidden_first_read"
    | "study_template_id"
    | "match_iou"
    | "match_distance_um"
    | "protocol"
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
          if (next.name !== undefined || next.colour !== undefined) {
            void queryClient.invalidateQueries({ queryKey: getListProjectsQueryKey() });
          }
          if (next.name !== undefined) {
            toast(t`Project renamed.`);
          }
        },
        onError: (error) => {
          setShown(before);
          toast(
            error instanceof ApiError && error.status === 403
              ? t`Only an owner of this project changes its settings.`
              : t`The setting was not saved. Try again.`,
          );
        },
      },
    );
  };
  return { value: { ...project, ...shown }, change };
}

export function IdMatchingZone({
  iou,
  distance,
  editable,
  onChange,
}: {
  iou: number;
  distance: number;
  editable: boolean;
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
          {editable ? (
            <NumberStepper
              label={t`Region overlap`}
              value={iou}
              {...matchLimits.iou}
              onValueChange={(next) => next !== null && onChange({ match_iou: next })}
            />
          ) : (
            <b className="tabular-nums">{iou}</b>
          )}
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>
            <Trans>Cells match when their centers are at most this many µm apart</Trans>
          </span>
          {editable ? (
            <NumberStepper
              label={t`Cell distance`}
              value={distance}
              {...matchLimits.distance}
              onValueChange={(next) => next !== null && onChange({ match_distance_um: next })}
            />
          ) : (
            <b className="tabular-nums">{distance}</b>
          )}
        </div>
      </div>
    </Zone>
  );
}

export function NameZone({
  colour,
  name,
  editable,
  onRename,
  onColourChange,
}: {
  colour: number;
  name: string;
  editable: boolean;
  onRename: (name: string) => void;
  onColourChange: (colour: number) => void;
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
  if (!editable) {
    return (
      <Zone title={t`Name`}>
        <p className="m-0 flex items-center gap-2 text-body-sm font-medium text-fg wrap-anywhere">
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-[3px]"
            style={{ background: projectColour(colour) }}
          />
          {name}
        </p>
      </Zone>
    );
  }
  return (
    <Zone title={t`Name`}>
      <div className="flex items-center gap-2">
        <Select
          value={String(colour)}
          onValueChange={(next) => {
            if (next !== null) onColourChange(Number(next));
          }}
          items={projectPalette.map((item) => ({ value: String(item.index), label: item.name }))}
        >
          <SelectTrigger
            size="sm"
            aria-label={t`Project color`}
            data-testid="project-colour-picker"
            className="w-auto shrink-0"
          >
            <span
              aria-hidden
              data-testid="project-colour-swatch"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: projectColour(colour) }}
            />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {projectPalette.map((item) => (
              <SelectItem key={item.index} value={String(item.index)}>
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-[3px]"
                    style={{ background: item.colour }}
                  />
                  {item.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          aria-label={t`Project name`}
          className="font-medium"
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
        <Trans>Press Enter to save.</Trans>
      </Hint>
    </Zone>
  );
}
