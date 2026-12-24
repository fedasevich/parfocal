import { type eventWithTime, Replayer } from "rrweb";
import "rrweb/dist/style.css";
import { withStudyThumbs } from "./replay-thumbs.ts";
import { framesAt, isSlideEvent, type SlideFrame, slideFrames } from "./slide-frames.ts";
import { durationOf, startOf, type TraceEvent } from "./trace-model.ts";

export type ScreenPlayer = {
  show: (time: number) => void;
  play: (time: number, speed: number) => void;
  pause: () => void;
  time: () => number;
  draw: (time: number) => void;
  destroy: () => void;
};

const customEvent = 5;

const marker = (timestamp: number) => ({
  type: customEvent,
  timestamp,
  data: { tag: "edge", payload: {} },
});

async function decodedUrl(frame: SlideFrame): Promise<string> {
  const bytes = Uint8Array.from(atob(frame.base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: frame.type }));
  const image = new Image();
  image.src = url;
  await image.decode();
  return url;
}

export function createScreenPlayer(
  root: HTMLElement,
  events: TraceEvent[],
  resized: (width: number, height: number) => void,
): ScreenPlayer {
  const origin = startOf(events);
  const total = durationOf(events);
  const frames = slideFrames(events);
  const loads = events.flatMap((event) => (event.k === "load" ? [event.t - origin] : []));
  const page = events.flatMap((event) =>
    event.k === "screen" && !isSlideEvent(event)
      ? [{ ...withStudyThumbs(event.event), timestamp: event.t }]
      : [],
  );
  const replayer = new Replayer(
    [marker(origin), ...page, marker(origin + total)] as eventWithTime[],
    { root, mouseTail: false, pauseAnimation: false, showWarning: false },
  );
  replayer.on("resize", (size) => {
    const { width, height } = size as { width: number; height: number };
    resized(width, height);
  });
  const wanted = new WeakMap<Node, SlideFrame>();
  const urls = new Map<number, string>();

  const paint = (canvas: HTMLCanvasElement, frame: SlideFrame, url: string) => {
    canvas.style.background = `url("${url}") 0 0 / 100% 100% no-repeat`;
    const replaced = urls.get(frame.canvas);
    urls.set(frame.canvas, url);
    if (replaced !== undefined) URL.revokeObjectURL(replaced);
    root.dataset["slideFrame"] = String(frame.at);
  };

  const draw = (time: number) => {
    for (const frame of framesAt(frames, loads, time)) {
      const node = replayer.getMirror().getNode(frame.canvas);
      if (node === null || node.nodeName !== "CANVAS" || wanted.get(node) === frame) continue;
      wanted.set(node, frame);
      void decodedUrl(frame).then(
        (url) => {
          if (wanted.get(node) === frame) paint(node as HTMLCanvasElement, frame, url);
          else URL.revokeObjectURL(url);
        },
        () => undefined,
      );
    }
  };

  const within = (time: number) => Math.min(Math.max(0, time), total);

  return {
    show: (time) => {
      replayer.pause(within(time));
      draw(time);
    },
    play: (time, speed) => {
      replayer.setConfig({ speed });
      replayer.play(within(time));
      draw(time);
    },
    pause: () => replayer.pause(),
    time: () => replayer.getCurrentTime(),
    draw,
    destroy: () => {
      replayer.destroy();
      for (const url of urls.values()) URL.revokeObjectURL(url);
    },
  };
}
