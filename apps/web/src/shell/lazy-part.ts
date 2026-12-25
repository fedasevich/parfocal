import { lazy } from "react";
import { loadThroughDrops } from "./stale-chunks.ts";

export const lazyPart: typeof lazy = (load) => lazy(() => loadThroughDrops(load));
