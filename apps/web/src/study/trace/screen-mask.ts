import { maskText } from "./trace-model.ts";

export const textFieldSelector =
  'input:not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="submit"]), textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]';

export const privateSelector = `${textFieldSelector}, select, [data-private]`;

export type ScreenEvent = { type: number; timestamp: number; data?: unknown };

export type PrivateLookup = (id: number) => boolean;

type Json = Record<string, unknown>;

const fullSnapshot = 2;
const incremental = 3;
const mutationSource = 0;
const inputSource = 5;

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

function maskNode(node: Json, isPrivate: PrivateLookup, inherited: boolean): Json {
  const masked = inherited || (typeof node["id"] === "number" && isPrivate(node["id"]));
  const result: Json = { ...node };
  if (masked && isRecord(node["attributes"]))
    result["attributes"] = maskAttributes(node["attributes"]);
  if (masked && typeof node["textContent"] === "string")
    result["textContent"] = maskText(node["textContent"]);
  if (Array.isArray(node["childNodes"]))
    result["childNodes"] = recordsOf(node["childNodes"]).map((child) =>
      maskNode(child, isPrivate, masked),
    );
  return result;
}

const idOf = (entry: Json, name: string): number => Number(entry[name] ?? -1);

function maskMutation(data: Json, isPrivate: PrivateLookup): Json {
  return {
    ...data,
    adds: recordsOf(data["adds"]).map((add) =>
      isRecord(add["node"])
        ? { ...add, node: maskNode(add["node"], isPrivate, isPrivate(idOf(add, "parentId"))) }
        : add,
    ),
    texts: recordsOf(data["texts"]).map((entry) =>
      typeof entry["value"] === "string" && isPrivate(idOf(entry, "id"))
        ? { ...entry, value: maskText(entry["value"]) }
        : entry,
    ),
    attributes: recordsOf(data["attributes"]).map((entry) =>
      isRecord(entry["attributes"]) && isPrivate(idOf(entry, "id"))
        ? { ...entry, attributes: maskAttributes(entry["attributes"]) }
        : entry,
    ),
  };
}

export function maskScreenEvent(event: ScreenEvent, isPrivate: PrivateLookup): ScreenEvent {
  const data = event.data;
  if (!isRecord(data)) return event;
  if (event.type === fullSnapshot && isRecord(data["node"]))
    return { ...event, data: { ...data, node: maskNode(data["node"], isPrivate, false) } };
  if (event.type !== incremental) return event;
  if (data["source"] === mutationSource) return { ...event, data: maskMutation(data, isPrivate) };
  if (data["source"] === inputSource && typeof data["text"] === "string")
    return { ...event, data: { ...data, text: maskText(data["text"]) } };
  return event;
}
