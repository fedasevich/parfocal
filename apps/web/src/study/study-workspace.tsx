import { Trans } from "@lingui/react/macro";
import { useGetMe, useSwitchWorkspace } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { okData } from "../screens/placeholder.tsx";

export const studyWorkspaceSlug = "cvut-study";

export type StudyWorkspaceState =
  | { outside: false }
  | { outside: true; name: string; switching: boolean; switchToStudy: () => void };

export function useStudyWorkspace(): StudyWorkspaceState {
  const queryClient = useQueryClient();
  const me = okData(useGetMe().data);
  const switching = useSwitchWorkspace({
    mutation: { onSuccess: () => queryClient.resetQueries() },
  });
  const study = me?.workspaces.find(
    (workspace) => workspace.slug === studyWorkspaceSlug && workspace.status !== "suspended",
  );
  const active = me?.workspaces.find((workspace) => workspace.tenant_id === me.active_tenant_id);
  if (study === undefined || active === undefined || active.slug === studyWorkspaceSlug) {
    return { outside: false };
  }
  return {
    outside: true,
    name: study.name,
    switching: switching.isPending,
    switchToStudy: () => switching.mutate({ data: { tenant_id: study.tenant_id } }),
  };
}

export function StudyWorkspaceNotice({
  state,
  children,
}: {
  state: Extract<StudyWorkspaceState, { outside: true }>;
  children: ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-ctl border border-warn bg-surf-hl px-4 py-3"
      data-testid="study-workspace-notice"
      role="status"
    >
      <p className="min-w-0 flex-1 text-body-sm text-fg">{children}</p>
      <Button
        variant="primary"
        size="sm"
        disabled={state.switching}
        onClick={state.switchToStudy}
        data-testid="study-workspace-switch"
      >
        <Trans>Switch to {state.name}</Trans>
      </Button>
    </div>
  );
}
