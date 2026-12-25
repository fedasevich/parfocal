import { type Layer, LayerExtension } from "@deck.gl/core";
import type { SwipeHalf } from "../swipe.ts";

const swipeUniforms = {
  name: "swipe",
  fs: `\
layout(std140) uniform swipeUniforms {
  float edge;
  float side;
} swipe;
`,
  uniformTypes: { edge: "f32", side: "f32" },
} as const;

interface SwipeProps {
  readonly swipeSide: number;
  readonly swipeAt: number;
}

export class SwipeExtension extends LayerExtension {
  static override extensionName = "SwipeExtension";

  override getShaders(this: Layer<SwipeProps>): unknown {
    if (this.context.device.type !== "webgl") return null;
    return {
      modules: [swipeUniforms],
      inject: {
        "fs:DECKGL_FILTER_COLOR": `
  if ((gl_FragCoord.x - swipe.edge) * swipe.side < 0.0) discard;
`,
      },
    };
  }

  override draw(this: Layer<SwipeProps>): void {
    if (this.context.device.type !== "webgl") return;
    const { swipeSide, swipeAt } = this.props;
    const [width] = this.context.device.getDefaultCanvasContext().getDrawingBufferSize();
    this.setShaderModuleProps({
      swipe: { edge: swipeAt * width, side: swipeSide },
    });
  }
}

const swipe = new SwipeExtension();

export function onSwipeHalf(layers: Layer[], half: SwipeHalf | undefined): Layer[] {
  if (half === undefined) return layers;
  const props = {
    swipeSide: half.side === "right" ? 1 : -1,
    swipeAt: half.line.at,
  };
  return layers.map((layer) => {
    const known = layer.props.extensions ?? [];
    const id = `${layer.id}:${half.side}`;
    const changed: object = { ...props, id, extensions: [...known, swipe] };
    const swiped = layer.clone(changed) as Layer;
    return swiped;
  });
}
