import { Trans, useLingui } from "@lingui/react/macro";
import { useGetMe } from "@parfocal/api-client";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { canUseDeveloperMode } from "../lab/developer-access.ts";
import { setLabSetting, useLabSettings } from "../lab/lab-settings.ts";
import {
  rendererOfDeveloperScene,
  sectionOfDeveloperScene,
} from "../screens/developer/developer-data.ts";
import { DeveloperScreen } from "../screens/developer/developer-screen.tsx";
import { okData } from "../screens/placeholder.tsx";
import { developerSearch } from "../search/route-searches.ts";
import { GoHome, IssuePage } from "../shell/issue-pages.tsx";

export const Route = createFileRoute("/developer")({
  validateSearch: developerSearch,
  component: Developer,
});

function Developer() {
  const me = useGetMe();
  if (me.isPending) return null;
  if (!canUseDeveloperMode(okData(me.data))) return <DeveloperRefused />;
  return <DeveloperAllowed />;
}

function DeveloperRefused() {
  const { t } = useLingui();
  return (
    <IssuePage
      testId="developer-refused"
      icon="lock"
      title={t`Developer mode is not available`}
      happened={
        <Trans>
          The developer drawer is for researchers. Reviewers and doctors review slides without it.
        </Trans>
      }
      actions={<GoHome primary />}
    />
  );
}

function DeveloperAllowed() {
  const search = Route.useSearch();
  const lab = useLabSettings();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const section =
    search.section ?? (search.scene ? sectionOfDeveloperScene(search.scene) : "renderer");
  const renderer =
    search.renderer ?? (search.scene ? rendererOfDeveloperScene(search.scene) : lab.renderer);
  return (
    <DeveloperScreen
      section={section}
      renderer={renderer}
      onSection={(next) =>
        void navigate({
          replace: true,
          search: (previous) => ({ ...previous, scene: undefined, section: next, renderer }),
        })
      }
      onRenderer={(next) => {
        setLabSetting("renderer", next);
        void navigate({
          replace: true,
          search: (previous) => ({ ...previous, scene: undefined, section, renderer: next }),
        });
      }}
      onClose={() => {
        if (router.history.canGoBack()) router.history.back();
        else void navigate({ to: "/" });
      }}
    />
  );
}
