import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ApiError, confirmFreshSignIn } from "@parfocal/api-client";
import { Input } from "@parfocal/ui/components/input";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { useState } from "react";
import { startNamedLogin } from "./sign-in-redirect.ts";
import { currentPath, rememberSigning } from "./signature-sign-in.ts";

const linkButton =
  "cursor-pointer border-0 bg-transparent p-0 text-body-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent";

type Problem = "empty" | "wrong" | null;

const needsOrganisation = (error: unknown) =>
  error instanceof ApiError && error.problem?.code === "sign-in-with-organisation";

export function FreshSignInModal({
  email,
  onConfirmed,
  onClose,
}: {
  email: string;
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
        ? t`That password did not work. Nothing was signed.`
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
    rememberSigning(path);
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
      subtitle={t`A signature needs a sign-in from the last 5 minutes`}
      primaryLabel={t`Confirm and sign`}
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
          <p
            id="fresh-sign-in-note"
            role={error ? "alert" : undefined}
            className={error ? "m-0 text-body-sm text-bad" : "m-0 text-body-sm text-fg-dim"}
          >
            {error ?? <Trans>Nothing is signed until it is checked.</Trans>}
          </p>
          <button type="button" className={linkButton} onClick={signInThroughOrganisation}>
            <Trans>Sign in with your organisation instead</Trans>
          </button>
        </form>
      </SmallModalZone>
    </SmallModal>
  );
}
