import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ApiError, confirmFreshSignIn } from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { Input } from "@parfocal/ui/components/input";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { TextLink } from "@parfocal/ui/components/text-link";
import { useState } from "react";
import { startNamedLogin } from "./sign-in-redirect.ts";
import { currentPath, rememberSigning } from "./signature-sign-in.ts";

type Problem = "empty" | "wrong" | null;

const needsOrganisation = (error: unknown) =>
  error instanceof ApiError && error.problem?.code === "sign-in-with-organisation";

export type FreshSignInFor = "signature" | "passkey";

export function FreshSignInModal({
  email,
  reason = "signature",
  onConfirmed,
  onClose,
}: {
  email: string;
  reason?: FreshSignInFor;
  onConfirmed: () => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<Problem>(null);
  const [busy, setBusy] = useState(false);
  const error =
    problem === "empty"
      ? t`Enter your password.`
      : problem === "wrong"
        ? reason === "passkey"
          ? t`That password did not work. No passkey was saved.`
          : t`That password did not work. Nothing was signed.`
        : undefined;
  const confirm = () => {
    if (!password) {
      setProblem("empty");
      return;
    }
    setBusy(true);
    confirmFreshSignIn({ password }).then(
      () => {
        setBusy(false);
        onConfirmed();
      },
      (error: unknown) => {
        setBusy(false);
        if (needsOrganisation(error)) {
          signInThroughOrganisation();
          return;
        }
        setProblem("wrong");
      },
    );
  };
  function signInThroughOrganisation() {
    const path = currentPath();
    if (reason === "signature") rememberSigning(path);
    void startNamedLogin({ returnTo: path, loginHint: email, reauth: true });
  }
  return (
    <SmallModal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={480}
      title={t`Confirm it is you`}
      subtitle={
        reason === "passkey"
          ? t`A new passkey needs a sign-in from the last 5 minutes`
          : t`A signature needs a sign-in from the last 5 minutes`
      }
      primaryLabel={reason === "passkey" ? t`Confirm` : t`Confirm and sign`}
      primaryBusy={busy}
      onPrimary={confirm}
    >
      <SmallModalZone>
        <form
          className="grid gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            confirm();
          }}
        >
          <label htmlFor="fresh-sign-in-password" className="text-body-sm font-semibold">
            <Trans>Password for {email}</Trans>
          </label>
          <Input
            id="fresh-sign-in-password"
            type="password"
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby="fresh-sign-in-note"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setProblem(null);
            }}
          />
          {error ? (
            <InlineError id="fresh-sign-in-note">{error}</InlineError>
          ) : (
            <p id="fresh-sign-in-note" className="m-0 text-body-sm text-fg-dim">
              {reason === "passkey" ? (
                <Trans>Then add the passkey on this device.</Trans>
              ) : (
                <Trans>Nothing is signed until it is checked.</Trans>
              )}
            </p>
          )}
          <TextLink onClick={signInThroughOrganisation}>
            <Trans>Sign in with your organisation instead</Trans>
          </TextLink>
        </form>
      </SmallModalZone>
    </SmallModal>
  );
}
