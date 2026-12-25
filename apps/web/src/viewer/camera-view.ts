type Size = { readonly width: number; readonly height: number };

export type RememberedView = { x: number; y: number; z: number };

const wholeSlideZoom = (slide: Size, screen: Size) =>
  Math.log2(Math.min(screen.width / slide.width, screen.height / slide.height));

export function viewOfCamera(
  camera: { readonly x: number; readonly y: number; readonly zoom: number },
  slide: Size,
  screen: Size,
): RememberedView {
  return {
    x: camera.x / slide.width,
    y: camera.y / slide.height,
    z: 2 ** (camera.zoom - wholeSlideZoom(slide, screen)),
  };
}

export const zoomOfView = (z: number, slide: Size, screen: Size): number =>
  wholeSlideZoom(slide, screen) + Math.log2(z);
