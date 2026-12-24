import { maskAddress, maskText } from "./trace-model.ts";

export const textFieldSelector =
  'input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]), textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

export const privateSelector = `${textFieldSelector}, select, [data-private]`;

export type ScreenEvent = { type: number; timestamp: number; data?: unknown };

export type ScreenRules = {
  isPrivate: (id: number) => boolean;
  isSlideCanvas: (id: number) => boolean;
  hideTyped: (text: string) => string;
};

type Json = Record<string, unknown>;

const fullSnapshot = 2;
const incremental = 3;
const mutationSource = 0;
const inputSource = 5;
const styleSources = new Set<unknown>([8, 13, 15]);
const canvasSource = 9;
const metaEvent = 4;

const keptAttributes = new Set([
  "class",
  "role",
  "type",
  "dir",
  "tabindex",
  "rows",
  "cols",
  "size",
  "width",
  "height",
  "viewBox",
  "d",
  "fill",
  "stroke",
  "data-private",
  "contenteditable",
  "rr_width",
  "rr_height",
  "rr_scrollLeft",
  "rr_scrollTop",
  "rr_open_mode",
]);
const droppedAttributes = new Set([
  "src",
  "srcset",
  "href",
  "xlink:href",
  "rr_dataURL",
  "_cssText",
]);
const stateValues = new Set(["", "true", "false"]);

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const recordsOf = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : []);

const picture = /data:image\/(?!svg)[\w.+-]+(?:;[\w=-]+)*;base64,[A-Za-z0-9+/=]*/g;

function withoutPictures(value: unknown): unknown {
  if (typeof value === "string")
    return value.includes("data:image/") ? value.replace(picture, "data:,") : value;
  if (Array.isArray(value)) return value.map(withoutPictures);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, entry]) => [name, withoutPictures(entry)]),
  );
}

function shownAttributes(attributes: Json, rules: ScreenRules): Json {
  const result: Json = {};
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "rr_dataURL") continue;
    const shown = withoutPictures(value);
    const plain =
      typeof shown !== "string" ||
      name === "style" ||
      name === "src" ||
      name === "_cssText" ||
      keptAttributes.has(name);
    if (plain) result[name] = shown;
    else result[name] = rules.hideTyped(name === "href" ? maskAddress(shown) : shown);
  }
  return result;
}

const safeCss = (css: string): string =>
  css
    .replace(/--[\w-]+\s*:[^;]*(?:;|$)/g, "")
    .replace(/(["']).*?\1/g, '""')
    .replace(/url\([^)]*\)/g, "none");

function maskedStyle(style: unknown): unknown {
  if (typeof style === "string") return safeCss(style);
  if (!isRecord(style)) return style;
  return Object.fromEntries(
    Object.entries(style)
      .filter(([name]) => !name.startsWith("--"))
      .map(([name, value]) => [name, typeof value === "string" ? safeCss(value) : value]),
  );
}

export function maskAttributes(attributes: Json): Json {
  const result: Json = {};
  for (const [name, value] of Object.entries(attributes)) {
    if (droppedAttributes.has(name)) continue;
    if (name === "style") result[name] = maskedStyle(value);
    else if (typeof value !== "string" || keptAttributes.has(name) || stateValues.has(value))
      result[name] = value;
    else result[name] = maskText(value);
  }
  return result;
}

function maskNode(node: Json, rules: ScreenRules, inherited: boolean, inStyle = false): Json {
  const masked = inherited || (typeof node["id"] === "number" && rules.isPrivate(node["id"]));
  const result: Json = { ...node };
  if (isRecord(node["attributes"]))
    result["attributes"] = masked
      ? maskAttributes(node["attributes"])
      : shownAttributes(node["attributes"], rules);
  if (typeof node["textContent"] === "string")
    result["textContent"] = inStyle
      ? withoutPictures(node["textContent"])
      : (masked ? maskText : rules.hideTyped)(node["textContent"]);
  if (Array.isArray(node["childNodes"]))
    result["childNodes"] = recordsOf(node["childNodes"]).map((child) =>
      maskNode(child, rules, masked, node["tagName"] === "style"),
    );
  return result;
}

const idOf = (entry: Json, name: string): number => Number(entry[name] ?? -1);

function maskMutation(data: Json, rules: ScreenRules): Json {
  return {
    ...data,
    adds: recordsOf(data["adds"]).map((add) =>
      isRecord(add["node"])
        ? { ...add, node: maskNode(add["node"], rules, rules.isPrivate(idOf(add, "parentId"))) }
        : add,
    ),
    texts: recordsOf(data["texts"]).map((entry) =>
      typeof entry["value"] === "string"
        ? {
            ...entry,
            value: (rules.isPrivate(idOf(entry, "id")) ? maskText : rules.hideTyped)(
              entry["value"],
            ),
          }
        : entry,
    ),
    attributes: recordsOf(data["attributes"]).map((entry) =>
      isRecord(entry["attributes"])
        ? {
            ...entry,
            attributes: rules.isPrivate(idOf(entry, "id"))
              ? maskAttributes(entry["attributes"])
              : shownAttributes(entry["attributes"], rules),
          }
        : entry,
    ),
  };
}

export function maskScreenEvent(event: ScreenEvent, rules: ScreenRules): ScreenEvent | undefined {
  const data = event.data;
  if (!isRecord(data)) return event;
  if (event.type === fullSnapshot && isRecord(data["node"]))
    return { ...event, data: { ...data, node: maskNode(data["node"], rules, false) } };
  if (event.type === metaEvent && typeof data["href"] === "string")
    return { ...event, data: { ...data, href: maskAddress(data["href"]) } };
  if (event.type !== incremental) return event;
  const source = data["source"];
  if (source === canvasSource) return rules.isSlideCanvas(idOf(data, "id")) ? event : undefined;
  if (source === mutationSource) return { ...event, data: maskMutation(data, rules) };
  if (source === inputSource && typeof data["text"] === "string")
    return { ...event, data: { ...data, text: maskText(data["text"]) } };
  if (styleSources.has(source)) return { ...event, data: withoutPictures(data) };
  return event;
}
