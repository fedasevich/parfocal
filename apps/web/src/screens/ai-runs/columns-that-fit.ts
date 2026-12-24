import { useMedia } from "../../shell/use-media.ts";

const wide = "(min-width: 75rem)";
const medium = "(min-width: 60rem)";

export function useColumnsThatFit() {
  const roomy = useMedia(wide);
  const started = useMedia(medium);
  return { project: roomy, compute: roomy, started };
}
