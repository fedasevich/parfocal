import { useLingui } from "@lingui/react/macro";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { type Loaded, LoadFailed } from "./load-failed.tsx";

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
      width={480}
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
