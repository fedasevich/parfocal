import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { characterCount, TextAreaInput } from "@parfocal/ui/components/form-field";
import { Zone } from "@parfocal/ui/components/zone";
import { useIsMutating } from "@tanstack/react-query";
import { useState } from "react";

export const protocolLimit = 20000;

export function ProtocolZone({
  protocol,
  editable,
  onSave,
}: {
  protocol: string;
  editable: boolean;
  onSave: (protocol: string) => void;
}) {
  const { t } = useLingui();
  const [draft, setDraft] = useState(protocol);
  const saving = useIsMutating() > 0;
  const changed = draft.trim() !== protocol.trim();
  return (
    <Zone
      title={t`Protocol`}
      sub={t`The study aim, methods and class rules that every round of this project shares.`}
    >
      <div className="grid gap-2" data-testid="project-protocol">
        {editable ? (
          <>
            <TextAreaInput
              aria-label={t`Protocol`}
              rows={8}
              maxLength={protocolLimit}
              value={draft}
              placeholder={t`Aim, methods and the rules for each class`}
              onChange={(event) => setDraft(event.target.value)}
            />
            <div className="flex items-center justify-between gap-3">
              <small className="text-caption text-fg-dim">
                {characterCount(draft, protocolLimit)}
              </small>
              <Button
                size="sm"
                busy={saving}
                disabled={!changed}
                title={changed ? undefined : t`Nothing has changed yet`}
                onClick={() => onSave(draft.trim())}
              >
                <Trans>Save protocol</Trans>
              </Button>
            </div>
          </>
        ) : protocol.trim() === "" ? (
          <p className="text-body-sm text-fg-dim">
            <Trans>The owners have not written a protocol yet.</Trans>
          </p>
        ) : (
          <p className="text-body-sm whitespace-pre-wrap text-fg">{protocol}</p>
        )}
      </div>
    </Zone>
  );
}
