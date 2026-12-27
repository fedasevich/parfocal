import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { AiAnswer } from "@parfocal/ui/components/ai-call";
import { DecisionButtons } from "@parfocal/ui/components/decision-buttons";
import { SearchField } from "@parfocal/ui/components/search-field";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { FilterChip, ObjectIdTag } from "@parfocal/ui/components/tag";
import type { AiCertainty } from "@parfocal/ui/lib/ai-call";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { useState } from "react";
import {
  type Draft,
  decisionKindsFor,
  isCount,
  mapping,
  slideFits,
  type TaskData,
} from "./model.ts";
import { CheckRow, RowText, SlideThumb } from "./parts.tsx";
import { isDrawn } from "./result-sets.ts";
import { SetTags, styleOf } from "./steps.tsx";

type ModalProps = {
  draft: Draft;
  data: TaskData;
  onClose: () => void;
};

export function AddSlidesModal({
  draft,
  data,
  onClose,
  onAdd,
}: ModalProps & { onAdd: (ids: string[]) => void }) {
  const { t } = useLingui();

  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const pool = data.slides.filter((slide) => !draft.slideIds.includes(slide.id));
  const where = (slide: (typeof pool)[number]) =>
    slide.folderName ? `Folder ${slide.folderName}` : t`Outside any folder`;
  const shown = pool.filter((slide) =>
    `${slide.name} ${where(slide)}`.toLowerCase().includes(needle),
  );
  const short = data.resultSets.find((set) => set.id === draft.resultSetId)?.short ?? "";
  const count = picked.length;
  return (
    <SmallModal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={560}
      title={t`Add slides`}
      subtitle={t`To ${draft.name.trim() || t`the new task`} · from ${data.projectCode}`}
      hint={`${count} picked`}
      primaryLabel={count ? t`Add ${count} slide${count > 1 ? "s" : ""}` : t`Add slides`}
      blockers={count ? [] : [{ id: "pick", text: t`Pick at least one slide`, goTo: "" }]}
      onPrimary={() => onAdd(picked)}
    >
      <SearchField
        type="text"
        label={t`Find a slide or folder`}
        className="w-full"
        value={query}
        onValueChange={setQuery}
      />
      <div className="grid gap-0.5">
        {shown.map((slide) => {
          const ok = slideFits(draft, data, slide);
          return (
            <CheckRow
              key={slide.id}
              label={slide.name}
              checked={picked.includes(slide.id)}
              disabled={!ok}
              onChange={(checked) =>
                setPicked((current) =>
                  checked ? [...current, slide.id] : current.filter((id) => id !== slide.id),
                )
              }
              end={
                ok ? (
                  <SetTags data={data} ids={slide.sets} />
                ) : (
                  <span className="text-body-sm text-fg-dim">
                    {isCount(draft) ? (
                      <Trans>No finished cells, so it cannot be picked</Trans>
                    ) : (
                      <Trans>no {short}</Trans>
                    )}
                  </span>
                )
              }
            >
              <SlideThumb slideId={slide.id} file={slide.name} />
              <RowText title={slide.name} sub={where(slide)} />
            </CheckRow>
          );
        })}
        {!pool.length ? (
          <span className="text-body-sm text-fg-dim">
            <Trans>Every slide of the project is in the task.</Trans>
          </span>
        ) : !shown.length ? (
          <span className="text-body-sm text-fg-dim">
            <Trans>Nothing matches "{query.trim()}</Trans>".
          </span>
        ) : null}
      </div>
    </SmallModal>
  );
}

const regionReasons = lazyText(() => [
  t`Not tumor`,
  t`Boundary is off`,
  t`Two regions, not one`,
  t`Artefact or fold`,
]);
const unsureReasons = lazyText(() => [
  t`Need a deeper level`,
  "Need IHC",
  t`Border unclear`,
  t`Out of focus`,
  t`Need a second look`,
]);

function countsAsFor(draft: Draft, raw: string) {
  if (raw === "unsure") return "unsure";
  const kind = draft.decision.kind;
  if (kind === "certainty5") {
    const value = Number(raw);
    const map = mapping(draft.decision);
    return map.agree.includes(value)
      ? "agree"
      : map.disagree.includes(value)
        ? "disagree"
        : "unsure";
  }
  if (kind === "agree") return raw as "agree" | "disagree";
  if (kind === "yesno") return raw === "yes" ? "agree" : "disagree";
  return raw === "Tumor" ? "agree" : "disagree";
}

const countsWords = { agree: "agree", disagree: "disagree", unsure: "not sure" } as const;
const countsColours = {
  agree: "var(--decision-agree)",
  disagree: "var(--decision-disagree)",
  unsure: "var(--decision-unsure)",
};

const projectClasses = [
  { name: "Tumor", color: "var(--c-tumor)" },
  { name: "Stroma", color: "var(--c-stroma)" },
  { name: "Immune", color: "var(--c-immune)" },
  { name: "Other", color: "var(--c-other)" },
];

const previewCertainty: AiCertainty = { form: "number", text: "91% sure", band: "confident" };

export function PreviewQuestionModal({ draft, onClose }: ModalProps) {
  const { t } = useLingui();

  const [raw, setRaw] = useState<string | undefined>(undefined);
  const [reasons, setReasons] = useState<string[]>([]);
  const kind = draft.decision.kind;
  const name =
    decisionKindsFor(isDrawn(draft.resultSetId)).find((candidate) => candidate.key === kind)
      ?.name ?? "";
  const counts = raw === undefined ? null : countsAsFor(draft, raw);
  const offered = counts === "disagree" ? regionReasons : counts === "unsure" ? unsureReasons : [];
  const drawn = isDrawn(draft.resultSetId);
  const showsAi = !drawn && (kind === "certainty5" || kind === "agree");
  const code = drawn ? "T2⁺" : "T2";
  const question =
    kind === "certainty5"
      ? t`How sure are you that ${code} is tumor?`
      : kind === "agree" && drawn
        ? t`A person drew ${code} as tumor.`
        : kind === "agree"
          ? t`Do you agree that ${code} is tumor?`
          : kind === "yesno"
            ? t`Is this tumor?`
            : t`What is ${code}?`;
  return (
    <SmallModal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={560}
      title={t`Preview the question`}
      subtitle={t`T2 on A1 · ${name}`}
      hint={t`Nothing is saved. Reviewers get this card for every object.`}
      primaryLabel={t`Done`}
      showCancel={false}
      onPrimary={onClose}
    >
      <SmallModalZone>
        <div className="grid gap-3.5">
          <div className="flex items-center gap-1 text-body-sm text-fg-dim">
            <ObjectIdTag>{code}</ObjectIdTag>
            {kind === "certainty5" && drawn ? (
              <span>
                <Trans>
                  Drawn as: <b className="font-semibold text-fg">Tumor</b>
                </Trans>
              </span>
            ) : showsAi || kind === "agree" ? null : drawn ? (
              <span>
                <Trans>The drawn type is hidden in this style</Trans>
              </span>
            ) : (
              <span>
                <Trans>The AI's claim is hidden in this style</Trans>
              </span>
            )}
          </div>
          {showsAi ? (
            <section aria-label={t`AI says`} className="grid gap-2">
              <span className="text-caption font-semibold text-fg-dim">
                <Trans>AI says</Trans>
              </span>
              <AiAnswer
                type={t`Tumor`}
                colour="var(--c-tumor)"
                certainty={previewCertainty}
                className="text-body"
              />
            </section>
          ) : null}
          <p className="m-0 text-lead leading-[1.35] font-semibold text-fg">{question}</p>
          <DecisionButtons
            label={t`Answer in the preview`}
            decisionStyle={styleOf[kind]}
            range={{ agreeFrom: draft.decision.agreeFrom, disagreeTo: draft.decision.disagreeTo }}
            classes={projectClasses}
            aiClass={t`Tumor`}
            value={raw}
            onValueChange={(next) => {
              setRaw(next);
              setReasons([]);
            }}
          />
          {counts ? (
            <div className="flex items-center gap-2 text-body-sm text-fg-dim">
              <i
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: countsColours[counts] }}
              />
              <span>
                <Trans>
                  Counts as <b className="text-fg">{countsWords[counts]}</b>
                </Trans>
              </span>
            </div>
          ) : null}
          {offered.length ? (
            <div className="grid gap-2">
              <span className="text-body-sm font-semibold text-fg">
                {counts === "disagree" ? t`What is wrong` : t`Why not sure`}
              </span>
              <div className="flex flex-wrap gap-2">
                {offered.map((reason) => (
                  <FilterChip
                    key={reason}
                    className="h-8"
                    pressed={reasons.includes(reason)}
                    onPressedChange={(pressed) =>
                      setReasons((current) =>
                        pressed
                          ? [...current, reason]
                          : current.filter((other) => other !== reason),
                      )
                    }
                  >
                    {reason}
                  </FilterChip>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </SmallModalZone>
    </SmallModal>
  );
}
