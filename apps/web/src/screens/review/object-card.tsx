import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { ReviewObject } from "@parfocal/api-client";
import { AreaCallButtons } from "@parfocal/ui/components/area-call";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { MentionField, MentionText, type PickerKey } from "@parfocal/ui/components/comment-thread";
import { DecisionButtons, type ProjectClass } from "@parfocal/ui/components/decision-buttons";
import { Icon, type IconName } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Person, type PersonInfo } from "@parfocal/ui/components/person";
import { FilterChip, ObjectIdTag } from "@parfocal/ui/components/tag";
import { Zone } from "@parfocal/ui/components/zone";
import type { AreaCall } from "@parfocal/ui/lib/area-call";
import { cn } from "@parfocal/ui/lib/utils";
import {
  type KeyboardEvent,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { CardLine } from "./ai-claim.tsx";
import { ConfidenceByColour } from "./confidence-chip.tsx";
import {
  type CardText,
  type Count,
  countWord,
  type ReviewStyle,
  rawLabel,
  shownCode,
  unsureReasons,
} from "./decision-style.ts";
import { disagreeOptions } from "./disagree-reasons.ts";
import { dotGlyphOf, dotStateWord } from "./guided-progress.ts";
import { useMentionPicking } from "./mention-picker.tsx";
import { toMentionTokens } from "./mention-picking.ts";
import { noteKeyAction, noteLimit, tooLong } from "./note-model.ts";
import type { Answer } from "./review-state.ts";
import { useMentionable } from "./use-mentionable.ts";

const dotTone: Record<Count, string> = {
  agree: "bg-decision-agree text-black",
  disagree: "bg-decision-disagree text-black",
  unsure: "bg-decision-unsure text-black",
};

type DotsProps = {
  regions: ReviewObject[];
  cells: ReviewObject[];
  current: string;
  answer: (object: string) => Answer | undefined;
  skipped: string[];
  lead?: string | null;
  onJump: (object: string) => void;
};

const RegionDot = memo(function RegionDot({
  region,
  value,
  skip,
  isLead,
  isCurrent,
  onJump,
}: {
  region: ReviewObject;
  value: Count | undefined;
  skip: boolean;
  isLead: boolean;
  isCurrent: boolean;
  onJump: (object: string) => void;
}) {
  const { t } = useLingui();
  const glyph = dotGlyphOf(value);
  return (
    <button
      type="button"
      onClick={() => onJump(region.object)}
      title={
        isLead
          ? t`${shownCode(region)}, ${dotStateWord(value, skip)}, sets the category`
          : t`${shownCode(region)}, ${dotStateWord(value, skip)}`
      }
      data-lead={isLead || undefined}
      aria-label={shownCode(region)}
      aria-current={isCurrent ? "true" : undefined}
      className={cn(
        "grid size-5.5 cursor-pointer place-items-center rounded-full border-0 p-0 text-label font-bold",
        value ? dotTone[value] : "bg-transparent shadow-[inset_0_0_0_1.5px_var(--fg-dim)]",
        skip && "shadow-[inset_0_0_0_1.5px_var(--warn)]",
        isCurrent &&
          "shadow-[0_0_0_2px_var(--chrome),0_0_0_4px_color-mix(in_srgb,var(--accent)_75%,white)]",
      )}
    >
      {glyph === "check" ? (
        <Icon name="check" size="xs" />
      ) : glyph === "cross" ? (
        <Icon name="close" size="xs" />
      ) : glyph === "question" ? (
        "?"
      ) : null}
    </button>
  );
});

export function ObjectDots({
  regions,
  cells,
  current,
  answer,
  skipped,
  lead = null,
  onJump,
}: DotsProps) {
  const { t } = useLingui();
  const cellsDone = cells.filter((cell) => answer(cell.object)).length;
  const onCell = cells.some((cell) => cell.object === current);
  const skippedSet = new Set(skipped);
  const latestJump = useRef(onJump);
  latestJump.current = onJump;
  const jump = useCallback((object: string) => latestJump.current(object), []);
  return (
    <fieldset
      aria-label={t`Objects`}
      className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0"
    >
      {regions.map((region) => {
        const value = answer(region.object)?.value;
        return (
          <RegionDot
            key={region.object}
            region={region}
            value={value}
            skip={skippedSet.has(region.object) && !value}
            isLead={region.object === lead}
            isCurrent={region.object === current}
            onJump={jump}
          />
        );
      })}
      {cells.length ? (
        <button
          type="button"
          onClick={() => onJump("cells")}
          aria-pressed={Boolean(onCell)}
          title={t`Cells in the sample, ${cellsDone} of ${cells.length} decided. Opens the first open cell`}
          className={cn(
            "inline-flex h-5.5 cursor-pointer items-center gap-1.5 rounded-full border-0 bg-chrome-2 px-2.5 text-caption text-fg-dim",
            onCell && "shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--accent)_75%,white)]",
          )}
        >
          <Trans>Cells</Trans>
          <b className="font-mono font-semibold text-fg">
            <Trans>
              {cellsDone} of {cells.length}
            </Trans>
          </b>
        </button>
      ) : null}
      {lead ? (
        <span data-slot="lead-area" className="text-caption text-fg-dim">
          <Trans>
            <b className="font-mono font-semibold text-fg">{lead}</b> sets the category
          </Trans>
        </span>
      ) : null}
    </fieldset>
  );
}

type NoteEditorProps = {
  object: string;
  reasons: string[];
  chosen: string[];
  text: string;
  offReason: string | undefined;
  meId?: string | undefined;
  blindReviewers?: string[];
  onReason: (reason: string) => void;
  onText: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
};

const pickerKeys = ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"];

export function NoteEditor({
  object,
  reasons,
  chosen,
  text,
  offReason,
  meId,
  blindReviewers = [],
  onReason,
  onText,
  onSave,
  onCancel,
}: NoteEditorProps) {
  const { t } = useLingui();
  const members = useMentionable();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);
  const { picking, mentionNames } = useMentionPicking(text, onText, {
    meId,
    blindReviewers,
    members,
  });
  const over = tooLong({ reasons: chosen, text: toMentionTokens(text, members) });
  const saveable = !offReason && !over;
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (picking && pickerKeys.includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      picking.onPickerKey(event.key as PickerKey);
      return;
    }
    const action = noteKeyAction(event.key, event.shiftKey, event.nativeEvent.isComposing, false);
    if (action === "none") return;
    event.preventDefault();
    event.stopPropagation();
    if (action === "cancel") onCancel();
    else if (saveable) onSave();
  };
  return (
    <Zone data-slot="note-editor" className="gap-2.5 p-2.5">
      {reasons.length ? (
        <fieldset
          aria-label={t`Quick reasons, optional`}
          className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0"
        >
          {reasons.map((reason) => (
            <FilterChip
              key={reason}
              pressed={chosen.includes(reason)}
              onPressedChange={() => onReason(reason)}
            >
              {reason}
            </FilterChip>
          ))}
        </fieldset>
      ) : null}
      <div className="relative grid">
        <MentionField
          ref={field}
          rows={2}
          value={text}
          mentionNames={mentionNames}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={onKey}
          placeholder={t`Add a note, type @ to mention someone`}
          aria-label={t`Note on your decision for ${object}`}
          className="min-h-13.5 w-full resize-y rounded-ctl border-accent bg-surf-field text-fg outline-none placeholder:text-fg-faint focus-visible:shadow-[0_0_0_3px_var(--accent-soft)]"
        />
        {picking?.picker}
      </div>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-caption text-fg-dim">
          {over ? t`Up to ${noteLimit} characters` : t`Optional`}
        </span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          <Trans>Cancel</Trans> <Keycap action="esc" keys="Esc" size="sm" />
        </Button>
        <Button variant="primary" size="sm" disabled={!saveable} title={offReason} onClick={onSave}>
          <Trans>Save</Trans> <Keycap keys="↵" size="sm" />
        </Button>
      </div>
    </Zone>
  );
}

type SavedNoteProps = {
  answer: Answer;
  label: string;
  author: PersonInfo | undefined;
  onEdit?: () => void;
};

export function SavedNote({ answer, label, author, onEdit }: SavedNoteProps) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2">
        {author ? <Person person={author} size={20} /> : null}
        <span className="flex-1 text-right text-body-sm text-fg-dim">
          <Trans>Note on decision: {label}</Trans>
        </span>
        {onEdit ? (
          <Button variant="ghost" size="xs" onClick={onEdit}>
            <Trans>Edit</Trans>
          </Button>
        ) : null}
      </div>
      {answer.reasons.length ? (
        <span className="text-caption text-fg-dim">{answer.reasons.join(", ")}</span>
      ) : null}
      {answer.note ? (
        <q className="border-l-2 border-line-strong pl-2.5 text-body-sm leading-[1.45] text-fg">
          <MentionText text={answer.note} />
        </q>
      ) : null}
    </div>
  );
}

export type LockLine = { icon: IconName; text: string; tone: "warn" | "lock" } | null;

type ObjectCardProps = {
  position: number;
  total: number;
  object: ReviewObject;
  dots: ReactNode;
  text: CardText;
  style: ReviewStyle;
  classes: ProjectClass[];
  answer: Answer | undefined;
  pending: Count | null;
  lockLine: LockLine;
  disabled: boolean;
  answersElsewhere?: boolean;
  readOnly?: boolean;
  disagreeOpen: boolean;
  editing?: boolean;
  note: ReactNode;
  coach?: ReactNode;
  history?: ReactNode;
  areaCall?: { value: AreaCall | null; role: string; onCall: (call: AreaCall) => void } | undefined;
  onAnswer: (raw: string) => void;
  onReason: (reason: string) => void;
  onBackToAnswers: () => void;
  onFix: (what: string) => void;
  fixes?: readonly ("shape" | "outline" | "type")[];
  typePicker?: ReactNode;
  fixRow?: ReactNode;
  redrawPoints: number | null;
  onFinishRedraw: () => void;
  onCancelRedraw: () => void;
  drawingMissed?: boolean;
  onAddMissed?: (() => void) | undefined;
  addingMissed?: boolean;
};

export function ObjectCard({
  position,
  total,
  object,
  dots,
  text,
  style,
  classes,
  answer,
  pending,
  lockLine,
  disabled,
  answersElsewhere = false,
  readOnly = false,
  disagreeOpen,
  note,
  coach,
  history,
  areaCall,
  onAnswer,
  onReason,
  onBackToAnswers,
  onFix,
  fixes = ["outline", "type"],
  typePicker,
  fixRow,
  redrawPoints,
  onFinishRedraw,
  onCancelRedraw,
  drawingMissed = false,
  onAddMissed,
  addingMissed = false,
  editing = false,
}: ObjectCardProps) {
  const { t } = useLingui();
  const [changingFor, setChangingFor] = useState<string | null>(null);
  const head = (
    <div className="flex items-center justify-between gap-3">
      <span className="text-body text-fg-dim">
        <Trans>
          Object <b className="font-semibold text-fg">{position}</b> of {total} on this slide
        </Trans>
      </span>
      <ObjectIdTag size="lg">{shownCode(object)}</ObjectIdTag>
    </div>
  );
  if (redrawPoints !== null) {
    return (
      <div className="grid gap-5" data-testid={drawingMissed ? "missed-panel" : "redraw-panel"}>
        {head}
        {dots}
        <div className="grid gap-1.5">
          <h2 className="m-0 text-title font-semibold leading-snug text-fg">
            {drawingMissed ? (
              <MissedHeading object={object} />
            ) : (
              <Trans>Draw the new outline of {object.object}</Trans>
            )}
          </h2>
          <p className="m-0 text-body text-fg-dim">
            {drawingMissed ? (
              <Trans>
                Click around it. Click the first point or press Finish to close it. It is saved as
                your own object, marked with a plus.
              </Trans>
            ) : (
              <Trans>
                Click around it. Click the first point or press Finish to close it. The AI result
                stays as it was.
              </Trans>
            )}
          </p>
          <small className="text-body-sm text-fg-dim" aria-live="polite">
            {plural(redrawPoints, { one: "# point", other: "# points" })}
          </small>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={redrawPoints < 3} onClick={onFinishRedraw}>
            <Icon name="check" />
            <Trans>Finish outline</Trans>
          </Button>
          <Button onClick={onCancelRedraw}>
            <Trans>Cancel</Trans>
          </Button>
        </div>
      </div>
    );
  }
  const changeKey = `${object.object}:${answer?.raw ?? ""}`;
  const changing = changingFor === changeKey;
  const where = (
    <CardPart part="where">
      {head}
      {dots}
    </CardPart>
  );
  const claimLine = text.above !== null ? "above" : style.kind === "agree" ? "question" : null;
  if (disagreeOpen) {
    const options = disagreeOptions(object.kind, object.class_name, classes);
    const boundary = options.find((option) => option.code === "boundary_off")?.label;
    const boundaryOff = boundary !== undefined && (answer?.reasons.includes(boundary) ?? false);
    const adjustable = boundaryOff && !readOnly && !editing;
    const outlineFix = fixes.includes("shape") ? "shape" : "outline";
    return (
      <div className="grid gap-4">
        {where}
        <CardPart part="decision" label={t`Your decision`}>
          {claimLine ? (
            <div className="grid gap-1.5" data-testid="disagree-claim">
              <p className="m-0 text-lead text-fg">
                <CardLine text={text} line={claimLine} classes={classes} />
              </p>
              <ConfidenceByColour chip={text.chip} />
            </div>
          ) : null}
          <DecisionRow
            value="disagree"
            label={answer ? answerLabel(style, answer, classes) : countWord.disagree}
            detail={
              object.drawn ? (
                <Trans>You disagree with the drawn outline {shownCode(object)}</Trans>
              ) : (
                <Trans>You disagree with the AI on {object.object}</Trans>
              )
            }
            onChange={() => {
              setChangingFor(changeKey);
              onBackToAnswers();
            }}
          />
        </CardPart>
        <CardPart part="why" label={t`Why`}>
          <fieldset
            aria-label={t`What is wrong`}
            className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
          >
            {options.map(({ label: reason }) => (
              <FilterChip
                key={reason}
                pressed={answer?.reasons.includes(reason) ?? false}
                onPressedChange={() => onReason(reason)}
                className="h-8 px-3 text-body-sm"
              >
                {reason}
              </FilterChip>
            ))}
          </fieldset>
          {adjustable ? (
            <Button className="w-fit" onClick={() => onFix(outlineFix)}>
              <Icon name="poly" />
              <Trans>Adjust the outline</Trans>
            </Button>
          ) : null}
          {note}
        </CardPart>
        {readOnly || editing ? null : (
          <CardPart part="fix" label={t`Fix it yourself, optional`}>
            {typePicker ?? (
              <div className="flex flex-wrap items-center gap-2">
                {adjustable ? null : fixes.includes("shape") ? (
                  <Button onClick={() => onFix("shape")}>
                    <Icon name="poly" />
                    <Trans>Edit shape</Trans>
                  </Button>
                ) : (
                  <Button onClick={() => onFix("outline")}>
                    <Icon name="pen" />
                    <Trans>Redraw the outline</Trans>
                  </Button>
                )}
                {fixes.includes("type") ? (
                  <Button onClick={() => onFix("type")}>
                    <Icon name="pen" />
                    <Trans>Change the type</Trans>
                  </Button>
                ) : null}
              </div>
            )}
          </CardPart>
        )}
      </div>
    );
  }
  const shown = pending ?? answer?.value;
  const selected = pending ? (pending === "unsure" ? "unsure" : undefined) : answer?.raw;
  const canChange = !readOnly && !answersElsewhere && !disabled;
  const rowShown = shown !== undefined && !areaCall && !(changing && canChange);
  const addMissed =
    readOnly || onAddMissed === undefined ? null : (
      <Button
        className="w-fit"
        variant={addingMissed ? "selected" : "secondary"}
        aria-pressed={addingMissed}
        disabled={disabled}
        onClick={onAddMissed}
      >
        <Icon name="poly" />
        <AddMissedLabel object={object} />
      </Button>
    );
  return (
    <div className="grid gap-4">
      {where}
      <CardPart part="decision" label={t`Your decision`}>
        <div className="grid gap-1.5">
          {text.hiddenNote ? (
            <small className="inline-flex items-center gap-2 text-body-sm font-semibold text-fg-dim">
              <Icon name="eye-off" />
              {text.hiddenNote}
            </small>
          ) : null}
          {text.above ? (
            <>
              <small className="text-body-sm font-semibold text-fg-dim">
                {object.drawn ? <Trans>Drawn outline</Trans> : <Trans>AI says</Trans>}
              </small>
              <p className="m-0 text-lead text-fg">
                <CardLine text={text} line="above" classes={classes} />
              </p>
            </>
          ) : null}
          <ConfidenceByColour chip={text.chip} />
          <h2 className="m-0 text-title font-semibold leading-snug text-fg">
            <CardLine text={text} line="question" classes={classes} />
          </h2>
          {text.context ? <p className="m-0 text-body text-fg-dim">{text.context}</p> : null}
        </div>
        {areaCall ? (
          <div className="grid gap-2">
            <small className="text-body-sm font-semibold text-fg-dim">{areaCall.role}</small>
            <AreaCallButtons
              area={object.object}
              value={areaCall.value}
              onCall={areaCall.onCall}
              disabled={disabled}
            />
          </div>
        ) : rowShown ? (
          <DecisionRow
            value={shown}
            label={
              pending || answer === undefined
                ? countWord[shown]
                : answerLabel(style, answer, classes)
            }
            onChange={canChange ? () => setChangingFor(changeKey) : undefined}
          />
        ) : answersElsewhere ? null : (
          <div
            className={cn(
              changing &&
                "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2",
            )}
          >
            <DecisionButtons
              decisionStyle={style.kind}
              value={selected}
              onValueChange={onAnswer}
              classes={classes}
              aiClass={object.class_name}
              range={{ agreeFrom: style.agreeFrom, disagreeTo: style.disagreeTo }}
              disabled={disabled}
              label={t`Your answer on ${object.object}`}
            />
          </div>
        )}
        {pending ? (
          <InlineError tone="warn" icon="clock" role="status">
            <Trans>Not saved yet. It saves when the connection is back.</Trans>
          </InlineError>
        ) : lockLine ? (
          <InlineError tone="warn" icon={lockLine.icon} role="status">
            {lockLine.text}
          </InlineError>
        ) : null}
        {coach}
      </CardPart>
      {shown && note ? (
        <CardPart part="why" label={answer?.note || answer?.reasons.length ? t`Why` : undefined}>
          {note}
        </CardPart>
      ) : null}
      {fixRow || addMissed ? (
        <CardPart part="fix" label={t`Fix it yourself, optional`}>
          {fixRow}
          {addMissed}
        </CardPart>
      ) : null}
      {history}
    </div>
  );
}

export function CardPart({
  part,
  label,
  className,
  children,
}: {
  part: string;
  label?: string | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      data-part={part}
      aria-label={label}
      className={cn("grid gap-3 border-t border-line pt-4 first:border-t-0 first:pt-0", className)}
    >
      {label ? <span className="text-caption font-semibold text-fg-dim">{label}</span> : null}
      {children}
    </section>
  );
}

function DecisionRow({
  value,
  label,
  detail,
  onChange,
}: {
  value: Count;
  label: string;
  detail?: ReactNode;
  onChange?: (() => void) | undefined;
}) {
  const glyph = dotGlyphOf(value);
  return (
    <div
      data-testid="decision-row"
      data-decision={value}
      className="flex items-center gap-3 rounded-ctl border border-line bg-surf-section py-2 pr-2 pl-3"
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-6 shrink-0 place-items-center rounded-full text-label font-bold",
          dotTone[value],
        )}
      >
        {glyph === "check" ? (
          <Icon name="check" size="xs" />
        ) : glyph === "cross" ? (
          <Icon name="close" size="xs" />
        ) : (
          "?"
        )}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <b className="text-body font-semibold text-fg">{label}</b>
        {detail ? <span className="text-body-sm text-fg-dim">{detail}</span> : null}
      </span>
      {onChange ? (
        <Button variant="ghost" size="sm" onClick={onChange}>
          <Trans>Change</Trans>
        </Button>
      ) : null}
    </div>
  );
}

function AddMissedLabel({ object }: { object: ReviewObject }) {
  if (object.kind === "cell") {
    return object.drawn ? (
      <Trans>Add a cell the outlines missed</Trans>
    ) : (
      <Trans>Add a cell the AI missed</Trans>
    );
  }
  return object.drawn ? (
    <Trans>Add a region the outlines missed</Trans>
  ) : (
    <Trans>Add a region the AI missed</Trans>
  );
}

function MissedHeading({ object }: { object: ReviewObject }) {
  if (object.kind === "cell") {
    return object.drawn ? (
      <Trans>Draw the cell the outlines missed</Trans>
    ) : (
      <Trans>Draw the cell the AI missed</Trans>
    );
  }
  return object.drawn ? (
    <Trans>Draw the region the outlines missed</Trans>
  ) : (
    <Trans>Draw the region the AI missed</Trans>
  );
}

export function noteReasonsFor(
  object: ReviewObject,
  value: Count | undefined,
  classes: ProjectClass[],
) {
  if (value === "disagree") {
    return disagreeOptions(object.kind, object.class_name, classes).map((option) => option.label);
  }
  if (value === "unsure") return unsureReasons;
  return [];
}

export function answerLabel(style: ReviewStyle, answer: Answer, classes: ProjectClass[]) {
  return style.kind === "agree" ? countWord[answer.value] : rawLabel(style, answer.raw, classes);
}
