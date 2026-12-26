import { Trans } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Hint, Zone } from "@parfocal/ui/components/zone";

export function KeptOutlineNotice({
  object,
  onOpen,
  onDrop,
}: {
  object: string;
  onOpen: () => void;
  onDrop: () => void;
}) {
  return (
    <Zone dense highlight="warn" role="status" data-testid="kept-outline" data-object={object}>
      <p className="m-0 text-body-sm font-semibold">
        <Trans>The outline of {object} was not saved</Trans>
      </p>
      <Hint className="text-caption">
        <Trans>This browser kept your last change. Go on editing it, or discard it.</Trans>
      </Hint>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onOpen}>
          <Trans>Go on editing</Trans>
        </Button>
        <Button onClick={onDrop}>
          <Trans>Discard it</Trans>
        </Button>
      </div>
    </Zone>
  );
}
