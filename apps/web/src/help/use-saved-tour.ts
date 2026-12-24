import {
  getGetMySettingLayersQueryKey,
  type getMySettingLayersResponse,
  setMySettingLayers,
  useGetMySettingLayers,
  useSetMySettingLayers,
} from "@parfocal/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { okData } from "../screens/placeholder.tsx";
import { progressOf } from "./tour-progress.ts";

const mutationKey = ["save-tour-place"];
let unsaved: number | null = null;

window.addEventListener("pagehide", () => {
  if (unsaved === null) return;
  void setMySettingLayers({ values: { tour_progress: unsaved } }, { keepalive: true });
});

export function useSavedTour() {
  const queryClient = useQueryClient();
  const queryKey = getGetMySettingLayersQueryKey();
  const layers = okData(useGetMySettingLayers().data);
  const save = useSetMySettingLayers({
    mutation: {
      mutationKey,
      scope: { id: "tour-place" },
      onSettled: () => {
        if (queryClient.isMutating({ mutationKey }) > 1) return;
        unsaved = null;
        void queryClient.invalidateQueries({ queryKey });
      },
    },
  });
  const progress = progressOf(layers?.personal.tour_progress);
  return {
    loaded: layers !== undefined,
    progress,
    saveProgress: (next: number) => {
      if (next === progress) return;
      void queryClient.cancelQueries({ queryKey });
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
      unsaved = next;
      save.mutate({ data: { values: { tour_progress: next } } });
    },
  };
}
