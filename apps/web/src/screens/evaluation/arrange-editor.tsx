import { Trans, useLingui } from "@lingui/react/macro";
import {
  type EvaluationReport,
  getGetTaskReportLayoutQueryKey,
  getListStudyTemplatesQueryKey,
  type StudyTemplateSummary,
  type TaskReportLayoutDraft,
  useCreateStudyTemplate,
  useGetMe,
  useGetTaskReportLayout,
  useListReviewTasks,
  useListStudyTemplates,
  useOfferStudyTemplate,
  useSetTaskReportLayout,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { FormField, TextFieldInput } from "@parfocal/ui/components/form-field";
import { ReportEditor } from "@parfocal/ui/components/report-editor";
import {
  defaultFormat,
  type EditorBlock,
  type FormatSettings,
  toApiBlocks,
  toEditorBlocks,
} from "@parfocal/ui/lib/report-editor-model";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { adminAccessOf } from "../admin/admin-access.ts";
import { emptyPresets, formatOf, problemTitle, templateBody } from "../admin/template-model.ts";
import { okData } from "../placeholder.tsx";

type Saved = { blocks: Record<string, unknown>[]; format: FormatSettings };

export function ArrangeEditor({
  taskId,
  report,
  notify,
  onSaved,
  onBack,
}: {
  taskId: string;
  report: EvaluationReport;
  notify: (message: string) => void;
  onSaved: (saved: Saved) => void;
  onBack: () => void;
}) {
  const layout = okData(useGetTaskReportLayout(taskId).data);
  if (!layout) return null;
  return (
    <ArrangeBody
      key={taskId}
      taskId={taskId}
      report={report}
      start={{
        blocks: toEditorBlocks(layout.blocks),
        format: formatOf({ format: layout.format } as StudyTemplateSummary),
      }}
      notify={notify}
      onSaved={onSaved}
      onBack={onBack}
    />
  );
}

function ArrangeBody({
  taskId,
  report,
  start,
  notify,
  onSaved,
  onBack,
}: {
  taskId: string;
  report: EvaluationReport;
  start: { blocks: EditorBlock[]; format: FormatSettings };
  notify: (message: string) => void;
  onSaved: (saved: Saved) => void;
  onBack: () => void;
}) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const library = okData(useListStudyTemplates().data) ?? [];
  const compareChoices = (okData(useListReviewTasks(report.project.id).data) ?? [])
    .filter((other) => other.id !== taskId)
    .map((other) => ({ value: other.id, label: `${other.code}, ${other.name}` }));
  const base = library.find((item) => item.id === report.template.id);
  const [blocks, setBlocks] = useState<EditorBlock[]>(start.blocks);
  const [format, setFormat] = useState<FormatSettings>(start.format);
  const [name, setName] = useState(t`${report.template.name} for ${report.task_code}`);
  const save = useSetTaskReportLayout();
  const create = useCreateStudyTemplate();
  const offer = useOfferStudyTemplate();
  const me = okData(useGetMe().data);
  const keepsLibrary = me !== undefined && adminAccessOf(me) === "granted";
  const saveForTask = () =>
    save.mutate(
      {
        taskId,
        data: {
          blocks: toApiBlocks(blocks) as unknown as TaskReportLayoutDraft["blocks"],
          format,
        },
      },
      {
        onSuccess: (response) => {
          if (response.status >= 300) {
            notify(problemTitle(response.data));
            return;
          }
          void queryClient.invalidateQueries({ queryKey: getGetTaskReportLayoutQueryKey(taskId) });
          notify(t`Arranged for this task. The template itself has not changed.`);
          onSaved({ blocks: toApiBlocks(blocks), format });
        },
      },
    );
  const asTemplate = () =>
    templateBody({
      name,
      kind: base?.study_kind ?? "other",
      blocks,
      format,
      presets: base?.presets ?? emptyPresets,
    });
  const saveAsTemplate = () =>
    create.mutate(
      { data: asTemplate() },
      {
        onSuccess: (response) => {
          if (response.status >= 300) {
            notify(problemTitle(response.data));
            return;
          }
          void queryClient.invalidateQueries({ queryKey: getListStudyTemplatesQueryKey() });
          notify(t`Offered to the library as ${name.trim() || t`Untitled template`}`);
        },
      },
    );
  const offerToAdmin = () =>
    offer.mutate(
      { data: asTemplate() },
      {
        onSuccess: (response) => {
          if (response.status >= 300) {
            notify(problemTitle(response.data));
            return;
          }
          notify(
            t`Offered ${name.trim() || t`Untitled template`} to the admins. They accept it into the library.`,
          );
        },
      },
    );
  const reset = () => {
    setBlocks(toEditorBlocks(report.template.blocks));
    setFormat({ ...defaultFormat, ...(report.template.format as Partial<FormatSettings>) });
  };
  return (
    <ReportEditor
      name={t`${report.task_code} evaluation report`}
      blocks={blocks}
      onBlocksChange={setBlocks}
      format={format}
      onFormatChange={setFormat}
      compareChoices={compareChoices}
      formatHead={
        <FormField label={t`Name if saved as a template`}>
          <TextFieldInput
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
      }
      footer={
        <div className="flex items-center gap-2.5 border-t border-line bg-chrome px-5 py-3">
          <Button onClick={onBack}>
            <Trans>Back to the report</Trans>
          </Button>
          <span className="flex-1 text-body-sm text-fg-dim">
            <Trans>Changes belong to this task. The template itself stays as it is.</Trans>
          </span>
          <Button variant="ghost" onClick={reset}>
            <Trans>Reset to the template</Trans>
          </Button>
          {keepsLibrary ? (
            <Button
              onClick={saveAsTemplate}
              disabled={name.trim() === ""}
              busy={create.isPending}
            >
              <Trans>Save as template</Trans>
            </Button>
          ) : (
            <Button onClick={offerToAdmin} disabled={name.trim() === ""} busy={offer.isPending}>
              <Trans>Offer to an admin</Trans>
            </Button>
          )}
          <Button variant="primary" onClick={saveForTask} busy={save.isPending}>
            <Trans>Save for this task</Trans>
          </Button>
        </div>
      }
    />
  );
}
