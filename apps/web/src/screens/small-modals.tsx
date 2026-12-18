import { t } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { ApiError, confirmFreshSignIn, useGetMe } from "@parfocal/api-client";
import { InlineError } from "@parfocal/ui/components/banner";
import { Input } from "@parfocal/ui/components/input";
import { SmallModal, SmallModalZone } from "@parfocal/ui/components/small-modal";
import { Textarea } from "@parfocal/ui/components/textarea";
import { lazyText } from "@parfocal/ui/lib/lazy-text";
import { useEffect, useRef, useState } from "react";
import { startNamedLogin } from "../session/sign-in-redirect.ts";
import {
  currentPath,
  needsFreshSignIn,
  rememberSigning,
  takePendingSigning,
} from "../session/signature-sign-in.ts";
import { FieldNote } from "./new-task/parts.tsx";
import { okData } from "./placeholder.tsx";

export const fieldId = (field: string) => `report-field-${field.replace(/\./g, "-")}`;

export const linkButton =
  "cursor-pointer border-0 bg-transparent p-0 text-body-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-accent";

export const closeOn = (onClose: () => void) => (open: boolean) => {
  if (!open) onClose();
};

const signLabel = lazyText(() => ({
  sso: t`Sign with single sign-on`,
  typed: t`Sign with password`,
}));

export type SignDone = (ok: boolean, error?: unknown) => void;

type SignatureState = "idle" | "busy" | "fail" | "refused";

export function needsOrganisationSignIn(error: unknown): boolean {
  return error instanceof ApiError && error.problem?.code === "sign-in-with-organisation";
}

export function useSignature({
  failed,
  email,
  onSign,
}: {
  failed: boolean;
  email: string;
  onSign: (method: "sso" | "password", done: SignDone) => void;
}) {
  const { t } = useLingui();

  const me = okData(useGetMe().data);
  const [state, setState] = useState<SignatureState>(failed ? "fail" : "idle");
  const [password, setPassword] = useState<string | null>(null);
  const [stepUp, setStepUp] = useState(false);
  const [tried, setTried] = useState(false);
  const resumed = useRef(false);
  const signerEmail = me?.email || email;
  const withPassword = password !== null;
  const passwordError =
    tried && withPassword && !password
      ? t`Enter your password.`
      : state === "refused"
        ? t`That password did not work. Nothing was signed.`
        : undefined;
  const askInPlace = () => {
    setStepUp(true);
    setPassword("");
    setTried(false);
    setState("idle");
  };
  const sign = (method: "sso" | "password") =>
    onSign(method, (ok, error) => {
      if (ok) {
        resumed.current = false;
        setStepUp(false);
        setState("idle");
        return;
      }
      if (needsFreshSignIn(error) && !resumed.current) {
        askInPlace();
        return;
      }
      setState("fail");
    });
  const resume = useRef(sign);
  resume.current = sign;
  useEffect(() => {
    if (!takePendingSigning(currentPath())) return;
    resumed.current = true;
    setState("busy");
    resume.current("sso");
  }, []);
  const signWithOrganisation = () => {
    const path = currentPath();
    rememberSigning(path);
    void startNamedLogin({ returnTo: path, loginHint: signerEmail, reauth: true });
  };
  const run = () => {
    if (withPassword && !password) {
      setTried(true);
      return;
    }
    setState("busy");
    if (!withPassword) {
      sign("sso");
      return;
    }
    confirmFreshSignIn({ password: password ?? "" }).then(
      () => sign("password"),
      (error: unknown) => {
        if (needsOrganisationSignIn(error)) {
          signWithOrganisation();
          return;
        }
        setState("refused");
      },
    );
  };
  const busy = state === "busy";
  const zone = busy ? null : withPassword ? (
    <SmallModalZone title={stepUp ? t`Confirm it is you` : t`Sign with your password`}>
      <div className="grid gap-1.5">
        <label htmlFor={fieldId("pass")} className="text-body-sm font-semibold">
          <Trans>Password for {email}</Trans>
        </label>
        <Input
          id={fieldId("pass")}
          type="password"
          autoFocus
          aria-invalid={passwordError ? true : undefined}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (state === "refused") setState("idle");
          }}
        />
        <FieldNote
          error={passwordError}
          help={
            stepUp
              ? t`A signature needs a sign-in from the last 5 minutes. Nothing is signed until it is checked.`
              : t`Your password`
          }
        />
        {stepUp ? (
          <button type="button" className={linkButton} onClick={signWithOrganisation}>
            <Trans>Sign in with your organisation instead</Trans>
          </button>
        ) : null}
      </div>
    </SmallModalZone>
  ) : state === "fail" ? (
    <InlineError
      actions={
        <>
          <button type="button" className={linkButton} onClick={run}>
            <Trans>Try again</Trans>
          </button>
          <button
            type="button"
            className={linkButton}
            onClick={() => {
              setState("idle");
              setPassword("");
            }}
          >
            <Trans>Use my password instead</Trans>
          </button>
        </>
      }
    >
      <Trans>Single sign-on did not answer. Nothing was signed.</Trans>
    </InlineError>
  ) : null;
  return {
    busy,
    run,
    zone,
    label: signLabel[withPassword ? "typed" : "sso"],
    busyHint: withPassword ? t`Checking your password…` : t`Signing…`,
  };
}

export function ReasonModal({
  title,
  subtitle,
  what,
  whatLabel,
  told,
  label,
  placeholder,
  help,
  hint,
  primary,
  tooShort,
  empty,
  tried: triedFirst = false,
  busy = false,
  onClose,
  onSubmit,
}: {
  title: string;
  subtitle: string;
  what: string;
  whatLabel: string;
  told?: string;
  label: string;
  placeholder: string;
  help: string;
  hint: string;
  primary: string;
  tooShort: string;
  empty?: string;
  tried?: boolean;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const [tried, setTried] = useState(triedFirst);
  const trimmed = text.trim();
  const problem = !trimmed && empty ? empty : trimmed.length < 10 ? tooShort : undefined;
  const error = tried ? problem : undefined;
  return (
    <SmallModal
      open
      onOpenChange={closeOn(onClose)}
      title={title}
      subtitle={subtitle}
      hint={hint}
      primaryLabel={primary}
      primaryBusy={busy}
      onPrimary={() => {
        setTried(true);
        if (problem) {
          document.getElementById(fieldId("reason"))?.focus();
          return;
        }
        onSubmit(trimmed);
      }}
    >
      <div className="grid gap-1.5">
        <span className="text-body-sm font-semibold">{whatLabel}</span>
        <p className="m-0 text-body-sm text-fg">{what}</p>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={fieldId("reason")} className="text-body-sm font-semibold">
          {label}
        </label>
        <Textarea
          id={fieldId("reason")}
          rows={4}
          maxLength={300}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <FieldNote error={error} help={help} count={`${text.length} / 300`} />
      </div>
      {told ? (
        <div className="grid gap-1.5">
          <span className="text-body-sm font-semibold">
            <Trans>Who is told</Trans>
          </span>
          <p className="m-0 text-body-sm text-fg">{told}</p>
        </div>
      ) : null}
    </SmallModal>
  );
}
