import { Trans, useLingui } from "@lingui/react/macro";
import { type SearchHit, useListProjects, useSearch } from "@parfocal/api-client";
import { EmptyLine } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { PageHeader } from "@parfocal/ui/components/page-header";
import { SearchField } from "@parfocal/ui/components/search-field";
import { SegmentedControl } from "@parfocal/ui/components/segmented-control";
import { SkeletonRows } from "@parfocal/ui/components/skeleton";
import { keyText } from "@parfocal/ui/lib/key-text";
import { type ReactNode, useEffect, useState } from "react";
import { useHintsSeen } from "../../hints/hints-seen.ts";
import { setDeveloperMode, useDeveloperMode } from "../../shell/developer-mode.ts";
import { useOverlay } from "../../shell/overlays.ts";
import { matchCommand } from "../../shell/palette-match.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import {
  hitGroups,
  hitHref,
  hitIcons,
  type SearchPageScope,
  searchScopes,
} from "../../shell/search-hits.ts";
import { useCanCreateProjects } from "../../shell/use-can-create-projects.ts";
import { plural } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { useRunnableProjects } from "../use-runnable-projects.ts";

type PaletteEntries = typeof import("../../shell/palette-commands.ts")["paletteEntries"];

function useActionSource(): PaletteEntries | undefined {
  const [source, setSource] = useState<PaletteEntries>();
  useEffect(() => {
    void import("../../shell/palette-commands.ts").then((module) =>
      setSource(() => module.paletteEntries),
    );
  }, []);
  return source;
}

type SearchState = { q: string; scope: SearchPageScope };

const rowClass =
  "grid h-auto min-h-9 grid-cols-[22px_1fr_auto] gap-2.5 px-2.5 py-2 text-left text-body font-normal text-fg";

function hitDetail(hit: SearchHit): string {
  if (hit.kind === "project" || hit.kind === "person") return "";
  return [hit.project?.code, hit.folder_name].filter(Boolean).join(" · ");
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-px">
      <h2 className="m-0 px-2.5 pt-1.5 pb-1 text-caption font-semibold text-fg-dim">
        {title} <span className="font-normal">{count}</span>
      </h2>
      {children}
    </section>
  );
}

export function SearchScreen({
  state,
  change,
}: {
  state: SearchState;
  change: (next: Partial<SearchState>) => void;
}) {
  const { t } = useLingui();

  const goTo = useGoTo();
  const overlay = useOverlay();
  const [draft, setDraft] = useState(state.q);
  const developerMode = useDeveloperMode();
  const mayCreateProjects = useCanCreateProjects();
  const hints = useHintsSeen();
  const paletteEntries = useActionSource();
  const projects = okData(useListProjects().data) ?? [];
  const trimmed = state.q.trim();
  const ready = trimmed.length >= 2;
  const onlyActions = state.scope === "actions";
  const runnable = useRunnableProjects();
  const found = useSearch(
    { q: trimmed, scope: state.scope === "actions" ? "all" : state.scope },
    { query: { enabled: ready && !onlyActions } },
  );
  const hits = ready && !onlyActions ? (okData(found.data)?.hits ?? []) : [];
  const actions =
    ready && paletteEntries && (onlyActions || state.scope === "all")
      ? paletteEntries({
          projectId: projects[0]?.id ?? "",
          runProjectId: runnable.pick(undefined),
          onSlide: false,
          developerMode,
          developerAllowed: false,
          canCreateProjects: mayCreateProjects,
          openDeveloper: () => {},
          go: (href) => void goTo(href),
          measure: () => {},
          openNotifications: () => void overlay.set("notifications"),
          setDeveloperMode,
          showAllHints: hints.showAllAgain,
        }).flatMap((entry) => {
          if (entry.group !== "Actions") return [];
          const match = matchCommand(entry.label, entry.keywords, trimmed);
          return match === null ? [] : [{ entry, score: match.score }];
        })
      : [];
  const sortedActions = actions.sort((a, b) => b.score - a.score).map(({ entry }) => entry);
  const groups = hitGroups
    .map((group) => ({
      title: group.title,
      hits: hits.filter((hit) => (group.kinds as readonly string[]).includes(hit.kind)),
    }))
    .filter((group) => group.hits.length > 0);
  const total = groups.reduce((sum, group) => sum + group.hits.length, 0) + sortedActions.length;
  return (
    <main className="flex min-h-0 flex-col gap-(--density-flow-gap) overflow-auto px-8 pt-5.5 pb-4.5 pl-7">
      <PageHeader
        title={<Trans>Search</Trans>}
        lead={<Trans>Projects, folders, slides, object IDs like T2·C145, people and actions</Trans>}
      />
      <search data-tour="search-input" className="max-w-[640px]">
        <SearchField
          size="lg"
          type="text"
          className="w-full"
          label={t`Search everything`}
          placeholder={t`Search slides, folders, IDs like T2·C145 and people`}
          value={draft}
          onValueChange={(q) => {
            setDraft(q);
            change({ q });
          }}
        />
      </search>
      <SegmentedControl
        data-tour="search-scope"
        aria-label={t`Search scope`}
        wrap
        value={state.scope}
        onValueChange={(value) => change({ scope: value as SearchPageScope })}
        options={searchScopes.map((scope) => ({ value: scope.value, label: scope.label }))}
      />
      <div aria-live="polite" className="grid max-w-[760px] gap-2" data-phi="">
        {!ready ? (
          <EmptyLine>
            <Trans>Type at least two letters to search.</Trans>
          </EmptyLine>
        ) : failedToLoad(found) && !onlyActions ? (
          <LoadFailed title={<Trans>Search could not load</Trans>} queries={[found]} />
        ) : found.isPending && !onlyActions ? (
          <SkeletonRows label={t`Searching`} rows={4} columns={2} />
        ) : total === 0 ? (
          <EmptyLine>
            <Trans>Nothing matches "{trimmed}".</Trans>
          </EmptyLine>
        ) : (
          <p className="m-0 text-body-sm text-fg-dim">{plural(total, "result")}</p>
        )}
        {groups.map((group) => (
          <Group key={group.title} title={group.title} count={group.hits.length}>
            {group.hits.map((hit) => {
              const href = hitHref(hit);
              return (
                <Button
                  key={`${hit.kind}-${hit.id}`}
                  variant="ghost"
                  block
                  disabled={href === null}
                  className={rowClass}
                  onClick={() => (href === null ? undefined : void goTo(href))}
                >
                  <Icon name={hitIcons[hit.kind]} />
                  <span>{hit.label}</span>
                  <span className="text-body-sm text-fg-dim">{hitDetail(hit)}</span>
                </Button>
              );
            })}
          </Group>
        ))}
        {sortedActions.length > 0 ? (
          <Group title={t`Actions`} count={sortedActions.length}>
            {sortedActions.map((entry) => (
              <Button key={entry.id} variant="ghost" block className={rowClass} onClick={entry.run}>
                <Icon name={entry.icon} />
                <span>{entry.label}</span>
                <span className="text-body-sm text-fg-dim">{keyText(entry.keys ?? "")}</span>
              </Button>
            ))}
          </Group>
        ) : null}
      </div>
    </main>
  );
}
