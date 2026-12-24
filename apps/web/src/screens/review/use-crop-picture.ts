import { useEffect, useState } from "react";
import { cropLoaded, cropMissing, markCropLoaded, markCropMissing } from "../cell-crop-url.ts";

export type CropPicture = "loading" | "ready" | "missing";

export function useCropPicture(url: string): CropPicture {
  const [answered, setAnswered] = useState<{ url: string; state: CropPicture } | null>(null);
  useEffect(() => {
    if (cropMissing(url) || cropLoaded(url)) return;
    const image = new Image();
    image.onload = () => {
      markCropLoaded(url);
      setAnswered({ url, state: "ready" });
    };
    image.onerror = () => {
      markCropMissing(url);
      setAnswered({ url, state: "missing" });
    };
    image.src = url;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [url]);
  if (cropMissing(url)) return "missing";
  if (cropLoaded(url)) return "ready";
  return answered?.url === url ? answered.state : "loading";
}
