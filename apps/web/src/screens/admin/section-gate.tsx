import { Trans } from "@lingui/react/macro";
import {
  useGetAdminOverview,
  useGetJoinSettings,
  useGetMySettingLayers,
  useGetRetentionPolicy,
  useGetSecurityContact,
  useGetSecuritySettings,
  useGetSessionPolicy,
  useGetStorageUsage,
  useListAiModels,
  useListAnnouncements,
  useListAuditEvents,
  useListDeletedProjects,
  useListInvitations,
  useListMemberActivity,
  useListModelTiers,
  useListProjects,
  useListServiceAccounts,
  useListStudyTemplates,
  useListTaxonomyTemplates,
  useListTemplateOffers,
  useListTenantMembers,
  useListWebhooks,
  useListWorkspaceAccessRequests,
} from "@parfocal/api-client";
import type { ComponentType, ReactNode } from "react";
import { now } from "../../clock.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import type { AdminSection } from "../onboarding/scenes.ts";
import { type AuditFilter, auditParams, defaultAuditFilter } from "./audit-model.ts";

type GateProps = { filter: AuditFilter; children: ReactNode };

function Gate({
  title,
  queries,
  children,
}: {
  title: ReactNode;
  queries: Parameters<typeof LoadFailed>[0]["queries"];
  children: ReactNode;
}) {
  return queries.some(failedToLoad) ? <LoadFailed title={title} queries={queries} /> : children;
}

function OverviewGate({ children }: GateProps) {
  const queries = [
    useGetAdminOverview(),
    useListTenantMembers(),
    useListAiModels(),
    useGetStorageUsage(),
    useListAuditEvents(auditParams(defaultAuditFilter, now())),
  ];
  return (
    <Gate title={<Trans>The overview could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function PeopleGate({ children }: GateProps) {
  const queries = [
    useListTenantMembers(),
    useListMemberActivity(),
    useListInvitations(),
    useGetAdminOverview(),
  ];
  return (
    <Gate title={<Trans>People could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function ProjectsGate({ children }: GateProps) {
  const queries = [
    useListProjects({ archived: false }),
    useGetStorageUsage(),
    useListTaxonomyTemplates(),
    useListDeletedProjects(),
  ];
  return (
    <Gate title={<Trans>Projects could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function ModelsGate({ children }: GateProps) {
  const queries = [useListAiModels()];
  return (
    <Gate title={<Trans>AI models could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function TemplatesGate({ children }: GateProps) {
  const queries = [useListStudyTemplates(), useListTemplateOffers()];
  return (
    <Gate title={<Trans>Report templates could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function StorageGate({ children }: GateProps) {
  const queries = [useGetStorageUsage(), useGetRetentionPolicy()];
  return (
    <Gate title={<Trans>Storage could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function ApiGate({ children }: GateProps) {
  const queries = [useListServiceAccounts(), useListWebhooks()];
  return (
    <Gate title={<Trans>API and webhooks could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function AuditGate({ filter, children }: GateProps) {
  const queries = [
    useListAuditEvents(auditParams(filter, now())),
    useListTenantMembers(),
    useListProjects(),
  ];
  return (
    <Gate title={<Trans>The audit log could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function SecurityGate({ children }: GateProps) {
  const queries = [useGetSecuritySettings(), useGetSessionPolicy(), useGetMySettingLayers()];
  return (
    <Gate title={<Trans>Security settings could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

function SettingsGate({ children }: GateProps) {
  const queries = [
    useGetJoinSettings(),
    useListWorkspaceAccessRequests(),
    useGetSecurityContact(),
    useGetMySettingLayers(),
    useListStudyTemplates(),
    useListModelTiers(),
    useListAnnouncements(),
  ];
  return (
    <Gate title={<Trans>Workspace settings could not load</Trans>} queries={queries}>
      {children}
    </Gate>
  );
}

export const sectionGates: Record<AdminSection, ComponentType<GateProps>> = {
  overview: OverviewGate,
  people: PeopleGate,
  projects: ProjectsGate,
  models: ModelsGate,
  templates: TemplatesGate,
  storage: StorageGate,
  api: ApiGate,
  audit: AuditGate,
  security: SecurityGate,
  settings: SettingsGate,
};
