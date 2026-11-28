import { useLingui } from "@lingui/react/macro";
import { Button } from "@parfocal/ui/components/button";
import { Icon } from "@parfocal/ui/components/icon";
import { Keycap } from "@parfocal/ui/components/keycap";
import { useState } from "react";
import { useBindings } from "../keys/personal-keys.ts";
import type { Fired } from "../keys/registry.ts";
import { useHotkeys } from "../keys/use-hotkeys.ts";
import { inLayer } from "../screens/review/answer-keys.ts";

export function useTypeBarHidden(
  slideId: string,
  enabled: boolean,
): [boolean, (next: boolean) => void] {
  const [hiddenOn, setHiddenOn] = useState<string | null>(null);
  const hidden = hiddenOn === slideId;
  const set = (next: boolean) => setHiddenOn(next ? slideId : null);
  const bindings = useBindings(["review"], ["dtypebar"], enabled);
  useHotkeys(bindings, (fired: Fired) => {
    if (fired.phase === "press" && !inLayer()) set(!hidden);
  });
  return [hidden, set];
}

export function ShowTypeBarButton({ onShow }: { onShow: () => void }) {
  const { t } = useLingui();
  return (
    <div data-testid="show-type-bar" className="flex">
      <Button size="sm" onClick={onShow}>
        <Icon name="eye" />
        {t`Show the type bar`}
        <Keycap action="dtypebar" keys="⇧B" size="sm" />
      </Button>
    </div>
  );
}
