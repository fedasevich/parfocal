import { Trans, useLingui } from "@lingui/react/macro";
import {
  getGetMySettingLayersQueryKey,
  getListStudyTemplatesQueryKey,
  type LabSettings,
  type StudyTemplateSummary,
  useGetMySettingLayers,
  useListStudyTemplates,
  useRestoreStudyTemplate,
  useRetireStudyTemplate,
  useSetWorkspaceSettings,
} from "@parfocal/api-client";
import { NameCell } from "@parfocal/ui/components/admin";
import { Button } from "@parfocal/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@parfocal/ui/components/dropdown-menu";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { Icon } from "@parfocal/ui/components/icon";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { RadioGroup, RadioGroupItem } from "@parfocal/ui/components/radio-group";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { SkeletonTableRows } from "@parfocal/ui/components/skeleton-layouts";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { TableCard } from "@parfocal/ui/components/table-card";
import { CategoryTag, StatusTag } from "@parfocal/ui/components/tag";
import { blockCopy } from "@parfocal/ui/lib/report-editor-model";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LazySavedTemplatePdf, preloadPdfOverlay } from "../evaluation/pdf-overlay-lazy.tsx";
import { okData } from "../placeholder.tsx";
import { InfoLine, type Notify } from "./common.tsx";
import {
  keyedBlocks,
  kindLabel,
  nameProblem,
  presetsText,
  problemTitle,
  type StudyKind,
  studyKinds,
  type TemplateDraft,
} from "./template-model.ts";
import { TemplateOffers } from "./template-offers.tsx";

export { blockCopy, type TemplateDraft };

const emptyLab: LabSettings = { values: {}, locked: [] };

function PdfDialog({
  template,
  onClose,
}: {
  template: StudyTemplateSummary | null;
  onClose: () => void;
}) {
  if (template === null) return null;
  return <LazySavedTemplatePdf key={template.id} templateId={template.id} onClose={onClose} />;
}

export function TemplatesSection({
  notify,
  creating,
  setCreating,
  onOpen,
}: {
  notify: Notify;
  creating: boolean;
  setCreating: (open: boolean) => void;
  onOpen: (template: StudyTemplateSummary | TemplateDraft) => void;
}) {
  const { t } = useLingui();

  const templateList = okData(useListStudyTemplates().data);
  const templates = templateList ?? [];
  const lab = okData(useGetMySettingLayers().data)?.lab ?? emptyLab;
  const queryClient = useQueryClient();
  const retire = useRetireStudyTemplate();
  const restore = useRestoreStudyTemplate();
  const setting = useSetWorkspaceSettings();
  const [preview, setPreview] = useState<StudyTemplateSummary | null>(null);
  const stored = lab.values.default_study_template;
  const defaultId = typeof stored === "string" ? stored : null;
  const builtIn = templates.filter((template) => template.built_in !== null).length;
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: getListStudyTemplatesQueryKey() });
  const retireOrRestore = (template: StudyTemplateSummary) => {
    const off = template.retired_at !== null;
    if (!off && defaultId === template.id) {
      notify(t`${template.name} is the default for new projects. Pick another default first.`);
      return;
    }
    const run = off ? restore : retire;
    run.mutate(
      { templateId: template.id },
      {
        onError: () => notify(t`That did not work. Try again.`),
        onSuccess: (response) => {
          if (response.status >= 300) {
            notify(problemTitle(response.data));
            return;
          }
          void refresh();
          notify(
            off
              ? t`${template.name} is back`
              : t`${template.name} is retired. New tasks can't pick it, tasks that use it keep it.`,
            () => {
              (off ? retire : restore).mutate(
                { templateId: template.id },
                {
                  onSuccess: (undone) => {
                    if (undone.status >= 300) {
                      notify(problemTitle(undone.data));
                      return;
                    }
                    void refresh();
                  },
                  onError: () => notify(t`That did not work. Try again.`),
                },
              );
            },
          );
        },
      },
    );
  };
  const makeDefault = (template: StudyTemplateSummary) => {
    const was = defaultId;
    const apply = (value: string | null, said?: string, undo?: () => void) =>
      setting.mutate(
        { data: { values: { default_study_template: value }, locked: lab.locked } },
        {
          onSuccess: (response) => {
            if (response.status >= 300) {
              notify(problemTitle(response.data));
              return;
            }
            void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() });
            if (said) notify(said, undo);
          },
        },
      );
    apply(template.id, t`${template.name} is now the default for new projects`, () => apply(was));
  };
  return (
    <>
      <TemplateOffers notify={notify} />
      <TableCard
        title={t`Study templates`}
        sub={t`A template lays out the evaluation report as blocks on pages and fills in what a new review task checks, its opinion form and how it runs. Researchers pick one when they create a task, and can still arrange one task's report on its own.`}
        end={
          <span className="text-body-sm text-fg-dim">
            <Trans>
              {builtIn} come with Parfocal, {templates.length - builtIn} made here
            </Trans>
          </span>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Trans>Template</Trans>
              </TableHead>
              <TableHead>
                <Trans>Report blocks, in order</Trans>
              </TableHead>
              <TableHead>
                <Trans>Fills in for a new task</Trans>
              </TableHead>
              <TableHead className="text-right">
                <Trans>Tasks</Trans>
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {templateList === undefined ? (
              <SkeletonTableRows label={t`Loading templates`} rows={4} columns={5} />
            ) : null}
            {templates.map((template) => {
              const off = template.retired_at !== null;
              const own = template.built_in === null;
              return (
                <TableRow
                  key={template.id}
                  className={off ? "[&>td]:text-fg-faint [&_b]:text-fg-faint" : ""}
                >
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <NameCell
                        lead={<Icon name="file" />}
                        title={template.name}
                        version={`v${template.version}`}
                        sub={`${kindLabel(template.study_kind)} · ${own ? "made here" : t`comes with Parfocal`}`}
                      />
                      {defaultId === template.id ? (
                        <StatusTag tone="accent">
                          <Trans>Default</Trans>
                        </StatusTag>
                      ) : null}
                      {off ? (
                        <StatusTag>
                          <Trans>Retired</Trans>
                        </StatusTag>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      {keyedBlocks(template.blocks).map(({ block, key }) => (
                        <CategoryTag key={key} title={blockCopy[block.kind].shows}>
                          {block.title}
                        </CategoryTag>
                      ))}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-55 whitespace-normal text-fg-dim">
                    {presetsText(template)}
                  </TableCell>
                  <TableCell className="text-right font-mono">{template.task_count}</TableCell>
                  <TableCell>
                    <span className="flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={t`Preview ${template.name}`}
                        onClick={() => setPreview(template)}
                        onPointerEnter={preloadPdfOverlay}
                        onFocus={preloadPdfOverlay}
                      >
                        <Icon name="eye" />
                        <Trans>Preview</Trans>
                      </Button>
                      <Button
                        size="sm"
                        aria-label={`${own ? t`Edit` : t`Duplicate`} ${template.name}`}
                        onClick={() => onOpen(template)}
                      >
                        {own ? t`Edit` : t`Duplicate`}
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <IconButton
                              icon="more"
                              size="sm"
                              label={t`More for ${template.name}`}
                            />
                          }
                        />
                        <DropdownMenuContent align="end" className="w-56">
                          <DropdownMenuItem
                            disabled={off || defaultId === template.id}
                            onClick={() => makeDefault(template)}
                          >
                            <Trans>Use for new projects</Trans>
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => retireOrRestore(template)}>
                            {off ? t`Restore` : t`Retire`}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
            {templateList !== undefined && templates.length === 0 ? (
              <TableEmpty
                colSpan={5}
                data-testid="templates-empty"
                title={t`No study templates`}
                action={
                  <Button variant="primary" onClick={() => setCreating(true)}>
                    <Icon name="plus" />
                    <Trans>New template</Trans>
                  </Button>
                }
              >
                <Trans>
                  A template lays out the evaluation report and fills in what a new review task
                  checks.
                </Trans>
              </TableEmpty>
            ) : null}
          </TableBody>
        </Table>
      </TableCard>
      <InfoLine>
        <Trans>
          Templates that come with Parfocal stay as they are. Duplicate one to change it. A task
          keeps the version it was created with, and a signed report keeps its layout.
        </Trans>
      </InfoLine>
      <PdfDialog template={preview} onClose={() => setPreview(null)} />
      <NewTemplateModal
        open={creating}
        templates={templates}
        onClose={() => setCreating(false)}
        onCreate={(draft) => {
          setCreating(false);
          onOpen(draft);
          notify(
            draft.from === null
              ? t`An empty template. Drag blocks onto the page.`
              : t`A copy to change. Name, paper and format are on the right.`,
          );
        }}
      />
    </>
  );
}

function NewTemplateModal({
  open,
  templates,
  onClose,
  onCreate,
}: {
  open: boolean;
  templates: StudyTemplateSummary[];
  onClose: () => void;
  onCreate: (draft: TemplateDraft) => void;
}) {
  const { t } = useLingui();

  const [name, setName] = useState("");
  const [kind, setKind] = useState<StudyKind>("regions-and-cells");
  const [from, setFrom] = useState<"blank" | "tpl">("blank");
  const [base, setBase] = useState("");
  const [paper, setPaper] = useState<TemplateDraft["paper"]>("a4");
  const [tried, setTried] = useState(false);
  const trimmed = name.trim();
  const error = nameProblem(name, templates);
  const basis = base || templates[0]?.id || "";
  const reset = () => {
    setName("");
    setFrom("blank");
    setTried(false);
  };
  return (
    <SmallModal
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
      title={t`New study template`}
      width={560}
      hint={t`Opens in the editor.`}
      primaryLabel={t`Create and open`}
      blockers={tried && error ? [{ id: "name", text: error, goTo: t`Go to the name` }] : []}
      blockersTitle={t`Before you can create it`}
      onPrimary={() => {
        setTried(true);
        if (error) return;
        onCreate({ name: trimmed, kind, from: from === "blank" ? null : basis || null, paper });
        reset();
      }}
    >
      <FormField
        label={t`Name`}
        help={t`Researchers see it when they create a review task.`}
        error={tried ? error : undefined}
      >
        <TextFieldInput
          placeholder={t`For example, Lymph node detection`}
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      <div className="grid gap-1.5">
        <span className="text-body-sm font-semibold">
          <Trans>Kind of study</Trans>
        </span>
        <Select value={kind} onValueChange={(value) => setKind(value as StudyKind)}>
          <SelectTrigger aria-label={t`Kind of study`} className="w-full">
            <SelectValue>{kindLabel(kind)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {studyKinds.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <span id="template-from" className="text-body-sm font-semibold">
          <Trans>Start from</Trans>
        </span>
        <RadioGroup
          aria-labelledby="template-from"
          value={from}
          onValueChange={(value) => setFrom(value as "blank" | "tpl")}
          className="grid gap-2"
        >
          {[
            ["blank", t`An empty page`, t`Only the header and footer. You add the blocks.`],
            ["tpl", "A template", t`A copy of one from the library, to change.`],
          ].map(([value, label, detail]) => (
            <label key={value} className="flex cursor-pointer items-start gap-2.5 text-body-sm">
              <RadioGroupItem value={String(value)} className="mt-0.5" />
              <span>
                <b className="block font-medium">{label}</b>
                <small className="text-caption text-fg-dim">{detail}</small>
              </span>
            </label>
          ))}
        </RadioGroup>
        {from === "tpl" ? (
          <Select value={basis} onValueChange={(value) => setBase(String(value))}>
            <SelectTrigger aria-label={t`Template to copy`} className="w-full">
              <SelectValue>
                {templates.find((item) => item.id === basis)?.name ?? "Pick a template"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {templates.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name} v{item.version} · {item.blocks.length} blocks
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>
      <div className="grid gap-1.5">
        <span id="template-paper" className="text-body-sm font-semibold">
          <Trans>Paper</Trans>
        </span>
        <SegmentedControl
          aria-labelledby="template-paper"
          value={paper}
          onValueChange={(value) => setPaper(value as TemplateDraft["paper"])}
          options={[
            { value: "a4", label: "A4" },
            { value: "letter", label: "US Letter" },
          ]}
        />
      </div>
    </SmallModal>
  );
}
