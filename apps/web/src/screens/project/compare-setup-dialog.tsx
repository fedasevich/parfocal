import { Trans, useLingui } from "@lingui/react/macro";
import { type ResultSet, useListSlideResultSets } from "@parfocal/api-client";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { useState } from "react";
import { readySetsOf } from "../../viewer/pane-sets.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { resultSetName } from "../viewer/result-set-name.ts";
import { ResultSetSize } from "../viewer/result-set-size.tsx";
import {
  type CompareChoice,
  compareChoiceOf,
  compareChoiceValue,
  firstCompareChoice,
} from "./compare-setup.ts";

export type SetupSlide = { readonly id: string; readonly title: string };

function SetRows({
  slideId,
  sets,
  skip,
}: {
  slideId: string;
  sets: readonly ResultSet[];
  skip?: string | undefined;
}) {
  return sets
    .filter((set) => set.id !== skip)
    .map((set) => (
      <RadioRow
        key={set.id}
        value={compareChoiceValue({ kind: "slide", slideId, setId: set.id })}
        title={resultSetName(set.name, set.model_version)}
        text={<ResultSetSize set={set} />}
      />
    ));
}

function FolderSlideRows({ slide }: { slide: SetupSlide }) {
  const { t } = useLingui();
  const setsQuery = useListSlideResultSets(slide.id);
  const sets = readySetsOf(okData(setsQuery.data) ?? []);
  if (failedToLoad(setsQuery)) {
    return <LoadFailed title={<Trans>Result sets could not load</Trans>} queries={[setsQuery]} />;
  }
  const title = slide.title;
  return (
    <>
      <SetRows
        slideId={slide.id}
        sets={sets.map((set) => ({ ...set, name: `${title} · ${set.name}` }))}
      />
      <RadioRow
        value={compareChoiceValue({ kind: "slide", slideId: slide.id, setId: undefined })}
        title={t`${title}, slide only`}
        text={t`The tissue with no result set drawn`}
      />
    </>
  );
}

export function CompareSetupDialog({
  slide,
  set,
  sets,
  folderSlides,
  onOpen,
  onClose,
}: {
  slide: SetupSlide;
  set: ResultSet;
  sets: readonly ResultSet[];
  folderSlides: readonly SetupSlide[];
  onOpen: (choice: CompareChoice) => void;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const ready = readySetsOf(sets);
  const [choice, setChoice] = useState<CompareChoice>(() =>
    firstCompareChoice(
      slide.id,
      set.id,
      sets,
      folderSlides.map((other) => other.id),
    ),
  );
  const setTitle = resultSetName(set.name, set.model_version);
  const slideTitle = slide.title;
  return (
    <SmallModal
      open
      width={560}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={t`Compare ${setTitle}`}
      subtitle={t`It goes on the left. Choose what goes on the right.`}
      primaryLabel={t`Compare`}
      onPrimary={() => onOpen(choice)}
    >
      <RadioGroup
        aria-label={t`What to compare with`}
        value={compareChoiceValue(choice)}
        onValueChange={(value) => {
          const next = typeof value === "string" ? compareChoiceOf(value) : null;
          if (next !== null) setChoice(next);
        }}
        className="max-h-[50vh] gap-4 overflow-y-auto"
      >
        <SmallModalZone title={t`Other result sets on ${slideTitle}`}>
          {ready.some((other) => other.id !== set.id) ? (
            <SetRows slideId={slide.id} sets={ready} skip={set.id} />
          ) : (
            <p className="m-0 text-body-sm text-fg-dim">
              <Trans>This slide has no other ready result set.</Trans>
            </p>
          )}
          <RadioRow
            value={compareChoiceValue({ kind: "slide", slideId: slide.id, setId: undefined })}
            title={t`${slideTitle}, slide only`}
            text={t`The same tissue with no result set drawn`}
          />
        </SmallModalZone>
        {folderSlides.length === 0 ? null : (
          <SmallModalZone title={t`Other slides in this folder`}>
            {folderSlides.map((other) => (
              <FolderSlideRows key={other.id} slide={other} />
            ))}
          </SmallModalZone>
        )}
        <SmallModalZone title={t`Somewhere else`}>
          <RadioRow
            value={compareChoiceValue({ kind: "later" })}
            title={t`Pick a slide in the viewer`}
            text={t`Compare opens with the slide list on the right`}
          />
        </SmallModalZone>
      </RadioGroup>
    </SmallModal>
  );
}
