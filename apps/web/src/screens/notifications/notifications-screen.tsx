import { Trans, useLingui } from "@lingui/react/macro";
import { useListNotifications, useMarkNotificationsRead } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { NotificationRow, NotificationsEmpty } from "@parfocal/ui/components/notifications-panel";
import { NotificationSkeletonRow } from "@parfocal/ui/components/notifications-skeleton";
import { PageHeader } from "@parfocal/ui/components/page-header";
import { useBusy } from "@parfocal/ui/hooks/use-busy";
import { useState } from "react";
import { toNotification, useInboxRefresh } from "../../shell/bell.tsx";
import { useGoTo } from "../../shell/router-link.tsx";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";

export const defaultPageSize = 25;

function NotificationsPage({
  cursor,
  size,
  onOpen,
}: {
  cursor: string | undefined;
  size: number;
  onOpen: (id: string, link: string, read: boolean) => void;
}) {
  const { t } = useLingui();
  const goTo = useGoTo();
  const [more, setMore] = useState(false);
  const query = useListNotifications({ limit: size, ...(cursor ? { cursor } : {}) });
  const page = okData(query.data);
  if (failedToLoad(query)) {
    return (
      <li className="list-none">
        <LoadFailed
          className="m-3 max-w-none"
          title={<Trans>Notifications could not load</Trans>}
          queries={[query]}
        />
      </li>
    );
  }
  if (page === undefined) {
    return (
      <li role="status" aria-label={t`Loading notifications`} className="list-none">
        <div aria-hidden="true">
          {[0, 1, 2, 3].map((row) => (
            <NotificationSkeletonRow key={row} row={row} />
          ))}
        </div>
      </li>
    );
  }
  return (
    <>
      {page.notifications.map((item) => (
        <NotificationRow
          key={item.id}
          item={toNotification(item, (link) => void goTo(link))}
          onOpen={() => onOpen(item.id, item.link, item.read)}
        />
      ))}
      {page.next_cursor && !more ? (
        <li className="px-4 py-3">
          <Button onClick={() => setMore(true)}>
            <Trans>Show older</Trans>
          </Button>
        </li>
      ) : null}
      {page.next_cursor && more ? (
        <NotificationsPage cursor={page.next_cursor} size={size} onOpen={onOpen} />
      ) : null}
    </>
  );
}

export function NotificationsScreen({ size }: { size: number }) {
  const { t } = useLingui();
  const goTo = useGoTo();
  const markRead = useMarkNotificationsRead();
  const refresh = useInboxRefresh();
  const first = okData(useListNotifications({ limit: size }).data);
  const empty = first !== undefined && first.notifications.length === 0;
  const open = async (id: string, link: string, read: boolean) => {
    if (!read) await markRead.mutateAsync({ data: { ids: [id] } });
    await refresh();
    await goTo(link);
  };
  const [markingAll, runMarkAll] = useBusy();
  const markAll = async () => {
    await markRead.mutateAsync({ data: { all: true } });
    await refresh();
  };
  return (
    <main className="flex min-h-0 flex-col gap-(--density-flow-gap) overflow-auto px-8 pt-5.5 pb-4.5 pl-7">
      <PageHeader
        title={<Trans>Notifications</Trans>}
        lead={<Trans>Every notification, read and unread, newest first</Trans>}
        actions={
          <Button
            data-tour="notifications-mark-all"
            onClick={() => void runMarkAll(markAll)}
            disabled={markRead.isPending && !markingAll}
            busy={markingAll}
          >
            <Trans>Mark all read</Trans>
          </Button>
        }
      />
      <ul
        data-tour="notifications-list"
        aria-label={t`All notifications`}
        className="m-0 max-w-[760px] list-none overflow-hidden rounded-lg border border-line p-0"
        data-phi=""
      >
        <NotificationsPage
          cursor={undefined}
          size={size}
          onOpen={(id, link, read) => void open(id, link, read)}
        />
        {empty ? (
          <NotificationsEmpty>
            <Trans>Nothing here yet</Trans>
          </NotificationsEmpty>
        ) : null}
      </ul>
    </main>
  );
}
