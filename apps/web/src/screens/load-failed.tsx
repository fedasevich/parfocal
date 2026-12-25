import { useLingui } from "@lingui/react/macro";
import {
  LoadFailed as KitLoadFailed,
  type LoadFailedProps,
} from "@parfocal/ui/components/load-failed";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";

type Loaded = {
  isPending: boolean;
  isFetching: boolean;
  isPaused: boolean;
  errorUpdateCount: number;
  data: { status: number } | undefined;
  refetch: () => Promise<unknown>;
};

export const failedToLoad = (query: Loaded) =>
  query.data?.status !== 200 && (!query.isPending || query.errorUpdateCount > 0 || query.isPaused);

export function LoadFailed({
  queries,
  ...props
}: Omit<LoadFailedProps, "busy" | "onRetry"> & { queries: readonly Loaded[] }) {
  const failed = queries.filter(failedToLoad);
  return (
    <KitLoadFailed
      busy={failed.some((query) => query.isFetching)}
      onRetry={() => void Promise.all(failed.map((query) => query.refetch()))}
      {...props}
    />
  );
}

export function LoadFailedModal({
  heading,
  title,
  queries,
  onClose,
}: {
  heading: string;
  title: string;
  queries: readonly Loaded[];
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <SmallModal
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      width={520}
      title={heading}
      showCancel={false}
      primaryLabel={t`Close`}
      onPrimary={onClose}
    >
      <SmallModalZone>
        <LoadFailed title={title} queries={queries} />
      </SmallModalZone>
    </SmallModal>
  );
}
