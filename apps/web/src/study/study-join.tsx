import { Trans, useLingui } from "@lingui/react/macro";
import { ApiError, useRedeemStudyLink } from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { okData } from "../screens/placeholder.tsx";
import { IssuePage } from "../shell/issue-pages.tsx";
import { freshRun, readRun, writeRun } from "./participant-run.ts";
import { joinToken } from "./study-links.ts";

type JoinState = "joining" | "gone" | "failed";

export function StudyJoin() {
  const { t } = useLingui();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const redeem = useRedeemStudyLink();
  const started = useRef(false);
  const [state, setState] = useState<JoinState>("joining");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = joinToken(window.location.hash);
    const openStudy = () => {
      window.history.replaceState(null, "", window.location.pathname);
      queryClient.clear();
      void navigate({ to: "/study" });
    };
    if (token === undefined) {
      if (readRun() !== undefined) openStudy();
      else setState("gone");
      return;
    }
    redeem.mutate(
      { data: { token } },
      {
        onSuccess: (response) => {
          const joined = okData(response);
          if (joined === undefined) {
            setState("failed");
            return;
          }
          const run = readRun();
          if (run?.code !== joined.code) writeRun({ ...freshRun(joined.code), byLink: true });
          openStudy();
        },
        onError: (error) => {
          const refused = error instanceof ApiError && error.status === 410;
          if (refused && readRun() !== undefined) openStudy();
          else {
            if (refused) window.history.replaceState(null, "", window.location.pathname);
            setState(refused ? "gone" : "failed");
          }
        },
      },
    );
  }, [navigate, queryClient, redeem]);

  return (
    <IssuePage
      testId="study-join"
      icon={state === "joining" ? "clock" : "warn"}
      title={t`Usability study`}
      happened={
        <span data-testid="study-join-status">
          {state === "joining" ? (
            <Trans>Opening your study session.</Trans>
          ) : state === "gone" ? (
            <Trans>
              This link was used already or has expired. Ask the moderator for a new one.
            </Trans>
          ) : (
            <Trans>The study could not open. Open the link again or ask the moderator.</Trans>
          )}
        </span>
      }
    />
  );
}
