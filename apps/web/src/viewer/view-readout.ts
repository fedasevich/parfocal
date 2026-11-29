import { formatMagnification } from "@parfocal/ui/lib/magnification-bar";

export type ViewReadout = { text: string; calibrated: boolean };

export function formatScreenScale(screenPerSlide: number): string {
  if (!Number.isFinite(screenPerSlide) || screenPerSlide <= 0) return "";
  const percent = screenPerSlide * 100;
  return `${percent >= 10 ? Math.round(percent) : Number(percent.toPrecision(2))}%`;
}

export function viewReadout(magnification: number | null, zoom: number): ViewReadout {
  if (magnification !== null) return { text: formatMagnification(magnification), calibrated: true };
  return { text: formatScreenScale(2 ** zoom), calibrated: false };
}
