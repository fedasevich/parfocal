import { Trans, useLingui } from "@lingui/react/macro";
import {
  type Announcement,
  type AnnouncementKind,
  getGetMySettingLayersQueryKey,
  getGetSecurityContactQueryKey,
  getListAnnouncementsQueryKey,
  getListModelTiersQueryKey,
  type LabSettings,
  type ModelTier,
  type TierTask,
  useCreateAnnouncement,
  useEndAnnouncement,
  useGetMySettingLayers,
  useGetSecurityContact,
  useListAnnouncements,
  useListModelTiers,
  useListStudyTemplates,
  useResetModelTier,
  useSetModelTier,
  useSetSecurityContact,
  useSetWorkspaceSettings,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Input } from "@parfocal/ui/components/input";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@parfocal/ui/components/select";
import { SkeletonFormZone } from "@parfocal/ui/components/skeleton-layouts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@parfocal/ui/components/table";
import { CategoryTag } from "@parfocal/ui/components/tag";
import { Zone } from "@parfocal/ui/components/zone";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { now } from "../../clock.ts";
import { okData } from "../placeholder.tsx";
import { type Notify, tableClass } from "./common.tsx";
import { JoinSettingsZone } from "./join-settings.tsx";
import {
  ClassListChoice,
  defaultEmergencyHours,
  failure,
  IdleLockChoice,
  NumberChoice,
  useSessionPolicy,
} from "./shared-settings.tsx";
import {
  type AnalyticsPolicy,
  type AnnouncementEnd,
  analyticsPolicyChange,
  analyticsPolicyOf,
  analyticsPolicyOptions,
  announcementEnds,
  announcementKinds,
  cutoffChoices,
  type DefaultKey,
  decisionCutoffChange,
  decisionCutoffChoices,
  decisionCutoffOf,
  defaultChange,
  defaultsOf,
  emergencyHourChoices,
  endsAtFor,
  isAnnouncementText,
  isSecurityContact,
  modelsForTask,
  NO_TEMPLATE,
  NOT_CHOSEN,
  type PatientBannerChange,
  patientBannerChange,
  patientBannerOf,
  privacyOptions,
  securityContactOf,
  sessionHourChoices,
  type TumorShareKey,
  taskText,
  tierCell,
  tierLevels,
  tierTasks,
  tierText,
  tumorShareChange,
  tumorShareOf,
} from "./workspace-settings-model.ts";

const rows = "grid grid-cols-[200px_minmax(0,1fr)] items-start gap-x-4 gap-y-4 text-body-sm";

const emptyLab: LabSettings = { values: {}, locked: [] };

function Labelled({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <span className="pt-1.5 text-fg-dim">{label}</span>
      <div className="grid justify-items-start gap-1.5">
        {children}
        {help ? <small className="text-caption text-fg-dim">{help}</small> : null}
      </div>
    </>
  );
}

type SendContact = (email: string | null, message: string, undo?: () => void) => void;

function SecurityContactField({
  saved,
  send,
  sending,
}: {
  saved: string | null;
  send: SendContact;
  sending: "save" | "remove" | null;
}) {
  const { t } = useLingui();

  const [draft, setDraft] = useState(saved ?? "");
  const email = securityContactOf(draft);
  const changed = email !== (saved ?? "");
  return (
    <Labelled
      label={t`Security contact`}
      help={
        saved === null
          ? t`Needed before any project holds clinical data.`
          : t`Parfocal writes here within 24 hours of a security incident.`
      }
    >
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (isSecurityContact(draft) && changed) {
            send(email, t`Security incidents are reported to ${email}.`, () =>
              send(saved, t`Security contact restored.`),
            );
          }
        }}
      >
        <Input
          type="email"
          aria-label={t`Security contact`}
          placeholder={t`security@hospital.example`}
          maxLength={320}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="w-72"
        />
        <Button
          type="submit"
          variant="primary"
          disabled={!isSecurityContact(draft) || !changed}
          busy={sending === "save"}
        >
          <Trans>Save</Trans>
        </Button>
        {saved === null ? null : (
          <Button
            type="button"
            busy={sending === "remove"}
            onClick={() =>
              send(null, t`Security contact removed.`, () =>
                send(saved, t`Security contact restored.`),
              )
            }
          >
            <Trans>Remove</Trans>
          </Button>
        )}
      </form>
    </Labelled>
  );
}

function SecurityContactZone({ notify }: { notify: Notify }) {
  const { t } = useLingui();

  const contact = okData(useGetSecurityContact().data);
  const queryClient = useQueryClient();
  const update = useSetSecurityContact();
  if (contact === undefined)
    return <SkeletonFormZone label={t`Loading the security contact`} rows={1} />;
  const send: SendContact = (email, message, undo) =>
    update.mutate(
      { data: { email } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetSecurityContactQueryKey() });
          notify(message, undo);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  return (
    <Zone
      title={t`Security contact`}
      sub={t`Where Parfocal reports a security incident or a breach that touches this workspace.`}
    >
      <div className={rows}>
        <SecurityContactField
          key={contact.email ?? ""}
          saved={contact.email}
          send={send}
          sending={
            update.isPending ? (update.variables?.data.email === null ? "remove" : "save") : null
          }
        />
      </div>
    </Zone>
  );
}

function LockTimes({ notify }: { notify: Notify }) {
  const { t } = useLingui();

  const { policy, save } = useSessionPolicy(notify);
  if (policy === undefined) return null;
  const hoursText = (hours: number) => (hours === 1 ? "1 hour" : `${hours} hours`);
  return (
    <Zone
      title={t`Lock times`}
      sub={t`When a screen locks, how long a sign-in lasts and how long emergency access lasts.`}
    >
      <div className={rows}>
        <Labelled
          label={t`Lock after inactivity`}
          help={t`People unlock with their password or passkey.`}
        >
          <IdleLockChoice minutes={policy.idle_lock_minutes} save={save} />
        </Labelled>
        <Labelled label={t`Sign-in lasts`} help={t`After this long people sign in again.`}>
          <NumberChoice
            label={t`Sign-in lasts`}
            value={policy.session_hours}
            choices={sessionHourChoices}
            format={hoursText}
            onChange={(value) =>
              save({ session_hours: value }, t`Sign-ins last ${hoursText(value)} now.`)
            }
          />
        </Labelled>
        <Labelled label={t`Emergency access lasts`}>
          <NumberChoice
            label={t`Emergency access lasts`}
            value={policy.emergency_hours ?? defaultEmergencyHours}
            choices={emergencyHourChoices}
            format={hoursText}
            onChange={(value) =>
              save({ emergency_hours: value }, t`Emergency access lasts ${hoursText(value)} now.`)
            }
          />
        </Labelled>
      </div>
    </Zone>
  );
}

function Defaults({ lab, notify }: { lab: LabSettings; notify: Notify }) {
  const { t } = useLingui();

  const templates = (okData(useListStudyTemplates().data) ?? []).filter(
    (template) => template.retired_at === null,
  );
  const queryClient = useQueryClient();
  const save = useSetWorkspaceSettings();
  const current = defaultsOf(lab);
  const apply = (key: DefaultKey, value: string | null, said: string, undo?: () => void) =>
    save.mutate(
      { data: defaultChange(lab, key, value) },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() });
          notify(said, undo);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  const change = (key: DefaultKey, was: string, value: string, said: string) =>
    apply(key, value, said, () => apply(key, was, t`Default restored.`));
  const templateName =
    templates.find((template) => template.id === current.template)?.name ?? t`No template`;
  return (
    <Zone
      title={t`Defaults for new work`}
      sub={t`What a new project and a new review task start with. People can change them there.`}
    >
      <div className={rows}>
        <Labelled
          label={t`Privacy of new projects`}
          help={t`Owners can switch a project later. Clinical projects log every slide opened.`}
        >
          <SegmentedControl
            aria-label={t`Privacy of new projects`}
            value={current.privacy}
            onValueChange={(value) => {
              const next = String(value);
              if (next === current.privacy) return;
              change(
                "default_privacy_mode",
                current.privacy,
                next,
                t`New projects start ${next === "clinical" ? "clinical" : "de-identified"}.`,
              );
            }}
            options={privacyOptions.map((option) => ({ ...option }))}
          />
        </Labelled>
        <Labelled label={t`Classes of new projects`}>
          <ClassListChoice lab={lab} notify={notify} label={t`Classes of new projects`} />
        </Labelled>
        <Labelled label={t`Study template of new tasks`}>
          <Select
            value={current.template === NO_TEMPLATE ? NOT_CHOSEN : current.template}
            onValueChange={(value) =>
              change(
                "default_study_template",
                current.template,
                value === NOT_CHOSEN ? NO_TEMPLATE : String(value),
                "New review tasks start from that template.",
              )
            }
          >
            <SelectTrigger size="sm" aria-label={t`Study template of new tasks`} className="w-64">
              <SelectValue>{templateName}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NOT_CHOSEN}>No template</SelectItem>
              {templates.map((template) => (
                <SelectItem key={template.id} value={template.id}>
                  {template.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Labelled>
      </div>
    </Zone>
  );
}

function TumorShare({ lab, notify }: { lab: LabSettings; notify: Notify }) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const save = useSetWorkspaceSettings();
  const current = tumorShareOf(lab);
  const apply = (key: TumorShareKey, value: number | boolean, said: string, undo?: () => void) =>
    save.mutate(
      { data: tumorShareChange(lab, key, value) },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() });
          notify(said, undo);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  const switchRow = (
    label: string,
    key: "tumor_share_result_sentinel_node" | "tumor_share_result_pannuke",
    help: string,
  ) => (
    <Labelled label={label} help={help}>
      <SegmentedControl
        aria-label={label}
        value={current[key] ? "shown" : "hidden"}
        onValueChange={(value) => {
          const next = value === "shown";
          if (next === current[key]) return;
          apply(
            key,
            next,
            next ? t`The tumor share result is shown.` : t`The tumor share result is hidden.`,
            () => apply(key, !next, t`Setting restored.`),
          );
        }}
        options={[
          { value: "shown", label: t`Shown` },
          { value: "hidden", label: t`Hidden` },
        ]}
      />
    </Labelled>
  );
  return (
    <Zone
      title={t`Tumor share result`}
      sub={t`For cases where the lab asks for tumor cellularity, the number line says whether the tumor share is above or below a cutoff whatever the unsure cells are.`}
    >
      <div className={rows}>
        <Labelled label={t`Cutoff`} help={t`Tumor cells as a share of the cells typed.`}>
          <NumberChoice
            label={t`Tumor share cutoff`}
            value={current.tumor_share_cutoff}
            choices={cutoffChoices}
            format={(value) => `${value}%`}
            onChange={(value) =>
              apply("tumor_share_cutoff", value, t`The cutoff is ${value}%.`, () =>
                apply("tumor_share_cutoff", current.tumor_share_cutoff, t`Cutoff restored.`),
              )
            }
          />
        </Labelled>
        {switchRow(
          t`Cell cases`,
          "tumor_share_result_pannuke",
          t`For example a block chosen for molecular testing.`,
        )}
        {switchRow(
          t`Sentinel nodes`,
          "tumor_share_result_sentinel_node",
          t`A sentinel node is staged by the size of its largest deposit, so this stays hidden unless you ask for it.`,
        )}
      </div>
    </Zone>
  );
}

function DecisionCutoffZone({ lab, notify }: { lab: LabSettings; notify: Notify }) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const save = useSetWorkspaceSettings();
  const current = decisionCutoffOf(lab);
  const apply = (value: number, said: string, undo?: () => void) =>
    save.mutate(
      { data: decisionCutoffChange(lab, value) },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() });
          notify(said, undo);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  return (
    <Zone
      title={t`Decision cutoff`}
      sub={t`The score below which the viewer fades an outline for everyone in the lab. Reviewers see it in their settings but cannot change it.`}
    >
      <div className={rows}>
        <Labelled label={t`Cutoff`} help={t`Scores under this percentage count as unsure.`}>
          <NumberChoice
            label={t`Decision cutoff`}
            value={current}
            choices={decisionCutoffChoices}
            format={(value) => `${value}%`}
            onChange={(value) =>
              apply(value, t`The decision cutoff is ${value}%.`, () =>
                apply(current, t`Cutoff restored.`),
              )
            }
          />
        </Labelled>
      </div>
    </Zone>
  );
}

function AnalyticsZone({ lab, notify }: { lab: LabSettings; notify: Notify }) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const save = useSetWorkspaceSettings();
  const current = analyticsPolicyOf(lab);
  const apply = (policy: AnalyticsPolicy, said: string, undo?: () => void) =>
    save.mutate(
      { data: analyticsPolicyChange(lab, policy) },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() });
          notify(said, undo);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  return (
    <Zone
      title={t`Usage statistics`}
      sub={t`Counts of what is used, never names, patient data or slide content. The lab's choice wins over what a person chose.`}
    >
      <div className={rows}>
        <Labelled
          label={t`Usage statistics`}
          help={t`Each person lets people turn them off in their own Settings.`}
        >
          <SegmentedControl
            aria-label={t`Usage statistics`}
            value={current}
            onValueChange={(value) => {
              const next = analyticsPolicyOptions.find((option) => option.value === value);
              if (next === undefined || next.value === current) return;
              apply(next.value, t`Usage statistics: ${next.label.toLowerCase()}.`, () =>
                apply(current, t`Setting restored.`),
              );
            }}
            options={analyticsPolicyOptions.map((option) => ({ ...option }))}
          />
        </Labelled>
      </div>
    </Zone>
  );
}

function PatientBannerZone({ lab, notify }: { lab: LabSettings; notify: Notify }) {
  const { t } = useLingui();

  const queryClient = useQueryClient();
  const save = useSetWorkspaceSettings();
  const current = patientBannerOf(lab);
  const apply = (change: PatientBannerChange, said: string, undo: PatientBannerChange) =>
    save.mutate(
      { data: patientBannerChange(lab, change) },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMySettingLayersQueryKey() });
          notify(said, () =>
            save.mutate(
              { data: patientBannerChange(lab, undo) },
              {
                onSuccess: () => {
                  void queryClient.invalidateQueries({
                    queryKey: getGetMySettingLayersQueryKey(),
                  });
                  notify(t`Setting restored.`);
                },
                onError: (error) => notify(failure(error)),
              },
            ),
          );
        },
        onError: (error) => notify(failure(error)),
      },
    );
  return (
    <Zone
      title={t`Patient banner`}
      sub={t`In clinical projects every case screen shows the patient's name, sex, age and record number. Only the lab changes this.`}
    >
      <div className={rows}>
        <Labelled label={t`Banner`} help={t`Research projects never show it.`}>
          <SegmentedControl
            aria-label={t`Patient banner`}
            value={current.shown ? "shown" : "hidden"}
            onValueChange={(value) => {
              const next = value === "shown";
              if (next === current.shown) return;
              apply(
                { key: "shown", value: next },
                next ? t`The patient banner is shown.` : t`The patient banner is hidden.`,
                { key: "shown", value: current.shown },
              );
            }}
            options={[
              { value: "shown", label: t`Shown` },
              { value: "hidden", label: t`Hidden` },
            ]}
          />
        </Labelled>
        <Labelled
          label={t`Patient names`}
          help={t`Initials show only the first letter of each name.`}
        >
          <SegmentedControl
            aria-label={t`Patient names`}
            value={current.names}
            onValueChange={(value) => {
              const next = value === "initials" ? "initials" : "full";
              if (next === current.names) return;
              apply(
                { key: "names", value: next },
                next === "initials" ? t`Patients show as initials.` : t`Patients show full names.`,
                { key: "names", value: current.names },
              );
            }}
            options={[
              { value: "full", label: t`Full name` },
              { value: "initials", label: t`Initials` },
            ]}
          />
        </Labelled>
        <Labelled
          label={t`Who chooses names`}
          help={t`Locked keeps the lab's choice for everyone.`}
        >
          <SegmentedControl
            aria-label={t`Who chooses patient names`}
            value={current.namesLocked ? "lab" : "person"}
            onValueChange={(value) => {
              const next = value === "lab";
              if (next === current.namesLocked) return;
              apply(
                { key: "namesLocked", value: next },
                next
                  ? t`Patient names are locked by the lab.`
                  : t`Each person chooses patient names.`,
                { key: "namesLocked", value: current.namesLocked },
              );
            }}
            options={[
              { value: "lab", label: t`Locked by the lab` },
              { value: "person", label: t`Each person` },
            ]}
          />
        </Labelled>
      </div>
    </Zone>
  );
}

function Tiers({ notify }: { notify: Notify }) {
  const { t } = useLingui();

  const mappings = okData(useListModelTiers().data) ?? [];
  const queryClient = useQueryClient();
  const set = useSetModelTier();
  const reset = useResetModelTier();
  const refreshed = () => queryClient.invalidateQueries({ queryKey: getListModelTiersQueryKey() });
  const choose = (task: TierTask, tier: ModelTier, value: string) => {
    const title = `${taskText[task]}, ${tierText[tier]}`;
    if (value === NOT_CHOSEN) {
      reset.mutate(
        { task, tier },
        {
          onSuccess: () => {
            void refreshed();
            notify(t`${title} is back to Parfocal's choice.`);
          },
          onError: (error) => notify(failure(error)),
        },
      );
      return;
    }
    set.mutate(
      { task, tier, data: { name: value } },
      {
        onSuccess: () => {
          void refreshed();
          notify(t`${title} uses your choice now.`);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  };
  return (
    <Zone
      title={t`Model tiers`}
      sub={t`The model behind Best, Good and Fast when someone asks for an outline, tumor regions or cell types.`}
    >
      <Table className={tableClass}>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Task</Trans>
            </TableHead>
            {tierLevels.map((tier) => (
              <TableHead key={tier}>{tierText[tier]}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {tierTasks.map((task) => (
            <TableRow key={task}>
              <TableCell>{taskText[task]}</TableCell>
              {tierLevels.map((tier) => {
                const cell = tierCell(mappings, task, tier);
                return (
                  <TableCell key={tier}>
                    <Select
                      value={cell.value}
                      onValueChange={(value) => choose(task, tier, String(value))}
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`${taskText[task]}, ${tierText[tier]}`}
                        className="w-56"
                      >
                        <SelectValue>{cell.shown}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NOT_CHOSEN}>Parfocal's choice</SelectItem>
                        {modelsForTask(task).map((model) => (
                          <SelectItem key={model.name} value={model.name}>
                            {model.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Zone>
  );
}

function Announcements({ notify }: { notify: Notify }) {
  const { t } = useLingui();

  const current: Announcement[] = okData(useListAnnouncements().data) ?? [];
  const queryClient = useQueryClient();
  const create = useCreateAnnouncement();
  const end = useEndAnnouncement();
  const [kind, setKind] = useState<AnnouncementKind>("change");
  const [text, setText] = useState("");
  const [ends, setEnds] = useState<AnnouncementEnd>("never");
  const refreshed = () =>
    queryClient.invalidateQueries({ queryKey: getListAnnouncementsQueryKey() });
  const post = () =>
    create.mutate(
      { data: { kind, text: text.trim(), ends_at: endsAtFor(ends, now()) } },
      {
        onSuccess: () => {
          void refreshed();
          setText("");
          notify(t`Announcement posted. Everyone sees it on Home.`);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  const stop = (item: Announcement) =>
    end.mutate(
      { announcementId: item.id },
      {
        onSuccess: () => {
          void refreshed();
          notify(t`Announcement ended.`);
        },
        onError: (error) => notify(failure(error)),
      },
    );
  return (
    <Zone
      title={t`Announcements`}
      sub={t`A short note everyone in the workspace sees on Home until it ends.`}
    >
      <div className="grid gap-3">
        {current.length === 0 ? (
          <span className="text-body-sm text-fg-dim">
            <Trans>No announcements are showing.</Trans>
          </span>
        ) : (
          <ul className="m-0 grid list-none gap-2 p-0">
            {current.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 text-body-sm text-fg"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <CategoryTag>
                    {announcementKinds.find((option) => option.value === item.kind)?.label}
                  </CategoryTag>
                  <span className="min-w-0 truncate">{item.text}</span>
                </span>
                <Button
                  size="sm"
                  aria-label={t`End: ${item.text}`}
                  busy={end.isPending && end.variables?.announcementId === item.id}
                  onClick={() => stop(item)}
                >
                  <Trans>End</Trans>
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (isAnnouncementText(text)) post();
          }}
        >
          <Select value={kind} onValueChange={(value) => setKind(value as AnnouncementKind)}>
            <SelectTrigger size="sm" aria-label={t`Kind of announcement`} className="w-36">
              <SelectValue>
                {announcementKinds.find((option) => option.value === kind)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {announcementKinds.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            aria-label={t`Announcement text`}
            placeholder={t`What should everyone know?`}
            maxLength={280}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-w-64 flex-1"
          />
          <Select value={ends} onValueChange={(value) => setEnds(value as AnnouncementEnd)}>
            <SelectTrigger size="sm" aria-label={t`Announcement ends`} className="w-40">
              <SelectValue>
                {announcementEnds.find((option) => option.value === ends)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {announcementEnds.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="submit"
            variant="primary"
            disabled={!isAnnouncementText(text)}
            busy={create.isPending}
          >
            <Trans>Post</Trans>
          </Button>
        </form>
      </div>
    </Zone>
  );
}

export function WorkspaceSettingsSection({
  notify,
  workspaceName,
}: {
  notify: Notify;
  workspaceName: string;
}) {
  const lab = okData(useGetMySettingLayers().data)?.lab ?? emptyLab;
  return (
    <>
      <JoinSettingsZone workspaceName={workspaceName} notify={notify} />
      <LockTimes notify={notify} />
      <SecurityContactZone notify={notify} />
      <Defaults lab={lab} notify={notify} />
      <DecisionCutoffZone lab={lab} notify={notify} />
      <TumorShare lab={lab} notify={notify} />
      <PatientBannerZone lab={lab} notify={notify} />
      <AnalyticsZone lab={lab} notify={notify} />
      <Tiers notify={notify} />
      <Announcements notify={notify} />
    </>
  );
}
