import { useSyncExternalStore } from "react";
import { createDeviceStore } from "../shell/device.ts";

export type LengthUnits = "auto" | "um";

const chosen = createDeviceStore("parfocal.length-units", (text) => lengthUnitsFromSetting(text));

export const lengthUnitsNow = chosen.read;

export const setLengthUnits = chosen.set;

export function useLengthUnits(): LengthUnits {
  return useSyncExternalStore(chosen.subscribe, chosen.read);
}

function grouped(value: number): string {
  const whole = String(Math.round(value));
  if (whole.length < 5) return whole;
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formatMicrons(microns: number, units: LengthUnits = lengthUnitsNow()): string {
  const tenths = Math.round(microns * 10) / 10;
  if (tenths < 100) return `${tenths.toFixed(1)} µm`;
  if (microns < 999.5 || units === "um") return `${grouped(microns)} µm`;
  return `${(microns / 1000).toFixed(2)} mm`;
}

export function formatMillimetres(
  millimetres: number,
  digits = 1,
  units: LengthUnits = lengthUnitsNow(),
): string {
  if (units === "um" || Math.abs(millimetres) < 1) return formatMicrons(millimetres * 1000, units);
  return `${millimetres.toFixed(digits)} mm`;
}

export function lengthUnitsFromSetting(value: string | null | undefined): LengthUnits {
  return value === "um" ? "um" : "auto";
}

export function applySavedLengthUnits(value: string | undefined): void {
  if (value !== undefined) setLengthUnits(lengthUnitsFromSetting(value));
}

export function formatSquareMicrons(
  microns: number,
  units: LengthUnits = lengthUnitsNow(),
): string {
  if (microns < 100) return `${microns.toFixed(1)} µm²`;
  if (microns < 999_500 || units === "um") return `${grouped(microns)} µm²`;
  return `${(microns / 1_000_000).toFixed(2)} mm²`;
}
