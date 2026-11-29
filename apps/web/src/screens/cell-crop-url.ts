export const cellCropUrl = (slideId: string, number: number) =>
  `/api/slides/${slideId}/cell-crops/${number}`;

const missingCrops = new Set<string>();

export const cropMissing = (url: string) => missingCrops.has(url);

export const markCropMissing = (url: string) => {
  missingCrops.add(url);
};
