import { useGetProject } from "@parfocal/api-client";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { okData } from "../screens/placeholder.tsx";
import { ProjectPage } from "../screens/project/project-page.tsx";
import { FolderUploadDrawer } from "../screens/upload/folder-upload-drawer.tsx";

export const Route = createFileRoute("/projects/$projectId/folders/$folderId/upload")({
  component: FolderUploadRoute,
});

function FolderUploadRoute() {
  const { projectId, folderId } = Route.useParams();
  const navigate = useNavigate();
  const project = okData(useGetProject(projectId).data);
  const close = () => void navigate({ to: "/projects/$projectId", params: { projectId } });
  return (
    <ProjectPage
      projectId={projectId}
      view={{ tab: "slides" }}
      overlay={
        project ? (
          <FolderUploadDrawer project={project} folderId={folderId} onClose={close} />
        ) : null
      }
    />
  );
}
