import { listProjectClasses, type ProjectClass } from "@parfocal/api-client";
import { useEffect, useState } from "react";

const classRetryMs = 2000;
const classRetryLimit = 5;

export function useProjectClassList(projectId: string | undefined): readonly ProjectClass[] | null {
  const [classes, setClasses] = useState<readonly ProjectClass[] | null>(null);
  useEffect(() => {
    if (projectId === undefined) return;
    let cancelled = false;
    let timer = 0;
    const ask = (failures: number) => {
      const again = () => {
        if (cancelled || failures >= classRetryLimit) return;
        timer = window.setTimeout(() => ask(failures + 1), classRetryMs * 2 ** failures);
      };
      void listProjectClasses(projectId).then((response) => {
        if (cancelled) return;
        if (response.status === 200) setClasses(response.data);
        else again();
      }, again);
    };
    ask(0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [projectId]);
  return classes;
}
