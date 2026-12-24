import { maskText, typedInAddress } from "./trace-model.ts";

export type TypedText = {
  type: (field: object, value: string) => void;
  hide: (text: string, address?: string) => string;
};

const shortestHidden = 3;

export function createTypedText(): TypedText {
  const fields = new Map<object, string>();
  const finished = new Set<string>();

  const hidden = (address: string) =>
    [...finished, ...fields.values(), ...typedInAddress(address)]
      .map((value) => value.trim())
      .filter((value) => value.length >= shortestHidden)
      .sort((a, b) => b.length - a.length);

  return {
    type: (field, value) => {
      const before = fields.get(field) ?? "";
      if (!value.startsWith(before)) finished.add(before);
      fields.set(field, value);
    },
    hide: (text, address = "") =>
      hidden(address).reduce(
        (shown, value) =>
          shown.includes(value) ? shown.replaceAll(value, maskText(value)) : shown,
        text,
      ),
  };
}
