import type { SlideLook } from "../engine/contrast.ts";

export const slideLookProp = "slideLook";

const slideLookModule = {
  name: "slideLook",
  source: `
struct SlideLookUniforms {
  gain: f32,
  offset: f32,
};

@group(0) @binding(auto) var<uniform> slideLook: SlideLookUniforms;
`,
  fs: `
layout(std140) uniform slideLookUniforms {
  float gain;
  float offset;
} slideLook;

vec3 slideLook_apply(vec3 color) {
  return min(color, vec3(1.0)) * slideLook.gain + slideLook.offset;
}
`,
  uniformTypes: { gain: "f32", offset: "f32" },
  inject: { "fs:DECKGL_FILTER_COLOR": "color.rgb = slideLook_apply(color.rgb);" },
};

const wgslTint = "colorValue * bitmap.tintColor";
const wgslLook =
  "clamp(colorValue * slideLook.gain + slideLook.offset, vec3<f32>(0.0), vec3<f32>(1.0))";

interface Shaders {
  source?: string;
  modules?: readonly object[];
}

interface LookedAtLayer {
  props: { [slideLookProp]?: SlideLook };
  state: { model?: { shaderInputs: { setProps(props: object): void } } | null };
}

interface LookedAtPrototype {
  getShaders: (this: LookedAtLayer, ...rest: unknown[]) => Shaders;
  draw: (this: LookedAtLayer, params: unknown) => unknown;
}

const patchedPrototypes = new WeakSet<object>();

export function installSlideLook(layer: { prototype: object }): void {
  const prototype = layer.prototype as LookedAtPrototype;
  if (patchedPrototypes.has(prototype)) return;
  patchedPrototypes.add(prototype);
  const { getShaders, draw } = prototype;

  prototype.getShaders = function (this: LookedAtLayer, ...rest: unknown[]) {
    const shaders = getShaders.apply(this, rest);
    if (this.props[slideLookProp] === undefined) return shaders;
    return {
      ...shaders,
      ...(shaders.source ? { source: shaders.source.replace(wgslTint, wgslLook) } : {}),
      modules: [...(shaders.modules ?? []), slideLookModule],
    };
  };

  prototype.draw = function (this: LookedAtLayer, params: unknown) {
    const look = this.props[slideLookProp];
    if (look !== undefined) {
      this.state.model?.shaderInputs.setProps({
        slideLook: { gain: look.gain, offset: look.offset },
      });
    }
    return draw.call(this, params);
  };
}
