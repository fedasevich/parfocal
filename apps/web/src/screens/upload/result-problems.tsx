import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetImportProblemsQueryOptions,
  getGetUploadStatusQueryKey,
  type HeatmapGuess,
  type ImportProblem,
  type ProjectClass,
  ScoreDefault,
  useChooseHowToImport,
  useLeaveResultOut,
  useListProjectClasses,
  ValueScale,
  type ValueScaleReading,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { RadioGroup, RadioRow } from "@parfocal/ui/components/radio-group";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { Zone } from "@parfocal/ui/components/zone";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { DoneRow, ProblemZone } from "./check-step.tsx";
import {
  imported,
  notStored,
  openResultProblems,
  type ResultUpload,
  waitsForChoices,
} from "./result-problems-model.ts";
import { plural } from "./state.ts";

type Choices = {
  fixed: Record<string, boolean>;
  score: ScoreDefault;
  classId: string | null;
  mappings: Record<string, string>;
  heatmapLevel: number | null;
  scales: Record<string, ValueScale>;
};

const noChoices: Choices = {
  fixed: {},
  score: ScoreDefault.none,
  classId: null,
  mappings: {},
  heatmapLevel: null,
  scales: {},
};

const known = {
  unreadable: "objects-unreadable",
  noClass: "objects-without-class",
  unknownClasses: "classes-unknown",
  noScore: "scores-missing",
  scoreScale: "scores-scale",
  probabilityScale: "probabilities-scale",
  outside: "objects-outside-slide",
  scale: "heatmap-scale",
  maskScale: "mask-scale",
} as const;

const asksForScale = (problem: ImportProblem) =>
  problem.code === known.scale || problem.code === known.maskScale;

const asksForReading = (problem: ImportProblem) =>
  problem.code === known.scoreScale || problem.code === known.probabilityScale;

const readingOf = (problem: ImportProblem, choices: Choices): ValueScaleReading | undefined => {
  const readings = problem.scale_question?.readings ?? [];
  return readings.find((item) => item.scale === choices.scales[problem.code]) ?? readings[0];
};

const pickedScale = (problems: readonly ImportProblem[], code: string, choices: Choices) => {
  const problem = problems.find((item) => item.code === code);
  return problem === undefined ? null : (readingOf(problem, choices)?.scale ?? null);
};

function ClassSelect({
  classes,
  value,
  label,
  onChange,
}: {
  classes: readonly ProjectClass[];
  value: string | null;
  label: string;
  onChange: (id: string | null) => void;
}) {
  const { t } = useLingui();

  return (
    <Select value={value ?? ""} onValueChange={(next) => onChange(next === "" ? null : next)}>
      <SelectTrigger size="sm" aria-label={label} className="w-full max-w-64">
        <SelectValue placeholder={t`Choose a class`} />
      </SelectTrigger>
      <SelectContent>
        {classes.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            <span className="inline-flex items-center gap-2">
              <span className="size-2.5 rounded-[3px]" style={{ background: item.colour }} />
              {item.name}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const fixedText = (problem: ImportProblem, choices: Choices, classes: readonly ProjectClass[]) => {
  const className = (id: string | null) => classes.find((item) => item.id === id)?.name ?? "";
  if (problem.code === known.noClass) return t`Put in ${className(choices.classId)}`;
  if (problem.code === known.unknownClasses)
    return `${plural(problem.names.length, "class", "classes")} mapped`;
  if (problem.code === known.noScore)
    return choices.score === ScoreDefault.one ? t`Counted as 1.0` : t`Kept with no score`;
  if (problem.code === known.outside) return t`Left out of the import`;
  if (asksForScale(problem)) return t`Placed at the guessed level`;
  if (asksForReading(problem))
    return readingOf(problem, choices)?.scale === ValueScale.percent
      ? t`Read as percent`
      : t`Read as 0 to 1`;
  return t`Left out of the import`;
};

const problemTag = (problem: ImportProblem) => {
  if (problem.count <= 0 || asksForScale(problem)) return t`To check`;
  return problem.code === known.unknownClasses
    ? plural(problem.count, "class", "classes")
    : plural(problem.count, "object");
};

const shortScale = (guess: HeatmapGuess) => Number(guess.downsample.toFixed(3));

const isFixed = (problem: ImportProblem, choices: Choices) => {
  if (problem.code === known.noClass) return choices.classId !== null;
  if (problem.code === known.unknownClasses)
    return problem.names.every((name) => choices.mappings[name] !== undefined);
  return choices.fixed[problem.code] === true;
};

const fixLabel: Record<string, string> = lazyText(() => ({
  [known.unreadable]: t`Skip them`,
  [known.noScore]: t`Use this choice`,
  [known.outside]: t`Leave them out`,
  [known.scoreScale]: t`Use this choice`,
  [known.probabilityScale]: t`Use this choice`,
  [known.scale]: t`Use this guess`,
  [known.maskScale]: t`Use this level`,
}));

function GuessPicker({
  problem,
  choices,
  change,
}: {
  problem: ImportProblem;
  choices: Choices;
  change: (next: Partial<Choices>) => void;
}) {
  const { t } = useLingui();
  const keyOf = (level: number | null) => (level === null ? "fitted" : String(level));
  const picked = choices.heatmapLevel ?? problem.guess?.level ?? null;
  const mask = problem.code === known.maskScale;
  const label = (guess: HeatmapGuess) => {
    if (mask)
      return guess.level === null
        ? t`Scaled by ${shortScale(guess)}`
        : t`Level ${guess.level}, scaled by ${shortScale(guess)}`;
    const share =
      guess.tissue_share === null
        ? t`no tissue mask`
        : t`${Math.round(guess.tissue_share * 100)}% on tissue`;
    return guess.level === null
      ? t`Scaled by ${shortScale(guess)}, ${share}`
      : t`Level ${guess.level}, scaled by ${shortScale(guess)}, ${share}`;
  };
  return (
    <div className="grid gap-1" data-testid="heatmap-guesses">
      <SegmentedControl
        aria-label={mask ? t`Mask level` : t`Heatmap scale guess`}
        value={keyOf(picked)}
        onValueChange={(value) =>
          change({ heatmapLevel: value === "fitted" ? null : Number(value) })
        }
        options={problem.guesses.map((guess) => ({
          value: keyOf(guess.level),
          label: label(guess),
        }))}
      />
    </div>
  );
}

function ReadingPicker({
  problem,
  choices,
  change,
}: {
  problem: ImportProblem;
  choices: Choices;
  change: (next: Partial<Choices>) => void;
}) {
  const { t } = useLingui();
  const question = problem.scale_question;
  const picked = readingOf(problem, choices);
  if (question == null || picked === undefined) return null;
  const places = picked.places.slice(0, 5);
  const more = picked.out_of_range - places.length;
  const probabilities = problem.code === known.probabilityScale;
  return (
    <div className="grid gap-3" data-testid="value-readings">
      <RadioGroup
        aria-label={
          probabilities ? t`How to read the class probabilities` : t`How to read the scores`
        }
        value={picked.scale}
        onValueChange={(value) =>
          change({ scales: { ...choices.scales, [problem.code]: value as ValueScale } })
        }
      >
        {question.readings.map((reading) => (
          <RadioRow
            key={reading.scale}
            value={reading.scale}
            title={reading.scale === ValueScale.percent ? t`Percent` : t`0 to 1`}
            text={
              reading.example === null
                ? t`${question.value} in ${question.place} is out of range`
                : t`${question.value} in ${question.place} becomes ${reading.example}`
            }
          />
        ))}
      </RadioGroup>
      {picked.out_of_range === 0 ? (
        <span className="text-body-sm text-fg-dim">
          <Trans>Every value is in range.</Trans>
        </span>
      ) : (
        <div className="grid gap-1" data-testid="out-of-range">
          <span className="text-body-sm text-fg">
            {probabilities ? (
              <Trans>
                {plural(picked.out_of_range, "object")} out of range. Regions import without their
                class probabilities. If any of them is a cell, no cell keeps its probabilities.
              </Trans>
            ) : (
              <Trans>
                {plural(picked.out_of_range, "object")} out of range. Regions import with no score,
                and cells count as 0.
              </Trans>
            )}
          </span>
          {places.map((place) => (
            <span key={place} className="font-mono text-caption break-words text-fg-dim">
              {place}
            </span>
          ))}
          {more > 0 ? (
            <span className="text-caption text-fg-dim">
              <Trans>and {more} more</Trans>
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ProblemFix({
  uploadId,
  name,
  problem,
  choices,
  classes,
  change,
}: {
  uploadId: string;
  name: string;
  problem: ImportProblem;
  choices: Choices;
  classes: readonly ProjectClass[];
  change: (next: Partial<Choices>) => void;
}) {
  const { t } = useLingui();

  if (isFixed(problem, choices)) {
    return (
      <DoneRow
        file={name}
        what={`${problem.message.replace(/\.$/, "")}. ${fixedText(problem, choices, classes)}`}
        onUndo={() => {
          const fixed = { ...choices.fixed };
          delete fixed[problem.code];
          change({
            fixed,
            ...(problem.code === known.noClass ? { classId: null } : {}),
            ...(problem.code === known.unknownClasses ? { mappings: {} } : {}),
          });
        }}
      />
    );
  }
  const confirm = () => change({ fixed: { ...choices.fixed, [problem.code]: true } });
  const guess = problem.guess;
  const evidence =
    problem.code === known.unknownClasses ? (
      <div className="grid gap-2 py-2.5">
        {problem.names.map((source) => (
          <div
            key={source}
            className="grid grid-cols-[minmax(0,1fr)_16px_minmax(0,1.2fr)] items-center gap-2.5"
          >
            <b className="font-mono text-body-sm font-medium">{source}</b>
            <Icon name="next" className="text-fg-faint" />
            <ClassSelect
              classes={classes}
              value={choices.mappings[source] ?? null}
              label={t`Class for ${source}`}
              onChange={(id) => {
                const mappings = { ...choices.mappings };
                if (id === null) delete mappings[source];
                else mappings[source] = id;
                change({ mappings });
              }}
            />
          </div>
        ))}
      </div>
    ) : problem.places.length > 0 && !asksForReading(problem) ? (
      <div className="grid">
        {problem.places.slice(0, 5).map((place) => (
          <div
            key={place}
            className="border-line py-2 font-mono text-caption text-fg-dim [&+&]:border-t"
          >
            {place}
          </div>
        ))}
      </div>
    ) : undefined;
  const extra =
    problem.code === known.noClass ? (
      <ClassSelect
        classes={classes}
        value={choices.classId}
        label={t`Class for objects with none`}
        onChange={(id) => change({ classId: id })}
      />
    ) : problem.code === known.noScore ? (
      <SegmentedControl
        aria-label={t`Objects with no score`}
        value={choices.score}
        onValueChange={(value) => change({ score: value as ScoreDefault })}
        options={[
          { value: ScoreDefault.none, label: t`Keep with no score` },
          { value: ScoreDefault.one, label: t`Count as 1.0` },
        ]}
      />
    ) : asksForReading(problem) ? (
      <ReadingPicker problem={problem} choices={choices} change={change} />
    ) : asksForScale(problem) && problem.guesses.length > 1 ? (
      <GuessPicker problem={problem} choices={choices} change={change} />
    ) : asksForScale(problem) && guess !== null ? (
      <span className="text-body-sm text-fg-dim">
        <Trans>
          Guess: level {guess.level ?? t`unknown`}, scaled by {shortScale(guess)}
        </Trans>
      </span>
    ) : null;
  const selectsOnly = problem.code === known.noClass || problem.code === known.unknownClasses;
  return (
    <ProblemZone
      icon={problem.code === known.unreadable ? "x-circle" : "warn"}
      tag={problemTag(problem)}
      tone={problem.code === known.unreadable ? "bad" : "warn"}
      title={problem.message}
      file={name}
      text={
        selectsOnly
          ? t`Choose a class and the file imports with it.`
          : t`Confirm what to do and the file imports with your choice.`
      }
      evidence={evidence}
      extra={extra}
      actions={
        <>
          {selectsOnly ? null : (
            <Button onClick={confirm}>{fixLabel[problem.code] ?? t`Confirm`}</Button>
          )}
          {problem.code === known.unreadable || asksForReading(problem) ? (
            <Button
              nativeButton={false}
              render={<a href={`/api/uploads/${uploadId}/problems/report`} download />}
            >
              <Icon name="download" />
              <Trans>Error report</Trans>
            </Button>
          ) : null}
        </>
      }
    />
  );
}

function ResultChoices({ upload, projectId }: { upload: ResultUpload; projectId: string }) {
  const queryClient = useQueryClient();
  const [choices, setChoices] = useState<Choices>(noChoices);
  const found = useQuery(getGetImportProblemsQueryOptions(upload.uploadId));
  const classes = useListProjectClasses(projectId, { query: {} });
  const choose = useChooseHowToImport();
  const leave = useLeaveResultOut();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getGetUploadStatusQueryKey(upload.uploadId) });
  };
  const problems = found.data?.status === 200 ? found.data.data.problems : [];
  const list = classes.data?.status === 200 ? classes.data.data : [];
  const open = problems.filter((problem) => !isFixed(problem, choices));
  const change = (next: Partial<Choices>) => setChoices((current) => ({ ...current, ...next }));
  const scoreScale = pickedScale(problems, known.scoreScale, choices);
  const probabilityScale = pickedScale(problems, known.probabilityScale, choices);
  const send = () =>
    choose.mutate(
      {
        uploadId: upload.uploadId,
        data: {
          score_default: choices.score,
          ...(scoreScale === null ? {} : { score_scale: scoreScale }),
          ...(probabilityScale === null ? {} : { probability_scale: probabilityScale }),
          unclassified_class_id: choices.classId,
          ...(choices.heatmapLevel === null ? {} : { heatmap_level: choices.heatmapLevel }),
          class_mappings: Object.entries(choices.mappings).map(([source_name, class_id]) => ({
            source_name,
            class_id,
          })),
        },
      },
      { onSuccess: refresh },
    );
  return (
    <>
      {problems.map((problem) => (
        <ProblemFix
          key={problem.code}
          uploadId={upload.uploadId}
          name={upload.name}
          problem={problem}
          choices={choices}
          classes={list}
          change={change}
        />
      ))}
      <Zone data-testid="result-choice-bar">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            data-testid="import-result"
            disabled={open.length > 0 || leave.isPending}
            busy={choose.isPending}
            onClick={send}
          >
            <Trans>Import {upload.name}</Trans>
          </Button>
          <Button
            variant="ghost"
            disabled={choose.isPending}
            busy={leave.isPending}
            onClick={() => leave.mutate({ uploadId: upload.uploadId }, { onSuccess: refresh })}
          >
            <Trans>Leave it out</Trans>
          </Button>
          {open.length > 0 ? (
            <span className="text-body-sm text-fg-dim">
              <Trans>{plural(open.length, "problem")} left in this file</Trans>
            </span>
          ) : null}
        </div>
      </Zone>
    </>
  );
}

export function ResultProblems({
  uploads,
  projectId,
}: {
  uploads: readonly ResultUpload[];
  projectId: string;
}) {
  const { t } = useLingui();

  const open = openResultProblems(uploads);
  const waiting = uploads.filter(waitsForChoices);
  const heatmaps = uploads.filter(notStored);
  if (uploads.length === 0) return null;
  return (
    <>
      <Zone
        title={t`Result files`}
        sub={
          open > 0
            ? uploads.length === 1
              ? t`${plural(open, "result file")} needs you.`
              : t`${plural(open, "result file")} need${open === 1 ? "s" : ""} you. A file with a problem waits, the rest import.`
            : uploads.every(imported)
              ? t`Nothing needs you. The results are on their slides.`
              : t`Nothing needs you.`
        }
        data-testid="result-problems-summary"
      />
      {waiting.map((upload) => (
        <ResultChoices key={upload.uploadId} upload={upload} projectId={projectId} />
      ))}
      {heatmaps.map((upload) => (
        <ProblemZone
          key={upload.uploadId}
          icon="layers"
          tag={t`Heatmap not kept`}
          tone="warn"
          title={t`Parfocal cannot keep heatmaps yet`}
          file={upload.name}
          text={
            upload.message ??
            t`Parfocal checked this heatmap against its slide but cannot keep heatmaps yet.`
          }
          actions={null}
        />
      ))}
    </>
  );
}
