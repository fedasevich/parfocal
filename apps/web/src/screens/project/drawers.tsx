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
  const projects = okData(useListProjects().data) ?? [];
  const taxonomies = taxonomyOptions(okData(useListTaxonomyTemplates().data) ?? []);
  const labClasses = okData(useGetMySettingLayers().data)?.lab.values.default_classes;
  const create = useCreateProject();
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
