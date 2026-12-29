import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  ApiError,
  type ClassDraft,
  getListProjectClassesQueryKey,
  type Project,
  type ProjectClass,
  type ProjectRole,
  useGetMe,
  useGetOpinionForm,
  useGetProjectImports,
  useGetProjectOverview,
  useListClassMappings,
  useListProjectClasses,
  useListReviewTasks,
  useListStudyTemplates,
  useSetProjectClasses,
} from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { Person } from "@parfocal/ui/components/person";
import { RadioGroup, RadioGroupItem } from "@parfocal/ui/components/radio-group";
import { Switch } from "@parfocal/ui/components/switch";
import { Hint, Zone, Zones } from "@parfocal/ui/components/zone";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { ownsOpenProject, workspaceRoleOf } from "../../viewer/viewer-access.ts";
import { formatClock, formatDayMonth } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { AddClassModal } from "./add-class-modal.tsx";
import { AddPersonDialog } from "./add-person-dialog.tsx";
import { automaticImportsId, type NewClass } from "./model.ts";
import { usePeople } from "./people.ts";
import { ProjectDeleteDialog } from "./project-delete-dialog.tsx";
import { ProtocolZone } from "./protocol-zone.tsx";
import { IdMatchingZone, NameZone, useProjectChange } from "./settings-zones.tsx";

const kindText = lazyText(
  () => ({ scale: t`1 to 5`, choice: "choice", yesno: t`yes or no`, text: "text" }) as const,
);

const studyKindText: Record<string, string> = lazyText(() => ({
  "regions-and-cells": t`Regions and cells`,
  regions: t`Regions`,
  outlines: t`Outlines`,
  cells: t`Cells`,
  "reviewers-first": t`Reviewers first`,
  other: t`Other`,
}));

function ToggleRow({
  title,
  detail,
  on,
  editable,
  onChange,
}: {
  title: string;
  detail: string;
  on: boolean;
  editable: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t } = useLingui();
  if (!editable) {
    return (
      <div className="flex items-center justify-between gap-4 py-1.5">
        <span className="grid gap-0.5">
          <b className="text-body-sm font-semibold text-fg">{title}</b>
          <small className="text-body-sm text-fg-dim">{detail}</small>
        </span>
        <span className="text-body-sm font-medium text-fg">{on ? t`On` : t`Off`}</span>
      </div>
    );
  }
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5">
      <span className="grid gap-0.5">
        <b className="text-body-sm font-semibold text-fg">{title}</b>
        <small className="text-body-sm text-fg-dim">{detail}</small>
      </span>
      <Switch checked={on} onCheckedChange={onChange} aria-label={title} />
    </label>
  );
}

function ClassRow({
  item,
  note,
}: {
  item: Pick<ProjectClass, "name" | "colour" | "key">;
  note: string;
}) {
  return (
    <div className="grid grid-cols-[12px_minmax(0,1fr)_auto_auto] items-center gap-2.5 border-line py-1.5 text-body-sm [&+&]:border-t">
      <span className="size-3 rounded-[3px]" style={{ background: item.colour }} />
      <b className="font-medium text-fg">{item.name}</b>
      <span className="text-fg-dim">{note}</span>
      <Keycap keys={String(item.key)} size="sm" />
    </div>
  );
}

const roleText: Record<ProjectRole, string> = lazyText(() => ({
  owner: t`Owner`,
  reviewer: t`Reviewer`,
  viewer: t`Viewer`,
}));

export function SettingsTab({
  project,
  addClass,
  addPerson,
  toast,
}: {
  project: Project;
  addClass: boolean;
  addPerson?: string | undefined;
  toast: (message: ReactNode, onUndo?: () => void) => void;
}) {
  const { t } = useLingui();

  const navigate = useNavigate();
  const people = usePeople();
  const overviewQuery = useGetProjectOverview(project.id);
  const classesQuery = useListProjectClasses(project.id);
  const mappingsQuery = useListClassMappings(project.id);
  const templatesQuery = useListStudyTemplates();
  const formQuery = useGetOpinionForm(project.id);
  const importsQuery = useGetProjectImports(project.id);
  const overview = okData(overviewQuery.data);
  const classes = okData(classesQuery.data) ?? [];
  const mappings = okData(mappingsQuery.data) ?? [];
  const templates = (okData(templatesQuery.data) ?? []).filter(
    (template) => template.retired_at === null,
  );
  const form = okData(formQuery.data);
  const imports = okData(importsQuery.data);
  const { value, change } = useProjectChange(project, toast);
  const me = okData(useGetMe().data);
  const admin =
    me?.workspaces.find((workspace) => workspace.tenant_id === me.active_tenant_id)
      ?.admin_rights === true;
  const archived = project.archived_at !== null;
  const editable = ownsOpenProject(project);
  const deletable = project.my_role === "owner" && workspaceRoleOf(me) !== "study-participant";
  const arrivedAt = imports?.last_arrival ? new Date(imports.last_arrival.at) : null;
  const arrival = arrivedAt ? `${formatDayMonth(arrivedAt)} ${formatClock(arrivedAt)}` : "";
  const hash = useLocation({ select: (location) => location.hash });
  useEffect(() => {
    if (hash === automaticImportsId) {
      document.getElementById(automaticImportsId)?.scrollIntoView({ block: "start" });
    }
  }, [hash]);
  const queryClient = useQueryClient();
  const setClasses = useSetProjectClasses();
  const [classError, setClassError] = useState<string | null>(null);
  const saveClasses = async (next: ClassDraft[], before: ProjectClass[]) => {
    const response = await setClasses.mutateAsync({
      projectId: project.id,
      data: { classes: next, before },
    });
    if (response.status !== 200) throw new Error("The classes were not saved");
    queryClient.setQueryData(getListProjectClassesQueryKey(project.id), response);
    return response.data;
  };
  const addNewClass = async (item: NewClass) => {
    setClassError(null);
    const before = classes;
    try {
      const saved = await saveClasses([...before, item], before);
      closeModal();
      toast(t`${item.name} is a class in ${project.code}, on key ${item.key}`, () => {
        const kept = saved.filter((other) => before.some((old) => old.id === other.id));
        void saveClasses(kept, saved).catch(() => toast(t`The class was not removed. Try again.`));
      });
      return true;
    } catch (error) {
      const code = error instanceof ApiError ? error.problem?.code : undefined;
      if (code === "classes-changed") {
        await queryClient.invalidateQueries({
          queryKey: getListProjectClassesQueryKey(project.id),
        });
      }
      setClassError(
        code === "colours-too-close"
          ? t`This color is hard to tell apart from another class or a mark. Pick another color.`
          : code === "classes-changed"
            ? t`Someone else changed the classes. The list is loaded again, so check the key and save once more.`
            : t`The class was not saved. Try again.`,
      );
      return false;
    }
  };
  const [deleting, setDeleting] = useState(false);
  const askedToAdd =
    addPerson !== undefined && !project.members.some((member) => member.user_id === addPerson);
  const tasks = okData(useListReviewTasks(project.id).data) ?? [];
  const chosen = value.study_template_id ?? overview?.study_template_id ?? templates[0]?.id ?? "";
  const taxonomy = project.template === "cell-review" ? "PanNuke" : t`Sentinel node`;
  const closeModal = () =>
    void navigate({
      to: "/projects/$projectId",
      params: { projectId: project.id },
      search: { tab: "settings" },
    });
  const remembered = mappings
    .map((mapping) => {
      const target = classes.find((item) => item.id === mapping.class_id);
      return target ? `${mapping.source_name} → ${target.name}` : null;
    })
    .filter(Boolean)
    .join(", ");
  const owners = project.members
    .filter((member) => member.role === "owner")
    .map((member) => people.byId(member.user_id)?.name)
    .filter(Boolean)
    .join(", ");
  const chosenTemplate = templates.find((item) => item.id === chosen);
  const needed = [
    overviewQuery,
    classesQuery,
    mappingsQuery,
    templatesQuery,
    formQuery,
    importsQuery,
  ];
  if (needed.some(failedToLoad)) {
    return <LoadFailed title={<Trans>Project settings could not load</Trans>} queries={needed} />;
  }
  return (
    <div
      className="grid grid-cols-2 items-start gap-(--space-zone) pb-1.5"
      data-testid="project-settings"
    >
      {editable ? null : (
        <Banner tone="info" inline className="col-span-2" data-testid="settings-read-only">
          {archived ? (
            <Trans>This project is archived. Restore it to change its settings.</Trans>
          ) : owners ? (
            <Trans>Only the project owners can change these settings: {owners}.</Trans>
          ) : (
            <Trans>Only a project owner can change these settings.</Trans>
          )}
        </Banner>
      )}
      <Zones>
        <NameZone
          key={value.name}
          colour={value.colour}
          name={value.name}
          editable={editable}
          onRename={(name) => change({ name })}
          onColourChange={(colour) => change({ colour })}
        />
        <ProtocolZone
          key={project.protocol}
          protocol={value.protocol}
          editable={editable}
          onSave={(protocol) => change({ protocol })}
        />
        <Zone
          title={t`Review defaults`}
          end={
            <Hint>
              <Trans>each task can change them</Trans>
            </Hint>
          }
        >
          <div className="grid">
            <ToggleRow
              title={t`Blind review`}
              detail={t`Reviewers see each other only after they submit.`}
              on={value.blinded}
              editable={editable}
              onChange={(blinded) => change({ blinded })}
            />
            <ToggleRow
              title={t`Hide the AI for a first read`}
              detail={t`Reviewers mark the slide first, then the AI result is shown.`}
              on={value.ai_hidden_first_read}
              editable={editable}
              onChange={(hidden) => change({ ai_hidden_first_read: hidden })}
            />
          </div>
        </Zone>
        <Zone
          title={t`Study template`}
          sub={t`Fills in a new review task and lays out its report.`}
        >
          {editable ? null : (
            <p className="m-0 text-body-sm text-fg">
              {chosenTemplate ? (
                <Trans>
                  {chosenTemplate.name} v{chosenTemplate.version}
                </Trans>
              ) : (
                <Trans>None</Trans>
              )}
            </p>
          )}
          <RadioGroup
            className={editable ? undefined : "hidden"}
            aria-label={t`Study template`}
            value={chosen}
            onValueChange={(next) => change({ study_template_id: String(next) })}
          >
            {templates.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-center gap-2.5 py-1 text-body-sm text-fg"
              >
                <RadioGroupItem value={item.id} />
                <span>
                  <Trans>
                    {item.name} v{item.version}
                  </Trans>
                  <small className="ml-2 text-caption text-fg-faint">
                    {studyKindText[item.study_kind] ?? ""}
                  </small>
                </span>
              </label>
            ))}
          </RadioGroup>
        </Zone>
        <Zone
          id={automaticImportsId}
          title={t`Automatic imports`}
          sub={t`Slides and results can arrive from a webhook, the API or a watched folder, with the same checks as an upload.`}
        >
          <div className="grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-3 rounded-ctl border border-line bg-surf-field px-3.5 py-3">
            <Icon name="link" className="text-fg-dim" />
            <span>
              <b className="block text-body-sm">
                {imports?.webhook.on ? t`1 webhook connected` : t`Nothing connected`}
              </b>
              {imports?.last_arrival ? (
                <small className="block text-body-sm leading-[1.45] text-fg-dim">
                  <Trans>
                    Last arrival {arrival}, {imports.last_arrival.what}
                  </Trans>
                </small>
              ) : null}
            </span>
            {admin ? (
              <Button
                size="sm"
                nativeButton={false}
                render={<Link to="/admin" search={{ section: "api" }} />}
              >
                <Trans>Manage</Trans>
              </Button>
            ) : (
              <span className="text-body-sm text-fg-dim">
                <Trans>Workspace admins connect sources.</Trans>
              </span>
            )}
          </div>
        </Zone>
        <IdMatchingZone
          iou={value.match_iou}
          distance={value.match_distance_um}
          editable={editable}
          onChange={change}
        />
      </Zones>
      <Zones>
        <Zone
          title={
            <>
              <Trans>
                Classes <span className="ml-2 font-normal text-fg-dim">{taxonomy}</span>
              </Trans>
            </>
          }
          end={
            editable ? (
              <Link
                to="/projects/$projectId"
                params={{ projectId: project.id }}
                search={{ tab: "settings", modal: "addcls" }}
                className="text-body-sm font-medium text-accent hover:underline"
              >
                <Trans>Add a class</Trans>
              </Link>
            ) : null
          }
        >
          <div className="grid" data-testid="project-classes">
            {classes.map((item) => (
              <ClassRow
                key={item.id}
                item={item}
                note={item.name === "Tumor" ? t`T regions, C cells` : "C cells"}
              />
            ))}
          </div>
          {remembered ? (
            <Hint>
              <Trans>Remembered from imports: {remembered}</Trans>
            </Hint>
          ) : null}
        </Zone>
        <Zone
          title={t`Opinion form`}
          sub={t`Asked once per slide, after the objects.`}
          end={
            admin ? (
              <Link
                to="/admin"
                search={{ section: "templates" }}
                className="text-body-sm font-medium text-accent hover:underline"
              >
                <Trans>Edit the form</Trans>
              </Link>
            ) : null
          }
        >
          <ol className="m-0 grid list-none gap-2 p-0">
            {(form?.questions ?? []).map((question, index) => (
              <li
                key={question.key}
                className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-baseline gap-2.5 text-body-sm text-fg"
              >
                <span className="font-mono text-fg-faint">{index + 1}</span>
                <span>{question.label}</span>
                <small className="text-caption text-fg-faint">{kindText[question.kind]}</small>
              </li>
            ))}
          </ol>
        </Zone>
        <Zone
          title={t`Members`}
          end={
            admin ? (
              <Link
                to="/admin"
                search={{ section: "people", modal: "invite" }}
                className="text-body-sm font-medium text-accent hover:underline"
              >
                <Trans>Invite people</Trans>
              </Link>
            ) : null
          }
        >
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,180px),1fr))] gap-x-4 gap-y-3">
            {project.members.map((member) => (
              <Person
                key={member.user_id}
                person={people.byId(member.user_id)}
                size={28}
                sub={roleText[member.role]}
              />
            ))}
          </div>
        </Zone>
        {deletable ? (
          <Zone
            title={t`Danger zone`}
            sub={t`Deleting hides the project from every list and link. Nothing is erased, and an owner can restore it.`}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="text-body-sm text-fg-dim">
                <Trans>Asks you to type the project name first.</Trans>
              </span>
              <Button size="sm" variant="destructive" onClick={() => setDeleting(true)}>
                <Trans>Delete project</Trans>
              </Button>
            </div>
          </Zone>
        ) : null}
      </Zones>
      {deleting ? (
        <ProjectDeleteDialog
          project={project}
          counts={{
            folders: overview?.folders ?? 0,
            slides: overview?.slides ?? 0,
            resultSets: overview?.result_sets ?? 0,
            tasks: tasks.length,
          }}
          toast={toast}
          onClose={() => setDeleting(false)}
        />
      ) : null}
      {askedToAdd && editable ? (
        <AddPersonDialog project={project} userId={addPerson} toast={toast} onClose={closeModal} />
      ) : null}
      <AddClassModal
        open={addClass && editable}
        projectCode={project.code}
        taken={classes}
        saving={setClasses.isPending}
        error={classError}
        onClose={() => {
          setClassError(null);
          closeModal();
        }}
        onAdd={addNewClass}
      />
    </div>
  );
}
