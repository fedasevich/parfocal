import { useLingui } from "@lingui/react/macro";
import {
  type Project,
  useCreateFolder,
  useCreateProject,
  useGetMySettingLayers,
  useListProjects,
  useListTaxonomyTemplates,
} from "@parfocal/api-client";
import { NewFolderForm, NewProjectForm } from "@parfocal/ui/components/new-forms";
import { useQueryClient } from "@tanstack/react-query";
import { failedToLoad } from "../load-failed.tsx";
import { LoadFailedModal } from "../load-failed-modal.tsx";
import { okData } from "../placeholder.tsx";
import {
  failureText,
  folderDraft,
  nextCode,
  projectDraft,
  taxonomyOptions,
} from "./new-forms-model.ts";

export function NewProjectDrawer({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useLingui();
  const projectsQuery = useListProjects();
  const taxonomiesQuery = useListTaxonomyTemplates();
  const projects = okData(projectsQuery.data) ?? [];
  const taxonomies = taxonomyOptions(okData(taxonomiesQuery.data) ?? []);
  const labClasses = okData(useGetMySettingLayers().data)?.lab.values.default_classes;
  const create = useCreateProject();
  const needed = [projectsQuery, taxonomiesQuery];
  if (needed.some(failedToLoad)) {
    return (
      <LoadFailedModal
        heading={t`New project`}
        title={t`The new project form could not load`}
        queries={needed}
        onClose={onClose}
      />
    );
  }
  return (
    <NewProjectForm
      code={nextCode(projects)}
      taxonomies={taxonomies}
      workspaceTaxonomy={taxonomies.find((option) => option.id === labClasses)?.id}
      pending={create.isPending}
      {...failureText(create.error)}
      onClose={onClose}
      onCreate={(values) =>
        create.mutate(
          { data: projectDraft(values) },
          {
            onSuccess: (response) => {
              if (response.status !== 201) return;
              void queryClient.invalidateQueries().then(() => onCreated(response.data));
            },
          },
        )
      }
    />
  );
}

export function NewFolderDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const queryClient = useQueryClient();
  const create = useCreateFolder();
  return (
    <NewFolderForm
      project={{ code: project.code, name: project.name }}
      pending={create.isPending}
      {...failureText(create.error)}
      onClose={onClose}
      onCreate={(values) =>
        create.mutate(
          { projectId: project.id, data: folderDraft(values) },
          {
            onSuccess: (response) => {
              if (response.status !== 201) return;
              void queryClient.invalidateQueries().then(onClose);
            },
          },
        )
      }
    />
  );
}
