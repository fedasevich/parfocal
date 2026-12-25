import { Trans, useLingui } from "@lingui/react/macro";
import { useGetProject } from "@parfocal/api-client";
import { FlowPageSkeleton } from "@parfocal/ui/components/flow-page";
import { SkeletonZone } from "@parfocal/ui/components/skeleton-layouts";
import { useEffect } from "react";
import { dropStore } from "../../upload/drop-store.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { type LiveScene, LiveWizard } from "./live-wizard.tsx";
import type { UploadScene } from "./state.ts";

const liveScenes: UploadScene[] = ["empty", "files", "check", "progress", "done"];

export function LivePage({
  projectId,
  scene,
  source,
}: {
  projectId: string;
  scene: UploadScene | undefined;
  source?: "link" | undefined;
}) {
  const { t } = useLingui();

  const projectQuery = useGetProject(projectId);
  const project = okData(projectQuery.data);
  useEffect(() => {
    dropStore.begin(projectId);
  }, [projectId]);
  if (failedToLoad(projectQuery)) {
    return (
      <main className="p-8">
        <LoadFailed title={<Trans>The upload could not load</Trans>} queries={[projectQuery]} />
      </main>
    );
  }
  if (project === undefined) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <FlowPageSkeleton className="h-full" label={t`Loading the upload`} steps={3}>
          <SkeletonZone fields={2} />
          <SkeletonZone fields={3} />
        </FlowPageSkeleton>
      </main>
    );
  }
  const live: LiveScene =
    scene !== undefined && liveScenes.includes(scene) ? (scene as LiveScene) : "empty";
  return <LiveWizard project={project} scene={live} source={source} />;
}
