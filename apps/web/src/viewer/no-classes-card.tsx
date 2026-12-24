import { Trans } from "@lingui/react/macro";
import { useGetProject } from "@parfocal/api-client";
import { TextLink } from "@parfocal/ui/components/text-link";
import { Zone } from "@parfocal/ui/components/zone";
import { Link } from "@tanstack/react-router";
import { okData } from "../screens/placeholder.tsx";
import { DockCard } from "./inspector-slots.tsx";
import { ownsOpenProject } from "./viewer-access.ts";

export function NoClassesCard({
  projectId,
  section,
}: {
  projectId: string | undefined;
  section: "objects" | "display";
}) {
  const project = okData(
    useGetProject(projectId ?? "", { query: { enabled: projectId !== undefined } }).data,
  );
  if (projectId === undefined) return null;
  return (
    <DockCard section={section} order={-1}>
      <Zone dense data-testid="no-classes">
        <h3 className="font-medium text-fg">
          <Trans>This project has no classes</Trans>
        </h3>
        <p className="text-fg-dim">
          <Trans>
            Digits cannot set a type and cells read as no type until the project has classes.
          </Trans>
        </p>
        {ownsOpenProject(project) ? (
          <TextLink
            render={
              <Link
                to="/projects/$projectId"
                params={{ projectId }}
                search={{ tab: "settings", modal: "addcls" }}
                data-testid="no-classes-link"
              />
            }
          >
            <Trans>Add classes in the project settings</Trans>
          </TextLink>
        ) : (
          <p className="text-fg-dim">
            <Trans>A project owner can add classes in the project settings.</Trans>
          </p>
        )}
      </Zone>
    </DockCard>
  );
}
