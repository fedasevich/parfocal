import { Trans, useLingui } from "@lingui/react/macro";
import {
  type InboxItem,
  useGetNotificationCounts,
  useGetSessionPolicy,
  useListNotificationPreferences,
  useListNotifications,
  useMarkNotificationsRead,
} from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import type { NotificationItem } from "@parfocal/ui/components/notifications-panel";
import { NotificationsSkeleton } from "@parfocal/ui/components/notifications-skeleton";
import { Popover, PopoverContent, PopoverTrigger } from "@parfocal/ui/components/popover";
import { CountBadge } from "@parfocal/ui/components/tag";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect } from "react";
import { plainReferenceText } from "../annotations/reference-token-parse.ts";
import { now } from "../clock.ts";
import { relativeTime } from "../screens/format.ts";
import { failedToLoad, LoadFailed } from "../screens/load-failed.tsx";
import { okData } from "../screens/placeholder.tsx";
import { defaultIdleLockMinutes } from "../session/lock-rules.ts";
import { detailOf, inFilter, kindIcons, payloadText, titleOf } from "./activity.ts";
import { destinations } from "./destinations.ts";
import { lazyPart } from "./lazy-part.ts";
import { chimeUnlessHeld, playChime, readStatNotice, shownInBell } from "./notification-gate.ts";
import { notificationLinker } from "./notification-links.ts";
import { useOverlay } from "./overlays.ts";
import { readingHold } from "./reading-hold.ts";
import { useGoTo } from "./router-link.tsx";

const NotificationsPanel = lazyPart(async () => ({
  default: (await import("@parfocal/ui/components/notifications-panel")).NotificationsPanel,
}));

export { payloadText };

export function useInboxRefresh() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      predicate: (query) => String(query.queryKey[0]).startsWith("/api/me/notifications"),
    });
}

const groupOf = (item: InboxItem): NotificationItem["group"] => {
  if (inFilter(item, "mentions")) return "mentions";
  if (inFilter(item, "jobs")) return "jobs";
  return "other";
};

export const toNotification = (
  item: InboxItem,
  openLink?: (link: string) => void,
): NotificationItem => {
  const quote = payloadText(item, "quote");
  const objectId = payloadText(item, "object_id");
  return {
    id: item.id,
    group: groupOf(item),
    icon: kindIcons[item.kind] ?? "bell",
    title: titleOf(item),
    detail: detailOf(item),
    quote:
      quote && objectId
        ? {
            text: openLink ? quote : plainReferenceText(quote),
            objectId,
            slide: payloadText(item, "slide_label"),
            linker: openLink ? notificationLinker(item.link, openLink) : undefined,
          }
        : undefined,
    time: relativeTime(new Date(item.created_at), now()),
    read: item.read,
    action: payloadText(item, "action"),
  };
};

function useGatedInbox() {
  const query = useListNotifications();
  const page = okData(query.data);
  const all = page?.notifications ?? [];
  const preferences = okData(useListNotificationPreferences().data) ?? [];
  const stat = readStatNotice();
  const shown = all.filter((item) => shownInBell(item, preferences, stat));
  const hiddenUnread = all.filter((item) => !item.read && !shown.includes(item)).length;
  return { shown, hiddenUnread, stat, loaded: page !== undefined, query };
}

const heardIds: { current: Set<string> | null } = { current: null };

function useStatSound() {
  const { shown, stat, loaded } = useGatedInbox();
  const policy = okData(useGetSessionPolicy().data);
  const idleMinutes = policy?.idle_lock_minutes ?? defaultIdleLockMinutes;
  useEffect(() => {
    if (!loaded) return;
    if (heardIds.current === null) {
      heardIds.current = new Set(shown.map((item) => item.id));
      return;
    }
    const held = readingHold.isHeld(Date.now(), idleMinutes);
    if (held) return;
    const fresh = chimeUnlessHeld(shown, heardIds.current, stat, held);
    for (const item of shown) heardIds.current.add(item.id);
    if (fresh.length > 0) playChime();
  }, [shown, stat, loaded, idleMinutes]);
}

function InboxPanel({ onClose }: { onClose: () => void }) {
  const { shown: inbox, loaded, query } = useGatedInbox();
  const markRead = useMarkNotificationsRead();
  const refresh = useInboxRefresh();
  const goTo = useGoTo();
  const open = async (chosen: NotificationItem) => {
    const item = inbox.find((candidate) => candidate.id === chosen.id);
    if (!item) return;
    if (!item.read) await markRead.mutateAsync({ data: { ids: [item.id] } });
    await refresh();
    onClose();
    await goTo(item.link);
  };
  const markAll = async () => {
    await markRead.mutateAsync({ data: { all: true } });
    await refresh();
  };
  if (failedToLoad(query)) {
    return (
      <div className="p-3">
        <LoadFailed title={<Trans>Notifications could not load</Trans>} queries={[query]} />
      </div>
    );
  }
  return (
    <NotificationsPanel
      items={inbox.map((item) =>
        toNotification(item, (link) => {
          onClose();
          void goTo(link);
        }),
      )}
      onOpen={(item) => void open(item)}
      onMarkAllRead={() => void markAll()}
      onSeeAll={() => {
        onClose();
        void goTo(destinations.notifications());
      }}
      onClose={onClose}
      loading={!loaded}
    />
  );
}

export function Bell() {
  const { t } = useLingui();

  const overlay = useOverlay();
  useStatSound();
  const { hiddenUnread } = useGatedInbox();
  const unread = Math.max(0, (okData(useGetNotificationCounts().data)?.unread ?? 0) - hiddenUnread);
  const isOpen = overlay.open === "notifications";
  return (
    <Popover
      open={isOpen}
      onOpenChange={(next) => void overlay.set(next ? "notifications" : undefined)}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            data-tour="bell"
            aria-label={t`Notifications, ${unread} unread`}
            title={t`Notifications: ${unread} unread. Mentions, replies, tasks and jobs`}
          />
        }
      >
        <Icon name="bell" />
        {unread > 0 ? (
          <CountBadge
            attention
            aria-hidden="true"
            className="pointer-events-none absolute top-0.5 right-px"
          >
            {unread}
          </CountBadge>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={t`Notifications`}
        className="w-110 gap-0 overflow-hidden p-0"
      >
        <Suspense fallback={<NotificationsSkeleton />}>
          <InboxPanel onClose={() => void overlay.set(undefined)} />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}
