import { type eventWithTime, Replayer } from "rrweb";
import "rrweb/dist/style.css";
import { createPictureCache, type PartLoader } from "./picture-cache.ts";
import { withStudyThumbs } from "./replay-thumbs.ts";
import {
  marksAt,
  type PictureMark,
  partsAhead,
  pictureMarks,
  picturesStopped,
  stoppedAt,
} from "./slide-frames.ts";
import { durationOf, startOf, type TraceEvent } from "./trace-model.ts";

export type PicturesState = "shown" | "loading" | "missing" | "stopped";

export type ScreenPlayer = {
  show: (time: number) => void;
  play: (time: number, speed: number) => void;
  pause: () => void;
  time: () => number;
  draw: (time: number) => void;
  pictureBytes: () => number;
  destroy: () => void;
};

const customEvent = 5;

const marker = (timestamp: number) => ({
  type: customEvent,
  timestamp,
  data: { tag: "edge", payload: {} },
});

async function decodedUrl(picture: Blob): Promise<string> {
  const url = URL.createObjectURL(picture);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return url;
}

const followMs = 5000;
const aheadMs = 20_000;
const partsReadAhead = 4;

export function createScreenPlayer(
  root: HTMLElement,
  events: TraceEvent[],
  loadPart: PartLoader,
  report: {
    resized: (width: number, height: number) => void;
    pictures: (state: PicturesState) => void;
  },
): ScreenPlayer {
  const origin = startOf(events);
  const total = durationOf(events);
  const marks = pictureMarks(events);
  const stops = picturesStopped(events);
  const loads = events.flatMap((event) => (event.k === "load" ? [event.t - origin] : []));
  const page = events.flatMap((event) =>
    event.k === "screen" ? [{ ...withStudyThumbs(event.event), timestamp: event.t }] : [],
  );
  const replayer = new Replayer(
    [marker(origin), ...page, marker(origin + total)] as eventWithTime[],
    { root, mouseTail: false, pauseAnimation: false, showWarning: false },
  );
  replayer.on("resize", (size) => {
    const { width, height } = size as { width: number; height: number };
    report.resized(width, height);
  });
  const wanted = new WeakMap<Node, PictureMark>();
  const painted = new WeakMap<Node, PictureMark>();
  const urls = new Map<number, string>();
  let latest = 0;
  let pace = 1;
  let said: PicturesState | undefined;
  let closed = false;

  const say = (state: PicturesState) => {
    if (state === said) return;
    said = state;
    report.pictures(state);
  };

  const release = (canvas: number) => {
    const url = urls.get(canvas);
    if (url !== undefined) URL.revokeObjectURL(url);
    urls.delete(canvas);
  };

  const clear = (canvas: HTMLCanvasElement, id: number) => {
    canvas.style.background = "";
    painted.delete(canvas);
    release(id);
    delete root.dataset["slideFrame"];
  };

  const paint = (canvas: HTMLCanvasElement, mark: PictureMark, url: string) => {
    canvas.style.background = `url("${url}") 0 0 / 100% 100% no-repeat`;
    release(mark.canvas);
    urls.set(mark.canvas, url);
    painted.set(canvas, mark);
    root.dataset["slideFrame"] = String(mark.at);
  };

  const follows = (before: PictureMark | undefined, mark: PictureMark) =>
    before !== undefined && mark.at >= before.at && mark.at - before.at <= followMs * pace;

  const show = (node: HTMLCanvasElement, mark: PictureMark, picture: Blob) => {
    if (wanted.get(node) === mark) return;
    wanted.set(node, mark);
    void decodedUrl(picture).then(
      (url) => {
        if (closed || wanted.get(node) !== mark) URL.revokeObjectURL(url);
        else {
          paint(node, mark, url);
          draw(latest);
        }
      },
      () => undefined,
    );
  };

  const cache = createPictureCache({ load: loadPart, changed: () => draw(latest) });

  const draw = (time: number) => {
    if (closed) return;
    latest = time;
    const stopped = stoppedAt(stops, loads, time);
    const shown = marksAt(marks, loads, time).flatMap((mark) => {
      const node = replayer.getMirror().getNode(mark.canvas);
      return node?.nodeName === "CANVAS" ? [{ mark, node: node as HTMLCanvasElement }] : [];
    });
    if (stopped) {
      for (const { mark, node } of shown) {
        wanted.delete(node);
        clear(node, mark.canvas);
      }
      cache.want([]);
      say("stopped");
      return;
    }
    cache.want([
      ...new Set([
        ...shown.map(({ mark }) => mark.part),
        ...partsAhead(marks, time, aheadMs * pace, partsReadAhead),
      ]),
    ]);
    let state: PicturesState = "shown";
    for (const { mark, node } of shown) {
      if (painted.get(node) === mark) continue;
      if (!follows(painted.get(node), mark)) clear(node, mark.canvas);
      const found = cache.picture(mark);
      if (found.state === "ready") show(node, mark, found.picture);
      else {
        wanted.delete(node);
        clear(node, mark.canvas);
      }
      if (!painted.has(node)) state = found.state === "missing" ? "missing" : "loading";
    }
    say(state);
  };

  const within = (time: number) => Math.min(Math.max(0, time), total);

  return {
    show: (time) => {
      pace = 1;
      replayer.pause(within(time));
      draw(time);
    },
    play: (time, speed) => {
      pace = speed;
      replayer.setConfig({ speed });
      replayer.play(within(time));
      draw(time);
    },
    pause: () => replayer.pause(),
    time: () => replayer.getCurrentTime(),
    draw,
    pictureBytes: cache.bytes,
    destroy: () => {
      closed = true;
      cache.close();
      replayer.destroy();
      for (const url of urls.values()) URL.revokeObjectURL(url);
    },
  };
}
