import { useLingui } from "@lingui/react/macro";
import { andJoin, type TaskData } from "./model.ts";
import { FieldNote } from "./parts.tsx";
import { joiningPeople } from "./task-scope.ts";

export function JoiningNote({
  reviewers,
  data,
}: {
  reviewers: readonly string[];
  data: Pick<TaskData, "people" | "projectCode">;
}) {
  const { t } = useLingui();
  const joining = joiningPeople(reviewers, data);
  if (joining.length === 0) return null;
  const names = andJoin(joining.map((person) => person.name));
  return (
    <div data-testid="joining-note">
      <FieldNote
        help={
          joining.length === 1
            ? t`${names} is not a reviewer in ${data.projectCode} yet. Sending the task adds them to the project as a reviewer.`
            : t`${names} are not reviewers in ${data.projectCode} yet. Sending the task adds them to the project as reviewers.`
        }
      />
    </div>
  );
}
