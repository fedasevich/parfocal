import { type ProjectClass, useListProjectClasses } from "@parfocal/api-client";
import { okData } from "../screens/placeholder.tsx";

const classRetryMs = 2000;
const classRetryLimit = 5;

export function useProjectClassList(projectId: string | undefined): readonly ProjectClass[] | null {
  const listed = useListProjectClasses(projectId ?? "", {
    query: {
      enabled: projectId !== undefined,
      retry: (failures) => failures < classRetryLimit,
      retryDelay: (failures) => classRetryMs * 2 ** failures,
    },
  });
  return okData(listed.data) ?? null;
}
