import { useLingui } from "@lingui/react/macro";
import { Loader } from "@parfocal/ui/components/loader";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { useEverySlide } from "../every-slide.ts";
import { NotFoundPage } from "../shell/issue-pages.tsx";
import { slidePath } from "../shell/slide-link.ts";

export function SlideAddressCheck({
  projectId,
  slideId,
  search,
  children,
}: {
  projectId: string;
  slideId: string;
  search: Record<string, unknown>;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const navigate = useNavigate();
  const inProject = useEverySlide({ project_id: projectId });
  const missing = inProject.complete && !inProject.slides?.some((slide) => slide.id === slideId);
  const everywhere = useEverySlide({}, { enabled: missing });
  const elsewhere = everywhere.slides?.find((slide) => slide.id === slideId);
  const ownProject = elsewhere?.project.id;
  useEffect(() => {
    if (ownProject === undefined || ownProject === projectId) return;
    void navigate({
      to: slidePath,
      params: { projectId: ownProject, slideId },
      search: search as never,
      replace: true,
    });
  }, [ownProject, projectId, slideId, search, navigate]);
  if (!missing) return children;
  if (everywhere.isPending) return <Loader label={t`Opening the slide`} size="page" />;
  if (elsewhere !== undefined)
    return ownProject === projectId ? (
      children
    ) : (
      <Loader label={t`Opening the slide`} size="page" />
    );
  if (everywhere.more) return <Loader label={t`Opening the slide`} size="page" />;
  if (!everywhere.complete) return children;
  return <NotFoundPage />;
}
