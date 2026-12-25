import type { ReviewObject } from "@parfocal/api-client";

export const scoreOf = (object: Pick<ReviewObject, "score">) => object.score ?? 0;
