import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  type CreatedReportLink,
  type ReportLink,
  useCreateReportLink,
  useListReportLinks,
  useRevokeReportLink,
} from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Input } from "@parfocal/ui/components/input";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { StatusTag } from "@parfocal/ui/components/tag";
import { useState } from "react";
import { failedToLoad, LoadFailed } from "../load-failed.tsx";
import { okData } from "../placeholder.tsx";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const times = (count: number) => (count === 1 ? "once" : `${count} times`);

function stateOf(link: ReportLink) {
  if (link.revoked_at !== null) return { tone: "neutral", label: t`Revoked` } as const;
  if (link.expired) return { tone: "neutral", label: t`Expired` } as const;
  return { tone: "ok", label: t`Active` } as const;
}

export function ShareLinks({
  taskId,
  taskCode,
  version,
}: {
  taskId: string;
  taskCode: string;
  version: number | null;
}) {
  const { t } = useLingui();

  const [open, setOpen] = useState(false);
  const listed = useListReportLinks(taskId, { query: { enabled: open, staleTime: 0 } });
  const links = okData(listed.data) ?? [];
  const create = useCreateReportLink();
  const revoke = useRevokeReportLink();
  const [fresh, setFresh] = useState<CreatedReportLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const make = () => {
    setFailed(false);
    create.mutate(
      { taskId, data: version === null ? null : { version } },
      {
        onSuccess: (response) => {
          if (response.status === 201) setFresh(response.data);
          setCopied(false);
          void listed.refetch();
        },
        onError: () => setFailed(true),
      },
    );
  };
  const withdraw = (link: ReportLink) =>
    revoke.mutate(
      { taskId, linkId: link.id },
      {
        onSuccess: () => {
          if (fresh?.id === link.id) setFresh(null);
          void listed.refetch();
        },
        onError: () => setFailed(true),
      },
    );
  const copy = () => {
    if (!fresh) return;
    void navigator.clipboard
      ?.writeText(fresh.url)
      .then(() => setCopied(true))
      .catch(() => undefined);
  };
  return (
    <SmallModal
      open={open}
      onOpenChange={setOpen}
      width={560}
      title={t`Share ${taskCode} read-only`}
      subtitle={t`Anyone with the link sees the numbers of this report without signing in. No slides, no names and no free text. A link lasts 30 days and stays on the version it was made from.`}
      trigger={
        <Button>
          <Icon name="link" />
          <Trans>Read-only link</Trans>
        </Button>
      }
      primaryLabel={t`Make a link`}
      onPrimary={make}
      primaryBusy={create.isPending}
      cancelLabel={t`Close`}
    >
      {fresh ? (
        <SmallModalZone title={t`New link`}>
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label={t`New link`}
              value={fresh.url}
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button onClick={copy}>{copied ? t`Copied` : t`Copy`}</Button>
          </div>
          <span className="text-body-sm text-fg-dim">
            <Trans>Copy it now. Parfocal keeps only a fingerprint and cannot show it again.</Trans>
          </span>
        </SmallModalZone>
      ) : null}
      {failed ? (
        <InlineError>
          <Trans>The link could not be changed. Try again.</Trans>
        </InlineError>
      ) : null}
      <SmallModalZone title={t`Links to this report`}>
        {failedToLoad(listed) ? (
          <LoadFailed title={<Trans>The links could not load</Trans>} queries={[listed]} />
        ) : links.length === 0 ? (
          <span className="text-body-sm text-fg-dim">
            <Trans>No links yet.</Trans>
          </span>
        ) : (
          <ul aria-label={t`Report links`} className="m-0 grid list-none gap-2 p-0">
            {links.map((link) => {
              const state = stateOf(link);
              const active = state.label === "Active";
              return (
                <li
                  key={link.id}
                  className="flex items-center gap-3 rounded-ctl bg-chrome-2 px-3 py-2"
                >
                  <span className="grid min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-medium text-fg">
                      <Trans>Made {day(link.created_at)}</Trans>
                      {link.version === null ? null : (
                        <StatusTag tone="neutral">{t`Version ${link.version}`}</StatusTag>
                      )}
                      <StatusTag tone={state.tone}>{state.label}</StatusTag>
                    </span>
                    <small className="text-caption text-fg-dim">
                      {active
                        ? t`Until ${day(link.expires_at)}`
                        : t`Ended ${day(link.revoked_at ?? link.expires_at)}`}
                      {" · "}
                      {link.opened_count === 0
                        ? t`Not opened`
                        : t`Opened ${times(link.opened_count)}`}
                    </small>
                  </span>
                  {active ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={revoke.isPending && revoke.variables?.linkId !== link.id}
                      busy={revoke.isPending && revoke.variables?.linkId === link.id}
                      onClick={() => withdraw(link)}
                    >
                      <Trans>Revoke</Trans>
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </SmallModalZone>
    </SmallModal>
  );
}
