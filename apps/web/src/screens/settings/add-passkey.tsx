import { Trans, useLingui } from "@lingui/react/macro";
import { getListPasskeysQueryKey } from "@parfocal/api-client";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FreshSignInModal } from "../../session/fresh-sign-in-modal.tsx";
import { addPasskey, PasskeyCancelledError, rememberPasskeyEmail } from "../../session/passkeys.ts";
import { needsFreshSignIn } from "../../session/signature-sign-in.ts";

export function AddPasskey({ email, notify }: { email: string; notify: (text: string) => void }) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const add = () => {
    setAdding(true);
    addPasskey().then(
      () => {
        setAdding(false);
        if (email) rememberPasskeyEmail(email);
        notify(t`Passkey saved. Next time sign in with it instead of your password`);
        void queryClient.invalidateQueries({ queryKey: getListPasskeysQueryKey() });
      },
      (error: unknown) => {
        setAdding(false);
        if (needsFreshSignIn(error)) {
          setConfirming(true);
          return;
        }
        if (!(error instanceof PasskeyCancelledError)) {
          notify(t`Could not save the passkey. Try again.`);
        }
      },
    );
  };

  return (
    <>
      <Button busy={adding} onClick={add}>
        <Icon name="key" />
        <Trans>Add a passkey</Trans>
      </Button>
      {confirming ? (
        <FreshSignInModal
          reason="passkey"
          email={email}
          onClose={() => setConfirming(false)}
          onConfirmed={() => {
            setConfirming(false);
            add();
          }}
        />
      ) : null}
    </>
  );
}
