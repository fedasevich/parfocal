import {
  useGetDisagreementQueue,
  useGetEvaluationReport,
  useGetTaskEvaluation,
  useGetTaskReportLayout,
  useListEvaluationChanges,
  useListEvaluationVersions,
} from "@parfocal/api-client";

export function EvaluationAhead({ taskId }: { taskId: string }) {
  useGetEvaluationReport(taskId);
  useGetTaskReportLayout(taskId);
  useGetTaskEvaluation(taskId);
  useGetDisagreementQueue(taskId);
  useListEvaluationVersions(taskId);
  useListEvaluationChanges(taskId);
  return null;
}
