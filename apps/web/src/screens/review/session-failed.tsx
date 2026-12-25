import { Trans } from "@lingui/react/macro";
import { type Loaded, LoadFailed } from "../load-failed.tsx";

export function SessionFailed({ queries }: { queries: readonly Loaded[] }) {
  return (
    <main className="grid h-dvh place-items-center bg-page p-6 text-fg">
      <LoadFailed title={<Trans>The review could not load</Trans>} queries={queries} />
    </main>
  );
}
