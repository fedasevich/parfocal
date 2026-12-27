import { t } from "@lingui/core/macro";
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { annotatePresets, ChoiceCards, PresetPicker } from "@parfocal/ui/components/annotate-task";
import { Button } from "@parfocal/ui/components/button";
import type { DecisionStyle } from "@parfocal/ui/components/decision-buttons";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { ResultSetTag, StatusTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Textarea } from "@parfocal/ui/components/textarea";
import { Zone } from "@parfocal/ui/components/zone";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { LazySavedTemplatePdf } from "../evaluation/pdf-overlay-lazy.tsx";
import {
  annotateSlideLine,
  applyTemplate,
  blockedLine,
  countableIds,
  countSlideLine,
  type DecisionKindKey,
  type Draft,
  detailOfChoice,
  hasCellsOn,
  isAnnotate,
  isCount,
  isRetired,
  nameForKind,
  pickedSlides,
  type ResultSetChoice,
  type StepKey,
  slideFits,
  slideLine,
  slidesWithResult,
  summary,
  type TaskData,
  type TemplateChoice,
  withCountedSet,
  withKind,
} from "./model.ts";
import { FieldNote, fieldId, RadioRows, RowText, SlideThumb, Warn } from "./parts.tsx";
import { isDrawn, templateFor } from "./result-sets.ts";
import { SlideOrderList } from "./slide-order-list.tsx";
import { SlidePicker } from "./slide-picker.tsx";

export type StepProps = {
  draft: Draft;
  data: TaskData;
  update: (change: (draft: Draft) => Draft) => void;
  errors: ReadonlyMap<string, string>;
  onTemplate: (template: TemplateChoice) => void;
  openModal: (modal: "addslides" | "dpreview") => void;
  goTo: (step: StepKey) => void;
};

export const styleOf: Record<DecisionKindKey, DecisionStyle> = {
  certainty5: "certainty",
  agree: "agree",
  yesno: "yesno",
  blind: "blind",
};

export const setColours = { cam: "var(--c-tumor)", sam: "#a3e635", rev: "#38bdf8" } as const;

export const rsShort = (data: TaskData, id: string) =>
  data.resultSets.find((set) => set.id === id)?.short ?? t`this result set`;

export function KindStep({ draft, data, update }: StepProps) {
  const { t } = useLingui();

  return (
    <>
      <Zone title={t`Kind`}>
        <ChoiceCards
          legend={t`What the experts do`}
          value={draft.kind}
          onValueChange={(kind) =>
            update((current) => withKind(current, data, kind as Draft["kind"]))
          }
          choices={[
            {
              value: "review",
              title: t`Review AI results`,
              text: t`Reviewers decide whether each AI result is right, and can redraw an outline that is wrong.`,
            },
            {
              value: "annotate",
              title: t`Annotate`,
              text: t`Experts draw cells and fix what the AI found. The output is training data.`,
            },
            {
              value: "count",
              title: t`Count stained cells`,
              text: t`People set which cells are positive and correct them. The output is the share of positive cells on each slide.`,
            },
          ]}
        />
      </Zone>
      {isAnnotate(draft) ? (
        <Zone
          title={t`Starting point`}
          sub={t`A suggestion only. It fills in the next steps, and you can change every setting there.`}
        >
          <PresetPicker
            value={draft.preset}
            onValueChange={(preset) => {
              const options = annotatePresets.find((item) => item.key === preset)?.options;
              update((current) => ({
                ...current,
                preset,
                check: options ? { ...options } : current.check,
              }));
            }}
          />
        </Zone>
      ) : null}
    </>
  );
}

export function SlidesStep({ draft, data, update, errors, onTemplate, openModal }: StepProps) {
  const { t } = useLingui();

  const [previewing, setPreviewing] = useState(false);
  const sum = summary(draft, data);
  const all = pickedSlides(draft, data);
  const short = rsShort(data, draft.resultSetId);
  const byId = new Map(data.slides.map((slide) => [slide.id, slide]));
  const template = data.templates.find((candidate) => candidate.id === draft.templateId);
  const annotate = isAnnotate(draft);
  const counting = isCount(draft);
  const sources = data.resultSets.filter((set) =>
    counting ? set.objects.cells : !annotate || !isDrawn(set.id),
  );
  const checkLabel = counting
    ? t`Cells to count`
    : data.resultSets.some((set) => isDrawn(set.id))
      ? t`Objects to check`
      : t`AI result to check`;
  const grouped = data.groups.flatMap((group) => group.slideIds);
  const blocked = counting
    ? grouped.length - countableIds(data, draft.resultSetId, grouped).length
    : 0;
  const cellSlidesOf = (set: ResultSetChoice) =>
    data.slides.filter((slide) => slide.sets.includes(set.id) && hasCellsOn(set, slide.id)).length;
  const withResult = slidesWithResult(draft, data).length;
  const leftOut = data.groups
    .map((group) => ({
      group,
      count: group.slideIds.filter((id) => {
        const slide = byId.get(id);
        return draft.slideIds.includes(id) && !(slide && slideFits(draft, data, slide));
      }).length,
    }))
    .filter((item) => item.count > 0);
  return (
    <>
      {annotate || counting ? null : (
        <Zone title={t`Study template`}>
          <div className="grid gap-1.5">
            <div className="flex items-center gap-4">
              <Select
                value={draft.templateId}
                onValueChange={(value) => {
                  const next = data.templates.find((candidate) => candidate.id === value);
                  if (next) onTemplate(next);
                }}
              >
                <SelectTrigger
                  id={fieldId("tpl")}
                  aria-label={t`Study template`}
                  aria-invalid={errors.get("tpl") ? true : undefined}
                  className="h-9.5 w-102 font-semibold"
                >
                  <SelectValue>
                    {template
                      ? `${template.name} ${template.version}${isRetired(draft, template) ? " · retired" : ""}`
                      : "Pick a template"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {data.templates.map((choice) => (
                    <SelectItem
                      key={choice.id}
                      value={choice.id}
                      disabled={isRetired(draft, choice)}
                    >
                      <span className="grid">
                        <span>
                          {choice.name} {choice.version}
                          {isRetired(draft, choice) ? " · retired" : ""}
                        </span>
                        <small className="text-caption text-fg-dim">
                          {isRetired(draft, choice) ? "Retired" : choice.kind}
                        </small>
                      </span>
                      {choice.id === data.defaultTemplateId ? (
                        <StatusTag>Project default</StatusTag>
                      ) : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <TextLink onClick={() => setPreviewing(true)}>
                <Trans>Preview the report</Trans>
              </TextLink>
              {previewing && template ? (
                <LazySavedTemplatePdf
                  templateId={template.id}
                  onClose={() => setPreviewing(false)}
                />
              ) : null}
            </div>
            <FieldNote
              error={errors.get("tpl")}
              help={t`It fills in what to check, how it runs and the display defaults. You can still change each of them.`}
            />
          </div>
        </Zone>
      )}
      <Zone
        title={t`Slides`}
        sub={
          annotate
            ? annotateSlideLine(sum, withResult, short)
            : counting
              ? countSlideLine(sum) + blockedLine(blocked)
              : slideLine(sum, short)
        }
      >
        <SlidePicker draft={draft} data={data} update={update} short={short} />
        <div className="flex gap-2">
          {data.slides.length ? (
            <Button size="sm" onClick={() => openModal("addslides")}>
              <Icon name="slides" />
              <Trans>Add slides</Trans>
            </Button>
          ) : (
            <Button
              size="sm"
              nativeButton={false}
              render={
                <Link to="/projects/$projectId/upload" params={{ projectId: data.projectId }} />
              }
            >
              <Icon name="upload" />
              <Trans>Upload slides</Trans>
            </Button>
          )}
        </div>
        <FieldNote error={errors.get("groups")} />
      </Zone>
      {all.length > 1 ? (
        <Zone
          title={t`Order of the slides`}
          sub={
            counting
              ? t`People count the slides in this order. Drag a handle, or focus it and press the arrow keys.`
              : t`Reviewers walk the slides in this order. Drag a handle, or focus it and press the arrow keys.`
          }
        >
          <SlideOrderList
            ids={all.map((slide) => slide.id)}
            name={(id) => byId.get(id)?.name ?? id}
            onReorder={(ids) => update((current) => ({ ...current, slideIds: ids }))}
            testId="task-slide-order"
            rowTestId="task-slide-order-row"
            renderRow={(id) => (
              <>
                <span className="flex min-w-0 items-center gap-2.5">
                  <SlideThumb slideId={id} file={byId.get(id)?.name ?? id} />
                  <RowText title={byId.get(id)?.name ?? id} />
                </span>
                <span />
                <span />
              </>
            )}
          />
        </Zone>
      ) : null}
      {annotate && !draft.check.hasResult ? null : (
        <Zone title={annotate ? t`AI result to start from` : checkLabel}>
          <div className="grid gap-1.5">
            <RadioRows
              id={fieldId("rset")}
              label={checkLabel}
              value={draft.resultSetId}
              onChange={(value) =>
                update((before) => {
                  const current = counting ? withCountedSet(before, data, value) : before;
                  const objects = data.resultSets.find((set) => set.id === value)?.objects;
                  const fitting =
                    objects && !current.touched.tplPicked && current.kind === "review"
                      ? data.templates.find(
                          (item) =>
                            item.id === templateFor(data.templates, current.templateId, objects),
                        )
                      : undefined;
                  const next = {
                    ...current,
                    resultSetId: value,
                    name: current.nameSet
                      ? current.name
                      : nameForKind(data.names[value] ?? current.name, current.kind),
                    touched: { ...current.touched, rset: true },
                  };
                  return fitting && fitting.id !== current.templateId
                    ? applyTemplate(next, fitting, data)
                    : next;
                })
              }
              options={sources.map((set) => ({
                value: set.id,
                title: set.label,
                sub: detailOfChoice(set, all[0]?.id),
                end: counting
                  ? t`on ${cellSlidesOf(set)} of ${data.slides.length} slides`
                  : t`on ${all.filter((slide) => slide.sets.includes(set.id)).length} of ${sum.all}`,
              }))}
            />
            {counting && sources.length === 0 ? (
              <p className="m-0 text-body-sm text-fg-dim">
                <Trans>
                  No slide of this project has finished cells yet. Run a model that finds cells
                  first.
                </Trans>
              </p>
            ) : null}
            <FieldNote error={errors.get("rset")} />
            {!annotate && !counting && !sum.ns && all.length ? (
              <Warn icon="smart">
                <Trans>
                  <a href="#run-model" className="text-accent">
                    Run a model
                  </a>{" "}
                  on the picked slides, or pick another result set.
                </Trans>
              </Warn>
            ) : null}
            {sum.ns && !annotate
              ? leftOut.map(({ group, count }) => (
                  <Warn key={group.key}>
                    {counting ? (
                      <Plural
                        value={count}
                        one={`# slide in ${group.title} has no finished cells to count and is left out.`}
                        other={`# slides in ${group.title} have no finished cells to count and are left out.`}
                      />
                    ) : count > 1 ? (
                      <Trans>
                        {count} slides in {group.title} have no {short} and are left out.{" "}
                        <a href="#run-model" className="text-accent">
                          Run a model
                        </a>{" "}
                        to include them.
                      </Trans>
                    ) : (
                      <Trans>
                        {count} slide in {group.title} has no {short} and is left out.{" "}
                        <a href="#run-model" className="text-accent">
                          Run a model
                        </a>{" "}
                        to include it.
                      </Trans>
                    )}
                  </Warn>
                ))
              : null}
          </div>
        </Zone>
      )}
      <Zone title={t`Task name`}>
        <div className="grid gap-1.5">
          <Input
            id={fieldId("name")}
            aria-label={t`Task name`}
            aria-invalid={errors.get("name") ? true : undefined}
            value={draft.name}
            maxLength={80}
            placeholder={
              counting ? t`For example, Ki-67 round 1` : t`For example, Round 3 · CAMELYON v1.0`
            }
            onChange={(event) => {
              const name = event.target.value;
              update((current) => ({ ...current, name, nameSet: true }));
            }}
            onBlur={() =>
              update((current) => ({ ...current, touched: { ...current.touched, name: true } }))
            }
          />
          <FieldNote
            error={errors.get("name")}
            help={
              counting
                ? t`People see this name in My work and in the email.`
                : t`Reviewers see this name in My work and in the email.`
            }
            count={t`${draft.name.length} of 80`}
          />
        </div>
      </Zone>
      <Zone title={t`Description`}>
        <div className="grid gap-1.5">
          <Textarea
            id={fieldId("description")}
            aria-label={t`Description`}
            value={draft.description}
            maxLength={2000}
            rows={4}
            placeholder={
              counting
                ? t`What people should know before they count. Optional.`
                : t`What the reviewer should know and look for. Optional.`
            }
            onChange={(event) => {
              const description = event.target.value;
              update((current) => ({ ...current, description }));
            }}
          />
          <FieldNote
            help={
              counting
                ? t`People read this on their task card.`
                : t`Reviewers read this on their task card and at the top of the review.`
            }
            count={t`${draft.description.length} of 2000`}
          />
        </div>
      </Zone>
    </>
  );
}

export function SetTags({ data, ids }: { data: TaskData; ids: string[] }) {
  if (!ids.length)
    return (
      <span className="text-body-sm text-fg-dim">
        <Trans>no result sets</Trans>
      </span>
    );
  return (
    <span className="flex gap-1.5">
      {ids.map((id) => {
        const set = data.resultSets.find((candidate) => candidate.id === id);
        return set ? (
          <ResultSetTag key={id} title={set.label}>
            {set.short}
          </ResultSetTag>
        ) : null;
      })}
    </span>
  );
}
