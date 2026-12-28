import { Trans, useLingui } from "@lingui/react/macro";
import { PageTitle } from "@parfocal/ui/components/page-header";
import { SkeletonPanel } from "@parfocal/ui/components/skeleton";
import type { ReactNode } from "react";
import { failedToLoad, LoadFailed } from "./load-failed.tsx";

type PlaceholderProps = {
  title: string;
  builtBy: string;
  route: Record<string, unknown>;
  children?: ReactNode;
};

export function Placeholder({ title, builtBy, route, children }: PlaceholderProps) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 p-8">
      <header className="flex flex-col gap-1">
        <PageTitle>{title}</PageTitle>
        <p className="text-fg-dim text-body">
          <Trans>Placeholder. The screen is built by {builtBy}.</Trans>
        </p>
      </header>
      <pre className="rounded-md border border-line bg-chrome p-3 text-fg-dim text-caption">
        {JSON.stringify(route, null, 2)}
      </pre>
      {children}
    </main>
  );
}

type QueryStateProps = {
  sections?: number;
  label: string;
  query: Parameters<typeof failedToLoad>[0];
  children: ReactNode;
};

export function QueryState({ label, query, sections = 4, children }: QueryStateProps) {
  const { t } = useLingui();

  if (failedToLoad(query)) {
    return (
      <LoadFailed
        className="m-3"
        title={<Trans>Could not load {label}.</Trans>}
        queries={[query]}
      />
    );
  }
  if (query.isPending) return <SkeletonPanel label={t`Loading ${label}`} sections={sections} />;
  return <section aria-label={label}>{children}</section>;
}

export function okData<Response extends { status: number; data: unknown }>(
  response: Response | undefined,
): Extract<Response, { status: 200 }>["data"] | undefined {
  return response?.status === 200
    ? (response as Extract<Response, { status: 200 }>).data
    : undefined;
}
