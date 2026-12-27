import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { IconButton } from "@parfocal/ui/components/icon-button";
import { SearchField } from "@parfocal/ui/components/search-field";
import { cn } from "@parfocal/ui/lib/utils";
import { useState } from "react";
import {
  countableIds,
  type Draft,
  groupState,
  isCount,
  type SlideChoice,
  slideFits,
  type TaskData,
  withSlides,
} from "./model.ts";
import { CheckRow, fieldId, RowText, SlideThumb } from "./parts.tsx";
import { SetTags } from "./steps.tsx";

type PickerProps = {
  draft: Draft;
  data: TaskData;
  update: (change: (draft: Draft) => Draft) => void;
  short: string;
};

const touchGroups = (draft: Draft, slideIds: string[]): Draft => ({
  ...draft,
  slideIds,
  touched: { ...draft.touched, groups: true, rset: true },
});

export function SlidePicker({ draft, data, update, short }: PickerProps) {
  const { t } = useLingui();
  const [query, setQuery] = useState("");
  const pickable = (ids: string[]) =>
    isCount(draft) ? countableIds(data, draft.resultSetId, ids) : ids;
  const [open, setOpen] = useState<string[]>(() =>
    data.groups
      .filter((group) => pickable(group.slideIds).length < group.slideIds.length)
      .map((group) => group.key),
  );
  const needle = query.trim().toLowerCase();
  const byId = new Map(data.slides.map((slide) => [slide.id, slide]));
  const grouped = new Set(data.groups.flatMap((group) => group.slideIds));
  const outside = draft.slideIds.flatMap((id) => {
    const slide = byId.get(id);
    return slide && !grouped.has(id) ? [slide] : [];
  });
  const matches = (slide: SlideChoice, title: string) =>
    needle === "" || `${slide.name} ${title}`.toLowerCase().includes(needle);
  const whereOf = (slide: SlideChoice) =>
    slide.folderName ? t`Folder ${slide.folderName}` : t`Outside any folder`;
  const rows = data.groups.map((group) => ({
    group,
    slides: group.slideIds.flatMap((id) => {
      const slide = byId.get(id);
      return slide && matches(slide, group.title) ? [slide] : [];
    }),
  }));
  const shownGroups = rows.filter((row) => row.slides.length > 0);
  const shownOutside = outside.filter((slide) => matches(slide, whereOf(slide)));
  const visibleIds = [...shownGroups.flatMap((row) => row.slides), ...shownOutside].map(
    (slide) => slide.id,
  );
  const empty = visibleIds.length === 0;
  const noteSet = (slide: SlideChoice) =>
    !slideFits(draft, data, slide) ? (
      <span className="text-body-sm text-fg-dim">
        {isCount(draft) ? (
          <Trans>No finished cells, so it cannot be picked</Trans>
        ) : (
          <Trans>no {short}</Trans>
        )}
      </span>
    ) : (
      <SetTags data={data} ids={slide.sets} />
    );
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <SearchField
          type="text"
          label={t`Find a slide in the task`}
          placeholder={t`Find a slide or folder`}
          className="flex-1"
          value={query}
          onValueChange={setQuery}
        />
        <Button
          size="sm"
          disabled={empty}
          onClick={() =>
            update((current) =>
              touchGroups(current, withSlides(current.slideIds, pickable(visibleIds), true)),
            )
          }
        >
          <Trans>Select all</Trans>
        </Button>
        <Button
          size="sm"
          disabled={empty}
          onClick={() =>
            update((current) =>
              touchGroups(current, withSlides(current.slideIds, visibleIds, false)),
            )
          }
        >
          <Trans>Clear</Trans>
        </Button>
      </div>
      <div id={fieldId("groups")} tabIndex={-1} className="grid gap-0.5 outline-none">
        {shownGroups.map(({ group, slides }) => {
          const choices = pickable(group.slideIds);
          const state = groupState(draft, { ...group, slideIds: choices });
          const expanded = needle !== "" || open.includes(group.key);
          const count = group.slideIds.filter((id) => draft.slideIds.includes(id)).length;
          return (
            <div key={group.key} className="grid">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1">
                <CheckRow
                  className="min-h-11"
                  label={group.title}
                  checked={state === "all"}
                  indeterminate={state === "some"}
                  disabled={choices.length === 0}
                  onChange={() =>
                    update((current) =>
                      touchGroups(current, withSlides(current.slideIds, choices, state !== "all")),
                    )
                  }
                  end={t`${count} of ${group.slideIds.length} slides`}
                >
                  <SlideThumb slideId={group.slideIds[0]} file={group.title} />
                  <RowText title={group.title} sub={group.sub} />
                </CheckRow>
                <IconButton
                  icon="caret"
                  label={t`Show the slides of ${group.title}`}
                  size="sm"
                  className={cn(expanded && "[&_svg]:rotate-180")}
                  aria-expanded={expanded}
                  onClick={() =>
                    setOpen((current) =>
                      current.includes(group.key)
                        ? current.filter((key) => key !== group.key)
                        : [...current, group.key],
                    )
                  }
                />
              </div>
              {expanded ? (
                <div data-testid={`slides-of-${group.key}`} className="grid gap-0.5 pl-7">
                  {slides.map((slide) => (
                    <CheckRow
                      key={slide.id}
                      slideId={slide.id}
                      className="min-h-10"
                      label={slide.name}
                      checked={draft.slideIds.includes(slide.id)}
                      disabled={
                        isCount(draft) &&
                        !slideFits(draft, data, slide) &&
                        !draft.slideIds.includes(slide.id)
                      }
                      onChange={(checked) =>
                        update((current) =>
                          touchGroups(current, withSlides(current.slideIds, [slide.id], checked)),
                        )
                      }
                      end={noteSet(slide)}
                    >
                      <SlideThumb slideId={slide.id} file={slide.name} />
                      <RowText title={slide.name} />
                    </CheckRow>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {shownOutside.map((slide) => (
          <div
            key={slide.id}
            className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 pl-7"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <SlideThumb slideId={slide.id} file={slide.name} />
              <RowText title={slide.name} sub={t`${whereOf(slide)} · added`} />
            </span>
            {noteSet(slide)}
            <IconButton
              icon="close"
              label={t`Remove ${slide.name}`}
              size="sm"
              onClick={() =>
                update((current) =>
                  touchGroups(current, withSlides(current.slideIds, [slide.id], false)),
                )
              }
            />
          </div>
        ))}
        {empty && needle !== "" ? (
          <span className="text-body-sm text-fg-dim">
            <Trans>Nothing matches "{query.trim()}".</Trans>
          </span>
        ) : null}
      </div>
    </div>
  );
}
