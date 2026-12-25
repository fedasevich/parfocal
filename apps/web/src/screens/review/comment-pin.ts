import type { Camera } from "./slide-still.tsx";

export type Pin = { x: number; y: number };

type Size = { width: number; height: number };

type Point = { x: number; y: number };

export const clickSlop = 4;

export const isClick = (from: Point, to: Point) =>
  Math.hypot(to.x - from.x, to.y - from.y) < clickSlop;

const tenth = (value: number) => Math.round(value * 10) / 10;

export const slidePoint = (camera: Camera, size: Size, at: Point): Pin => ({
  x: tenth(camera.x + (at.x - size.width / 2) / camera.scale),
  y: tenth(camera.y + (at.y - size.height / 2) / camera.scale),
});

export const pinOnScreen = (camera: Camera, size: Size, pin: Pin): Point => ({
  x: (pin.x - camera.x) * camera.scale + size.width / 2,
  y: (pin.y - camera.y) * camera.scale + size.height / 2,
});

export const pinTitle = (text: string) => {
  const line = text.trim().split("\n")[0]?.trim() ?? "";
  return line.length > 120 ? `${line.slice(0, 119)}…` : line;
};
