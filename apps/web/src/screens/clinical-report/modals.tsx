import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Input } from "@parfocal/ui/components/input";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { TokenField } from "@parfocal/ui/components/token-field";
import { useState } from "react";
import { FieldNote } from "../new-task/parts.tsx";
import { closeOn, fieldId, type SignDone, useSignature } from "../small-modals.tsx";
import { type Dep, mmText, parseNumber, type ReportData } from "./model.ts";
import { KvList } from "./parts.tsx";

type DepositDraft = {
  source: "object" | "hand";
  object: string | null;
  size: string;
  unit: "mm" | "um" | null;
  slide: string | null;
  note: string;
};

export function depositErrors(draft: DepositDraft) {
  const errors: Record<string, string> = {};
  if (draft.source === "object") {
    if (!draft.object) errors["obj"] = t`Pick an object, or measure the deposit by hand.`;
    return errors;
  }
  const number = parseNumber(draft.size);
  const mm = number === null ? null : draft.unit === "um" ? number / 1000 : number;
  if (!draft.size.trim()) errors["mm"] = t`Enter the size.`;
  else if (number === null || number <= 0) errors["mm"] = t`Use a number above 0, for example 1.5.`;
  else if (draft.unit && mm !== null && mm > 100) errors["mm"] = t`Use a size up to 100 mm.`;
  else if (draft.unit && mm !== null && mm < 0.01) errors["mm"] = t`Use a size of at least 10 µm.`;
  if (!draft.unit) errors["unit"] = t`Pick mm or µm.`;
  if (!draft.slide) errors["slide"] = t`Pick the slide you measured on.`;
  return errors;
}

export function DepositModal({
  data,
  caseLabel,
  deposits,
  hand,
  onClose,
  onAdd,
}: {
  data: ReportData;
  caseLabel: string;
  deposits: Dep[];
  hand: boolean;
  onClose: () => void;
  onAdd: (deposit: Omit<Dep, "id">) => void;
}) {
  const { t } = useLingui();

  const [draft, setDraft] = useState<DepositDraft>(
    hand
      ? { source: "hand", object: null, size: "0", unit: null, slide: null, note: "" }
      : { source: "object", object: null, size: "", unit: null, slide: null, note: "" },
  );
  const [tried, setTried] = useState(hand);
  const errors = depositErrors(draft);
  const shown = tried ? errors : {};
  const objects = data.objects.map((object) => {
    const slide = data.slides.find((candidate) => candidate.key === object.slide);
    const used = deposits.some(
      (deposit) => deposit.slide === object.slide && deposit.objectId === object.object_id,
    );
    return {
      key: `${object.slide}:${object.object_id}`,
      object,
      item: {
        id: `${object.slide}:${object.object_id}`,
        name: `${object.object_id} on ${slide?.label ?? object.slide}`,
        sub: t`Node ${slide?.node ?? 1} · ${mmText(object.size_mm)}, ${object.measured_by === "you" ? t`measured by you` : "AI outline"}`,
        find: `${object.object_id} ${object.slide} ${slide?.label ?? ""} ${slide?.short ?? ""}`,
        ...(used
          ? { dim: t`Already listed` }
          : object.state === "disagree"
            ? { dim: t`Marked not tumor by you` }
            : {}),
      },
    };
  });
  const picked = objects.find((entry) => entry.key === draft.object)?.object;
  const set = (patch: Partial<DepositDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const submit = () => {
    setTried(true);
    if (Object.keys(errors).length) {
      const first = Object.keys(errors)[0] ?? "";
      document.getElementById(fieldId(`dep-${first}`))?.focus();
      return;
    }
    if (draft.source === "object" && picked) {
      onAdd({
        slide: picked.slide,
        objectId: picked.object_id,
        size: String(+picked.size_mm.toFixed(picked.size_mm < 1 ? 2 : 1)),
        note: draft.note.trim(),
      });
      return;
    }
    const number = parseNumber(draft.size) ?? 0;
    const mm = draft.unit === "um" ? number / 1000 : number;
    onAdd({
      slide: draft.slide ?? "",
      objectId: null,
      size: String(+mm.toFixed(mm < 1 ? 2 : 1)),
      note: draft.note.trim(),
    });
  };
  return (
    <SmallModal
      open
      onOpenChange={closeOn(onClose)}
      width={560}
      title={t`Add a deposit`}
      subtitle={
        <>
          <span className="font-mono">{caseLabel}</span> ·{" "}
          <Trans>{deposits.length} listed. The largest sets the category.</Trans>
        </>
      }
      hint={
        draft.source === "object"
          ? t`The size comes from the object.`
          : t`Sizes in µm are kept in mm.`
      }
      primaryLabel={t`Add the deposit`}
      onPrimary={submit}
    >
      <div className="grid gap-1.5">
        <span id="dep-source-label" className="text-body-sm font-semibold">
          <Trans>Where it comes from</Trans>
        </span>
        <SegmentedControl
          aria-labelledby="dep-source-label"
          value={draft.source}
          onValueChange={(next) => set({ source: next as DepositDraft["source"] })}
          options={[
            { value: "object", label: t`An object on a slide` },
            { value: "hand", label: t`Measured by hand` },
          ]}
        />
      </div>
      {draft.source === "object" ? (
        <div className="grid gap-1.5">
          <span id="dep-obj-label" className="text-body-sm font-semibold">
            <Trans>Object</Trans>
          </span>
          <TokenField
            id={fieldId("dep-obj")}
            aria-labelledby="dep-obj-label"
            label={t`Object`}
            single
            defaultOpen={!hand}
            placeholder={t`Type an object ID or a slide`}
            items={objects.map((entry) => entry.item)}
            picked={draft.object ? [draft.object] : []}
            invalid={Boolean(shown["obj"])}
            onPickedChange={(ids) => set({ object: ids[0] ?? null })}
          />
          <FieldNote
            error={shown["obj"]}
            help={
              picked
                ? t`${mmText(picked.size_mm)}, ${picked.measured_by === "you" ? t`measured by you` : t`from the AI outline`}. You can change the size in the list.`
                : t`Type an object ID or a slide, for example T4 or A2.`
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-[auto_1fr] items-start gap-4">
            <div className="grid gap-1.5">
              <label htmlFor={fieldId("dep-mm")} className="text-body-sm font-semibold">
                <Trans>Size</Trans>
              </label>
              <Input
                id={fieldId("dep-mm")}
                inputMode="decimal"
                className="w-24 font-mono"
                aria-invalid={shown["mm"] ? true : undefined}
                value={draft.size}
                onChange={(event) => set({ size: event.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <span id="dep-unit-label" className="text-body-sm font-semibold">
                <Trans>Unit</Trans>
              </span>
              <SegmentedControl
                id={fieldId("dep-unit")}
                aria-labelledby="dep-unit-label"
                value={draft.unit ?? ""}
                onValueChange={(next) => set({ unit: next as DepositDraft["unit"] })}
                options={[
                  { value: "mm", label: "mm" },
                  { value: "um", label: "µm" },
                ]}
              />
            </div>
          </div>
          {shown["mm"] || shown["unit"] ? (
            <div className="-mt-3 grid gap-1">
              <FieldNote error={shown["mm"]} />
              <FieldNote error={shown["unit"]} />
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <span id="dep-slide-label" className="text-body-sm font-semibold">
              <Trans>Slide</Trans>
            </span>
            <Select value={draft.slide} onValueChange={(next) => set({ slide: next })}>
              <SelectTrigger
                id={fieldId("dep-slide")}
                aria-labelledby="dep-slide-label"
                aria-invalid={shown["slide"] ? true : undefined}
                className="w-64"
              >
                <SelectValue>
                  {data.slides.find((slide) => slide.key === draft.slide)?.label ?? "Pick a slide"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {data.slides.map((slide) => (
                  <SelectItem key={slide.key} value={slide.key}>
                    {slide.label} · Node {slide.node}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldNote error={shown["slide"]} />
          </div>
        </>
      )}
      <div className="grid gap-1.5">
        <label htmlFor={fieldId("dep-note")} className="text-body-sm font-semibold">
          <Trans>
            Note <span className="font-normal text-fg-dim">optional</span>
          </Trans>
        </label>
        <Input
          id={fieldId("dep-note")}
          maxLength={120}
          placeholder={t`For example, subcapsular sinus`}
          value={draft.note}
          onChange={(event) => set({ note: event.target.value })}
        />
        <FieldNote count={`${draft.note.length} / 120`} />
      </div>
    </SmallModal>
  );
}

export function SignModal({
  title,
  subtitle,
  rows,
  email,
  failed,
  pending,
  onClose,
  onSign,
}: {
  title: string;
  subtitle: string;
  rows: { icon: "user" | "mail" | "file"; label: string; value: string }[];
  email: string;
  failed: boolean;
  pending: boolean;
  onClose: () => void;
  onSign: (method: "sso" | "password", done: SignDone) => void;
}) {
  const { t } = useLingui();

  const signature = useSignature({ failed, email, onSign });
  const busy = signature.busy || pending;
  return (
    <SmallModal
      open
      onOpenChange={closeOn(onClose)}
      title={title}
      subtitle={subtitle}
      hint={busy ? signature.busyHint : t`Signing locks this version.`}
      primaryLabel={signature.label}
      primaryBusy={busy}
      onPrimary={signature.run}
    >
      <SmallModalZone>
        <KvList rows={rows} />
      </SmallModalZone>
      {busy ? null : signature.zone}
    </SmallModal>
  );
}
