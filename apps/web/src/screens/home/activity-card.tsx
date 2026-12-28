import { Trans, useLingui } from "@lingui/react/macro";
import { type InboxItem, useListNotifications } from "@parfocal/api-client";
import { type ActivityEntry, ActivityFeed } from "@parfocal/ui/components/activity-feed";
import { SkeletonLine } from "@parfocal/ui/components/skeleton";
import { SkeletonGroup } from "@parfocal/ui/components/skeleton-layouts";
import { now } from "../../clock.ts";
import { detailOf, inFilter, kindIcons, newestFirst, titleOf } from "../../shell/activity.ts";
import { useGoTo } from "../../shell/router-link.tsx";
import { relativeTime } from "../format.ts";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";
import { SideCard } from "./cards.tsx";

const groupOf = (item: InboxItem): ActivityEntry["group"] => {
  if (inFilter(item, "mentions")) return "mentions";
  if (inFilter(item, "jobs")) return "jobs";
  return "other";
};

export const toActivityEntry = (item: InboxItem): ActivityEntry => ({
  id: item.id,
  group: groupOf(item),
  icon: kindIcons[item.kind] ?? "bell",
  title: titleOf(item),
  detail: detailOf(item),
  time: relativeTime(new Date(item.created_at), now()),
  read: item.read,
});

export function ActivityCard() {
  const goTo = useGoTo();
  const { t } = useLingui();
  const inbox = useListNotifications();
  const items = newestFirst(okData(inbox.data)?.notifications ?? []);
  if (failedToLoad(inbox)) {
    return (
      <SideCard title={t`Activity`}>
        <LoadFailed title={<Trans>Activity could not load</Trans>} queries={[inbox]} />
      </SideCard>
    );
  }
  if (inbox.isPending) {
    return (
      <SideCard title={t`Activity`}>
        <SkeletonGroup label={t`Loading activity`} className="grid h-60 content-start gap-3">
          {[90, 70, 82, 64, 76].map((width) => (
            <SkeletonLine key={width} width={`${width}%`} className="text-body-sm" />
          ))}
        </SkeletonGroup>
      </SideCard>
    );
  }
  return (
    <SideCard title={t`Activity`}>
      <ActivityFeed
        entries={items.map(toActivityEntry)}
        labels={{
          filters: t`Show activity`,
          all: t`Everything`,
          mentions: t`Mentions`,
          jobs: t`Jobs`,
          empty: t`Nothing here yet`,
          unread: t`Unread`,
        }}
        onOpen={(entry) => {
          const item = items.find((candidate) => candidate.id === entry.id);
          if (item) void goTo(item.link);
        }}
      />
    </SideCard>
  );
}
