import {
  createDefaultPixelSourceRegistry,
  type PixelSourceRegistry,
} from "../pixel-source/registry.ts";
import type { PixelSource, SlideIndex } from "../pixel-source/types.ts";
import { readVivChannelRegion } from "../viv/viv-channel-levels.ts";
import { readVivRegion } from "../viv/viv-levels.ts";
import { relayFetch } from "./byte-relay.ts";
import {
  type DecodeReply,
  type DecodeRequest,
  errorMessage,
  type MessageTarget,
} from "./protocol.ts";

export type DecodeWorkerScope = MessageTarget<DecodeReply, DecodeRequest>;

export function startDecodeWorker(
  scope: DecodeWorkerScope,
  registry: PixelSourceRegistry = createDefaultPixelSourceRegistry(),
): void {
  let opened: Promise<PixelSource> | null = null;
  let open: (() => Promise<PixelSource>) | null = null;

  const fail = (id: number | null, error: unknown) => {
    scope.postMessage({ type: "failed", id, message: errorMessage(error) }, []);
  };

  const start = (openSlide: () => Promise<PixelSource>): Promise<PixelSource> => {
    const opening = openSlide();
    opened = opening;
    opening.catch(() => {
      if (opened === opening) opened = null;
    });
    return opening;
  };

  scope.addEventListener("message", (event) => {
    const message = event.data;
    if (message.type === "open") {
      const { levels, index, ...request } = message.request;
      const fetch = relayFetch(message.bytes);
      open = async () => {
        const source = await registry.open({
          ...request,
          ...(index === undefined ? {} : { index: JSON.parse(index) as SlideIndex }),
          fetch,
        });
        if (levels === undefined || source.levels.length >= levels) return source;
        source.close();
        throw new Error(
          `The decode worker opened ${source.levels.length} levels where the page has ${levels}`,
        );
      };
      const opening = start(open);
      opening
        .then((source) => (source.decodeReport ? source.decodeReport() : null))
        .then(
          (report) => scope.postMessage({ type: "opened", report }, []),
          (error: unknown) => fail(null, error),
        );
      return;
    }
    const { id, region } = message;
    if (open === null) {
      fail(id, new Error("The decode worker has not opened a slide"));
      return;
    }
    (opened ?? start(open))
      .then((source) =>
        region.channel === undefined
          ? readVivRegion(source, region)
          : readVivChannelRegion(source, { ...region, channel: region.channel }),
      )
      .then(
        (tile) => scope.postMessage({ type: "tile", id, ...tile }, [tile.data.buffer]),
        (error: unknown) => fail(id, error),
      );
  });
}
