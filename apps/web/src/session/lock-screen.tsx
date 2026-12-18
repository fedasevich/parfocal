import { t } from "@lingui/core/macro";
import { ApiError, type Me, signInWithPassword } from "@parfocal/api-client";
import { LockCard } from "@parfocal/ui/components/auth";
import { useBusy } from "@parfocal/ui/hooks/use-busy";
import { useEffect, useState } from "react";
import { personOf } from "../shell/global-shell.tsx";
import { PasskeyCancelledError, passkeysSupported, signInWithPasskey } from "./passkeys.ts";
import { startNamedLogin } from "./sign-in-redirect.ts";

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

const passwordSignInMissing = (error: unknown) => error instanceof ApiError && error.status === 404;

export default function LockScreen({
  me,
  minutes,
  reason,
}: {
  me: Me;
  minutes: number;
  reason: "idle" | "manual";
}) {
  useEffect(() => {
    document.title = "Parfocal";
  }, []);
  const [unlockError, setUnlockError] = useState<string>();
  const [unlockBusy, runUnlock] = useBusy();
  const unlockWithHostedLogin = () =>
    void startNamedLogin({ returnTo: currentPath(), loginHint: me.email, reauth: true });
  const unlock = (password: string) => {
    if (!password) {
      setUnlockError(t`Enter your password.`);
      return;
    }
    setUnlockError(undefined);
    void runUnlock(() =>
      signInWithPassword({ email: me.email ?? "", password, return_to: currentPath() }).then(
        () => window.location.assign(currentPath()),
        (error: unknown) => {
          if (passwordSignInMissing(error)) {
            unlockWithHostedLogin();
            return;
          }
          setUnlockError(t`That password did not work.`);
        },
      ),
    );
  };
  const [passkeyBusy, runPasskey] = useBusy();
  const unlockWithPasskey = () => {
    const email = me.email;
    if (!passkeysSupported() || !email) {
      setUnlockError(t`Passkeys do not work in this browser. Enter your password.`);
      return;
    }
    void runPasskey(() =>
      signInWithPasskey({ email, returnTo: currentPath() }).then(
        (landing) => window.location.assign(landing.return_to),
        (error: unknown) => {
          if (!(error instanceof PasskeyCancelledError)) {
            setUnlockError(t`The passkey did not work. Enter your password.`);
          }
        },
      ),
    );
  };
  return (
    <div className="fixed inset-0 z-[1000]">
      <LockCard
        person={personOf(me)}
        minutes={minutes}
        reason={reason}
        onUnlock={unlock}
        unlockBusy={unlockBusy}
        unlockError={unlockError}
        onPasskey={unlockWithPasskey}
        passkeyBusy={passkeyBusy}
        onLogOut={() => window.location.assign("/api/auth/logout")}
      />
    </div>
  );
}
