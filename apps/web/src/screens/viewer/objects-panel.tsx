import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewObject, SlideAiProgress } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { DecisionButtons, type ProjectClass } from "@parfocal/ui/components/decision-buttons";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { DecisionDot } from "@parfocal/ui/components/marks";
import type { PersonInfo } from "@parfocal/ui/components/person";
import { Skeleton, SkeletonLine } from "@parfocal/ui/components/skeleton";
import { Switch } from "@parfocal/ui/components/switch";
import { ObjectIdTag, StatusTag } from "@parfocal/ui/components/tag";
import { AiRunningSteps, type AiStep } from "@parfocal/ui/components/visualize";
import { Zone } from "@parfocal/ui/components/zone";
import type { ReactNode } from "react";
import { useFormat } from "../../format.ts";
import { formatMillimetres, useLengthUnits } from "../../measure/length-units.ts";
import { useScoreHidden } from "../../viewer/use-score-hidden.ts";
import { AiClaimAnswer } from "../review/ai-claim.tsx";
import type { CardText, ReviewStyle } from "../review/decision-style.ts";
import { disagreeOptions } from "../review/disagree-reasons.ts";
import { noteAction } from "../review/note-key.ts";
import { toggleReason } from "../review/note-model.ts";
import { answerLabel, NoteEditor, noteReasonsFor, SavedNote } from "../review/object-card.tsx";
import type { Answer } from "../review/review-state.ts";

const stepText: Record<
  SlideAiProgress["steps"][number]["key"],
  { icon: AiStep["icon"]; label: string }
> = {
  tissue: { icon: "check", label: "Tissue found" },
  regions: { icon: "flag", label: "Tumor regions" },
  cells: { icon: "eye", label: "Cells, after the regions" },
};

export function aiSteps(progress: SlideAiProgress): AiStep[] {
  return progress.steps.map((step) => {
    const text = stepText[step.key];
    const label =
      step.key === "tissue" && step.fragments
        ? `${text.label}, ${step.fragments} fragments`
        : text.label;
    const value =
      step.state === "queued"
        ? "queued"
        : step.state === "running"
          ? `${step.percent}%`
          : `0:${String(step.seconds ?? 0).padStart(2, "0")}`;
    return { icon: text.icon, label, value, state: step.state, percent: step.percent };
  });
}

export function RunningObjects({
  progress,
  objects,
}: {
  progress: SlideAiProgress;
  objects: ReviewObject[];
}) {
  const { t } = useLingui();
  const scoreHidden = useScoreHidden();
  useLengthUnits();
  const found = objects.filter((item) => progress.found.includes(item.object));
  return (
    <>
      <Zone
        title={t`Still reading this slide, ${found.length} regions so far`}
        end={
          <StatusTag tone="accent">
            <Trans>reading</Trans>
          </StatusTag>
        }
      >
        <p className="m-0 text-body-sm leading-[1.5] text-fg-dim">
          <Trans>
            You can look at the slide meanwhile. Regions join the list as they are found, and the
            view never moves under you.
          </Trans>
        </p>
        <AiRunningSteps steps={aiSteps(progress)} />
      </Zone>
      <ul aria-label={t`Found so far`} className="m-0 grid list-none gap-1 p-0">
        {found.map((item) => (
          <li key={item.object} className={foundRow}>
            <ObjectIdTag>{item.object}</ObjectIdTag>
            <span className="grid">
              <span>
                <Trans>Tumor region</Trans>
              </span>
              <small className="inline-flex items-center gap-1.5 text-caption text-fg-dim">
                <DecisionDot size="sm" decision="open" />
                <Trans>just found</Trans>
              </small>
            </span>
            <span className="font-mono text-fg-dim">
              {scoreHidden ? "" : item.score.toFixed(2)}
            </span>
            <span className="font-mono text-fg-dim">
              {item.size_mm == null ? "" : formatMillimetres(item.size_mm)}
            </span>
          </li>
        ))}
        <NextFoundRow key={`next-${found.length}`} />
      </ul>
    </>
  );
}

const foundRow = "grid grid-cols-[44px_1fr_auto_auto] items-start gap-2 px-1 py-2 text-body-sm";

function NextFoundRow() {
  return (
    <li aria-hidden="true" data-testid="next-found" className={foundRow}>
      <Skeleton className="h-(--tag-h) rounded-sm" />
      <span className="grid">
        <SkeletonLine width="7.5em" />
        <SkeletonLine width="5em" className="text-caption" />
      </span>
      <SkeletonLine width="4ch" className="font-mono" />
      <SkeletonLine width="6ch" className="font-mono" />
    </li>
  );
}

export function TellMeWhenReady({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="grid">
        <span className="text-body-sm font-semibold">
          <Trans>Tell me when it is ready</Trans>
        </span>
        <small className="text-caption text-fg-dim">
          <Trans>A notification when every region is found</Trans>
        </small>
      </span>
      <Switch checked={on} onCheckedChange={onChange} />
    </label>
  );
}

export type NoteState = { open: boolean; reasons: string[]; text: string };

type NoteBlockProps = {
  object: ReviewObject;
  style: ReviewStyle;
  classes: ProjectClass[];
  answer: Answer | undefined;
  author: PersonInfo | undefined;
  note: NoteState;
  saveOffReason: string | undefined;
  onNote: (note: NoteState) => void;
  onSaveNote: () => void;
};

export function NoteBlock({
  object,
  style,
  classes,
  answer,
  author,
  note,
  saveOffReason,
  onNote,
  onSaveNote,
}: NoteBlockProps) {
  let noteBlock: ReactNode = null;
  if (note.open) {
    noteBlock = (
      <NoteEditor
        object={object.object}
        reasons={noteReasonsFor(object, answer?.value, classes)}
        chosen={note.reasons}
        text={note.text}
        offReason={saveOffReason}
        onReason={(reason) =>
          onNote({
            ...note,
            ...toggleReason(note, reason, disagreeOptions(object.kind, object.class_name, classes)),
          })
        }
        onText={(value) => onNote({ ...note, text: value })}
        onSave={onSaveNote}
        onCancel={() => onNote({ ...note, open: false })}
      />
    );
  } else if (answer && (answer.note || answer.reasons.length)) {
    noteBlock = (
      <SavedNote
        answer={answer}
        label={answerLabel(style, answer, classes)}
        author={author}
        onEdit={() => onNote({ open: true, reasons: answer.reasons, text: answer.note ?? "" })}
      />
    );
  } else if (answer) {
    noteBlock = (
      <Button
        variant="ghost"
        size="text"
        onClick={() => onNote({ open: true, reasons: answer.reasons, text: "" })}
        className="w-fit text-body-sm"
      >
        <Icon name="comment" />
        <Trans>Add a note</Trans>
        <Keycap action={noteAction} size="sm" />
      </Button>
    );
  }
  return noteBlock;
}

type ObjectFootProps = {
  object: ReviewObject;
  text: CardText;
  style: ReviewStyle;
  classes: ProjectClass[];
  answer: Answer | undefined;
  disabledReason: string | undefined;
  author: PersonInfo | undefined;
  note: NoteState;
  saveOffReason: string | undefined;
  onNote: (note: NoteState) => void;
  onSaveNote: () => void;
  onAnswer: (raw: string) => void;
  onClose: () => void;
  cellButtons?: boolean;
  readOnly?: boolean;
};

export function ObjectFoot({
  object,
  text,
  style,
  classes,
  answer,
  disabledReason,
  author,
  note,
  saveOffReason,
  onNote,
  onSaveNote,
  onAnswer,
  onClose,
  cellButtons = false,
  readOnly = false,
}: ObjectFootProps) {
  const { t } = useLingui();
  const format = useFormat();
  const regionSize = object.size_mm == null ? "" : format.size(object.size_mm);
  const sub =
    object.kind === "cell"
      ? t`Cell in your sample`
      : text.hiddenNote
        ? t`Region · ${regionSize}`
        : t`Tumor region · ${regionSize}`;
  const noteBlock = (
    <NoteBlock
      object={object}
      style={style}
      classes={classes}
      answer={answer}
      author={author}
      note={note}
      saveOffReason={saveOffReason}
      onNote={onNote}
      onSaveNote={onSaveNote}
    />
  );
  return (
    <div className="grid gap-2.5" data-slot="object-foot">
      <div className="flex items-center gap-2">
        <ObjectIdTag>{object.object}</ObjectIdTag>
        <span className="flex-1 text-body-sm text-fg-dim">{sub}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t`Close`}
          title={t`Close (Esc)`}
          onClick={onClose}
        >
          <Icon name="close" />
        </Button>
      </div>
      {text.hiddenNote ? (
        <small className="inline-flex items-center gap-2 text-caption font-semibold text-fg-dim">
          <Icon name="eye" />
          {text.hiddenNote}
        </small>
      ) : null}
      {text.drawnBy ? <small className="text-caption text-fg-dim">{text.drawnBy}</small> : null}
      {text.claim ? (
        <div className="grid gap-1">
          <small className="text-caption font-semibold text-fg-dim">
            <Trans>AI says</Trans>
          </small>
          <AiClaimAnswer claim={text.claim} classes={classes} className="text-body-sm" />
        </div>
      ) : null}
      <b className="text-body font-semibold">{text.question}</b>
      {readOnly || (object.kind === "cell" && !cellButtons) ? null : (
        <DecisionButtons
          decisionStyle={style.kind}
          size="large"
          className="[&_button]:h-9.5 [&_button]:text-body"
          value={answer?.raw}
          onValueChange={onAnswer}
          classes={classes}
          aiClass={object.class_name}
          disabled={disabledReason !== undefined}
          title={disabledReason}
          label={t`Your answer on ${object.object}`}
        />
      )}
      {disabledReason === undefined ? null : (
        <span
          data-testid="answers-off"
          className="inline-flex items-center gap-2 text-body-sm text-warn"
        >
          <Icon name="lock" />
          {disabledReason}
        </span>
      )}
      {noteBlock}
    </div>
  );
}

export function AddedFoot({
  object,
  size,
  note,
  onClose,
}: {
  object: string;
  size: string;
  note: string | null;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const reason = note ? `${note.charAt(0).toLowerCase()}${note.slice(1)}` : t`missed by the AI`;
  return (
    <div className="grid gap-2.5" data-slot="object-foot">
      <div className="flex items-center gap-2">
        <ObjectIdTag>{object}</ObjectIdTag>
        <span className="flex-1 text-body-sm text-fg-dim">
          <Trans>Tumor region · {size}</Trans>
        </span>
        <Button variant="ghost" size="icon-sm" aria-label={t`Close`} onClick={onClose}>
          <Icon name="close" />
        </Button>
      </div>
      <p className="m-0 text-body-sm leading-[1.5] text-fg-dim">
        <Trans>Added by you: {reason}. It sits outside the scope and is counted apart.</Trans>
      </p>
    </div>
  );
}

export function MeasurementFoot({
  object,
  mm,
  across,
  length: shownLength,
  onClose,
  onRemove,
}: {
  object: string;
  mm: number;
  across: string;
  length?: string;
  onClose: () => void;
  onRemove: () => void;
}) {
  const { t } = useLingui();
  useLengthUnits();
  const length = shownLength ?? formatMillimetres(mm, 2);
  return (
    <div className="grid gap-2.5" data-slot="object-foot">
      <div className="flex items-center gap-2">
        <ObjectIdTag>{object}</ObjectIdTag>
        <span className="flex-1 text-body-sm text-fg-dim">
          <Trans>Measurement · {length}</Trans>
        </span>
        <Button variant="ghost" size="icon-sm" aria-label={t`Close`} onClick={onClose}>
          <Icon name="close" />
        </Button>
      </div>
      <p className="m-0 text-body-sm leading-[1.5] text-fg-dim">
        {across ? (
          <Trans>
            Drawn with the ruler across {across}. It is yours only and is not a decision.
          </Trans>
        ) : (
          <Trans>Drawn with the ruler. It is yours only and is not a decision.</Trans>
        )}
      </p>
      <Button className="w-full" onClick={onRemove}>
        <Trans>Remove {object}</Trans>
      </Button>
    </div>
  );
}
