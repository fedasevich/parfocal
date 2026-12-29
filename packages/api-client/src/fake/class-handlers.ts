import { HttpResponse, http } from "msw";
import type { ProjectClass, TaxonomyChange } from "../generated/api.ts";
import { keepClasses } from "./kept-classes.ts";
import { problem } from "./slide-delete-handlers.ts";

export const setClassesHandler = (served: (projectId: string) => ProjectClass[]) =>
  http.put<{ projectId: string }>(
    "*/api/projects/:projectId/classes",
    async ({ params, request }) => {
      const { classes, before } = (await request.json()) as TaxonomyChange;
      if (before != null && JSON.stringify(before) !== JSON.stringify(served(params.projectId))) {
        return problem(
          409,
          "classes-changed",
          "The classes changed since you loaded them. Reload to see the latest",
        );
      }
      const saved = classes.map((item) => ({
        ...item,
        id: item.id ?? `${params.projectId}-class-${item.key}`,
      }));
      keepClasses(params.projectId, saved);
      return HttpResponse.json(saved);
    },
  );
