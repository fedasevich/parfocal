import {
  getGetMySettingLayersQueryKey,
  type getMySettingLayersResponse,
  useGetMySettingLayers,
  useSetMySettingLayers,
} from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { okData } from "../screens/placeholder.tsx";
import { progressOf } from "./tour-progress.ts";

export function useSavedTour() {
  const queryClient = useQueryClient();
  const queryKey = getGetMySettingLayersQueryKey();
  const layers = okData(useGetMySettingLayers().data);
  const save = useSetMySettingLayers({
    mutation: { onSettled: () => void queryClient.invalidateQueries({ queryKey }) },
  });
  const progress = progressOf(layers?.personal.tour_progress);
  return {
    loaded: layers !== undefined,
    progress,
    saveProgress: (next: number) => {
      if (next === progress) return;
      queryClient.setQueryData<getMySettingLayersResponse>(queryKey, (previous) =>
        previous?.status === 200
          ? {
              ...previous,
              data: {
                ...previous.data,
                personal: { ...previous.data.personal, tour_progress: next },
              },
            }
          : previous,
      );
      save.mutate({ data: { values: { tour_progress: next } } });
    },
  };
}
