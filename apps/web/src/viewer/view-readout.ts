import { formatMagnification, formatScreenScale } from "@parfocal/ui/lib/magnification-bar";

export type ViewReadout = { text: string; calibrated: boolean };

export function viewReadout(magnification: number | null, zoom: number): ViewReadout {
  if (magnification !== null) return { text: formatMagnification(magnification), calibrated: true };
  return { text: formatScreenScale(2 ** zoom), calibrated: false };
}

export { formatScreenScale };
