import { Trans, useLingui } from "@lingui/react/macro";
import type { Project, ResultSet, SlideRow as SlideRowData } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Checkbox } from "@parfocal/ui/components/checkbox";
import { Icon } from "@parfocal/ui/components/icon";
import { Person, type PersonSubTone } from "@parfocal/ui/components/person";
import { TableCell, TableRow } from "@parfocal/ui/components/table";
import { CategoryTag, ResultSetTag } from "@parfocal/ui/components/tag";
import { TextLink } from "@parfocal/ui/components/text-link";
import { cn } from "@parfocal/ui/lib/utils";
import { Link, useNavigate } from "@tanstack/react-router";
import { memo, useRef } from "react";
import { SlideViewers } from "../../presence/viewing-now.tsx";
import { slideLink } from "../../shell/slide-link.ts";
import { useCanRunModels } from "../../viewer/start-task-with-slide.tsx";
import { dotJoin } from "../format.ts";
import { ReviewedThumb } from "../reviewed-mark.tsx";
import { usePeople } from "./people.ts";
import { useSlideDraggable } from "./slide-drag.ts";
import { reviewersOf } from "./slide-reviews.ts";
import { SlideRowMenu } from "./slide-row-menu.tsx";

const reviewLook: Record<string, { text: string; tone: PersonSubTone }> = {
  submitted: { text: "submitted", tone: "ok" },
  "in-review": { text: "in review", tone: "accent" },
  assigned: { text: "assigned", tone: "faint" },
};

export type ProjectSlide = SlideRowData & {
  file: string;
  stain: string;
  remote: string | null;
  folder: { id: string; name: string } | null;
};

export const slideTitle = (slide: ProjectSlide) => `${slide.label} · ${slide.stain}`;

export const withVersion = (name: string, version: string | null) =>
  version ? `${name} ${version}` : name;

export const setName = (set: Pick<ResultSet, "name" | "model_version">) =>
  withVersion(set.name.split(" ")[0] ?? set.name, set.model_version);

export const checkHit =
  "-m-1 flex min-h-6 min-w-6 flex-none cursor-pointer items-center justify-center";

export type SlideRowActions = {
  readonly check: (id: string, on: boolean) => void;
  readonly edit: (slide: ProjectSlide) => void;
  readonly move: (slide: ProjectSlide) => void;
  readonly moveToProject: (slide: ProjectSlide) => void;
  readonly remove: (slide: ProjectSlide) => void;
  readonly dragStart: (slide: ProjectSlide) => void;
  readonly dragEnd: () => void;
};

type RowProps = Parameters<typeof PlainSlideRow>[0];

function PlainSlideRow({
  project,
  slide,
  checked,
  sets,
  viewers,
  expanded,
  owner,
  moving,
  actions,
}: {
  project: Project;
  slide: ProjectSlide;
  checked: boolean;
  sets: ResultSet[];
  viewers: string[];
  expanded: boolean;
  owner: boolean;
  moving: boolean;
  actions: SlideRowActions;
}) {
  const { t } = useLingui();
  const mayRun = useCanRunModels(project.id);

  const navigate = useNavigate();
  const people = usePeople();
  const own = slide.result_sets.flatMap((ref) => sets.filter((set) => set.id === ref.id));
  const target = slideLink({ projectId: project.id, slideId: slide.id });
  const open = () => void navigate(target);
  const toggle = () =>
    void navigate({
      to: "/projects/$projectId",
      params: { projectId: project.id },
      search: { tab: "slides", sets: expanded ? undefined : slide.id },
    });
  const rowRef = useRef<HTMLTableRowElement>(null);
  useSlideDraggable(
    rowRef,
    { id: slide.id },
    owner ? { onStart: () => actions.dragStart(slide), onEnd: actions.dragEnd } : undefined,
  );
  return (
    <TableRow
      ref={rowRef}
      data-testid="slide-row"
      data-filed={slide.folder !== null}
      className={cn(
        "group cursor-pointer [&>td]:px-4 [&>td]:py-(--density-list-row-y) [&>td]:whitespace-normal",
        expanded && "border-b-transparent [&>td]:bg-surf-hl",
        moving && "opacity-40",
      )}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("label") !== null) return;
        open();
      }}
    >
      <TableCell>
        <span
          data-testid="slide-name-cell"
          className="flex min-w-36 flex-wrap items-center gap-x-2 gap-y-1"
        >
          <label className={checkHit}>
            <Checkbox
              aria-label={t`Select ${slideTitle(slide)}`}
              checked={checked}
              onCheckedChange={(on) => actions.check(slide.id, on)}
            />
          </label>
          <Link
            {...target}
            data-testid="slide-link"
            draggable={false}
            onClick={(event) => event.stopPropagation()}
            className="flex min-w-40 flex-1 items-center gap-3 text-inherit no-underline"
          >
            <ReviewedThumb
              slide={slide}
              title={slideTitle(slide)}
              className="h-7.5 w-11 flex-none overflow-hidden rounded-md border border-line"
            />
            <span className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-0.5">
              <b
                data-testid="slide-title"
                title={slideTitle(slide)}
                className="font-semibold [overflow-wrap:anywhere] text-fg"
              >
                {slideTitle(slide)}
              </b>
              <small
                title={slide.file}
                className="max-w-70 truncate font-mono text-caption text-fg-faint"
              >
                {slide.file}
              </small>
            </span>
          </Link>
          <SlideViewers viewers={viewers} />
          {slide.remote ? (
            <CategoryTag
              tone="info"
              icon="link"
              title={t`Read in place from ${slide.remote}. Nothing copied.`}
            >
              <Trans>remote</Trans>
            </CategoryTag>
          ) : null}
        </span>
      </TableCell>
      <TableCell>
        {own.length > 0 ? (
          <button
            type="button"
            title={t`${expanded ? "Hide" : "Show"} the result sets of this slide`}
            aria-expanded={expanded}
            onClick={(event) => {
              event.stopPropagation();
              toggle();
            }}
            className="-m-1 inline-flex max-w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-ctl text-left border-0 bg-transparent p-1 text-fg-dim hover:bg-[color-mix(in_srgb,var(--fg)_6%,transparent)]"
          >
            {own.map((set) => (
              <ResultSetTag
                key={set.id}
                wrap
                source={set.source === "import" ? "imported" : "run"}
                title={`${withVersion(set.name, set.model_version)} · ${set.source === "import" ? t`imported from ${set.source_file ?? "a file"}` : "run here"}`}
                data-testid="result-set-chip"
              >
                {setName(set)}
              </ResultSetTag>
            ))}
            <Icon name={expanded ? "down" : "next"} />
          </button>
        ) : (
          <span className="inline-flex items-center gap-2.5">
            <span>
              <Trans>No results yet</Trans>
            </span>
            {mayRun ? (
              <TextLink
                className="min-h-6"
                render={
                  <Link
                    to="/projects/$projectId/run-model"
                    params={{ projectId: project.id }}
                    search={{ slides: [slide.id] }}
                    onClick={(event) => event.stopPropagation()}
                  />
                }
              >
                <Trans>Run a model</Trans>
              </TextLink>
            ) : null}
          </span>
        )}
      </TableCell>
      <TableCell>
        {slide.reviews.length > 0 ? (
          <span className="flex flex-wrap gap-x-5.5 gap-y-1.5">
            {reviewersOf(slide.reviews).map((review) => (
              <span key={review.user_id}>
                <Person
                  person={people.byId(review.user_id)}
                  size={22}
                  subTone={reviewLook[review.state]?.tone ?? "faint"}
                  sub={dotJoin([
                    reviewLook[review.state]?.text ?? review.state,
                    review.tasks > 1 ? `${review.tasks} tasks` : null,
                  ])}
                />
              </span>
            ))}
          </span>
        ) : (
          <span>
            <Trans>Nobody yet</Trans>
          </span>
        )}
      </TableCell>
      <TableCell className="w-px whitespace-nowrap">
        <span
          data-testid="slide-actions"
          className="flex flex-nowrap items-center justify-end gap-1.5"
        >
          <SlideRowMenu
            slideTitle={slideTitle(slide)}
            filed={slide.folder !== null}
            onEdit={owner ? () => actions.edit(slide) : undefined}
            onMove={owner ? () => actions.move(slide) : undefined}
            onMoveToProject={owner ? () => actions.moveToProject(slide) : undefined}
            onDelete={owner ? () => actions.remove(slide) : undefined}
          />
          <Button
            size="sm"
            className="shrink-0"
            nativeButton={false}
            render={<Link {...target} onClick={(event) => event.stopPropagation()} />}
          >
            <Trans>Open</Trans>
          </Button>
        </span>
      </TableCell>
    </TableRow>
  );
}

const sameRow = (before: RowProps, after: RowProps) =>
  (Object.keys(after) as (keyof RowProps)[]).every((key) =>
    key === "viewers" ? before.viewers.join() === after.viewers.join() : before[key] === after[key],
  );

export const SlideRow = memo(PlainSlideRow, sameRow);
