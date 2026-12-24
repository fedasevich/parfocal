import { type RefObject, useEffect, useRef } from "react";
import { inLayer } from "../screens/review/answer-keys.ts";
import { isTyping } from "./registry.ts";

const openLayers = '[role="menu"], [role="listbox"], [data-testid="viewed-peek"]';

export function useEscInside(): RefObject<boolean> {
  const inside = useRef(false);
  useEffect(() => {
    const note = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      inside.current =
        isTyping(event.target) || inLayer() || document.querySelector(openLayers) !== null;
    };
    window.addEventListener("keydown", note, true);
    return () => window.removeEventListener("keydown", note, true);
  }, []);
  return inside;
}
