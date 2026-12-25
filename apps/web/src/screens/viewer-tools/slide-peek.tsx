import { useRef } from "react";
import { useBindings, usePersonalKeys } from "../../keys/personal-keys.ts";
import { useHotkeys } from "../../keys/use-hotkeys.ts";
import { peekKeyStep } from "./peek-model.ts";

export function usePeekKey(open: boolean, onOpen: (held: boolean) => void, onClose: () => void) {
  const closing = useRef(false);
  const mode = usePersonalKeys().wholeSlide ?? "both";
  const bindings = useBindings(["viewer"], open ? ["peek", "esc"] : ["peek"]);
  useHotkeys(bindings, (fired) => {
    const next = peekKeyStep(open, closing.current, fired, mode);
    closing.current = next.closing;
    if (next.effect === "close") onClose();
    else if (next.effect === "hold") onOpen(true);
    else if (next.effect === "latch") onOpen(false);
  });
}
