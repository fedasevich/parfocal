import { Trans, useLingui } from "@lingui/react/macro";
import type { ImportFailure } from "@parfocal/api-client";
import { Banner } from "@parfocal/ui/components/banner";
import { Button } from "@parfocal/ui/components/button";
import { SmallModal } from "@parfocal/ui/components/small-modal";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSlideStates } from "../../upload/use-slide-states.ts";
import { ResultProblems } from "../upload/result-problems.tsx";
import { waitsForChoices } from "../upload/result-problems-model.ts";

export function WaitingImport({
  file,
  projectId,
}: {
  file: Pick<ImportFailure, "upload_id" | "file" | "slide_label">;
  projectId: string;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const state = useSlideStates([file.upload_id])[file.upload_id];
  if (state === undefined || (!open && !waitsForChoices(state))) return null;
  const close = () => {
    setOpen(false);
    void queryClient.invalidateQueries();
  };
  return (
    <>
      <Banner
        data-testid="waiting-import"
        tone="warn"
        icon="warn"
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Trans>Answer</Trans>
          </Button>
        }
      >
        <Trans>
          <b>{file.file} waits for your answer.</b> Nothing is added to slide {file.slide_label}{" "}
          until then.
        </Trans>
      </Banner>
      <SmallModal
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={t`Finish the import of ${file.file}`}
        primaryLabel={t`Done`}
        onPrimary={close}
        onCancel={close}
      >
        <ResultProblems
          projectId={projectId}
          uploads={[
            {
              uploadId: file.upload_id,
              name: file.file,
              status: state.status,
              reason: state.reason,
              message: state.message,
            },
          ]}
        />
      </SmallModal>
    </>
  );
}
