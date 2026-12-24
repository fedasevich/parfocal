type Json = Record<string, unknown>;

type PageNode = { tag: string; attributes: Json; parent: number | undefined };

export type RecordedImage = { canvas: number; host: string; base64: string; bytes: Uint8Array };

export type RecordingReport = {
  leaks: string[];
  strayImages: string[];
  images: RecordedImage[];
};

const slideHost = "slide-host";
const dataUrl = /data:([\w./+-]*)((?:;[\w=.-]+)*?)(;base64)?,([^"')\s]*)/g;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : []);

const latin1 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("latin1");
const decoded = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, "base64"));

const isRaster = (bytes: Uint8Array): boolean => {
  const head = latin1(bytes.subarray(0, 12));
  return (
    (head.startsWith("RIFF") && head.endsWith("WEBP")) ||
    head.startsWith("\u0089PNG") ||
    head.startsWith("\u00ff\u00d8\u00ff")
  );
};

function disguises(word: string): string[] {
  const shifted = [0, 1, 2].map((offset) => {
    const encoded = Buffer.from(" ".repeat(offset) + word).toString("base64");
    const clean = encoded.replace(/=+$/, "");
    const from = offset === 0 ? 0 : offset + 1;
    return clean.slice(from, encoded === clean ? undefined : -1);
  });
  return [word, encodeURIComponent(word), ...shifted.filter((text) => text.length >= 6)];
}

export function inspectRecording(
  events: readonly unknown[],
  words: readonly string[],
): RecordingReport {
  const report: RecordingReport = { leaks: [], strayImages: [], images: [] };
  const forms = words.flatMap((word) => disguises(word).map((form) => ({ word, form })));
  const nodes = new Map<number, PageNode>();
  let typed = "";

  const search = (text: string, where: string) => {
    for (const { word, form } of forms)
      if (text.includes(form)) report.leaks.push(`${word} in ${where}`);
  };

  const readText = (text: string, where: string) => {
    const rest = text.replace(dataUrl, (_all, type: string, _options, base64, body: string) => {
      const bytes =
        base64 === undefined
          ? new Uint8Array(Buffer.from(decodeURIComponent(body)))
          : decoded(body);
      search(latin1(bytes), `${where} (decoded ${type})`);
      if (isRaster(bytes)) report.strayImages.push(where);
      return `data:${type}`;
    });
    search(rest, where);
  };

  const readAll = (value: unknown, where: string) => {
    if (typeof value === "string") readText(value, where);
    else if (Array.isArray(value))
      value.forEach((entry, index) => {
        readAll(entry, `${where}[${index}]`);
      });
    else if (isRecord(value))
      for (const [name, entry] of Object.entries(value)) {
        search(name, `${where} key`);
        readAll(entry, `${where}.${name}`);
      }
  };

  const learn = (node: Json, parent: number | undefined) => {
    const id = Number(node["id"]);
    nodes.set(id, {
      tag: typeof node["tagName"] === "string" ? node["tagName"] : "",
      attributes: isRecord(node["attributes"]) ? node["attributes"] : {},
      parent,
    });
    for (const child of listOf(node["childNodes"])) learn(child, id);
  };

  const hostOf = (id: number): string => {
    if (nodes.get(id)?.tag !== "canvas") return "not a known canvas";
    for (let at = nodes.get(id); at !== undefined; at = nodes.get(at.parent ?? -1)) {
      const name = at.attributes["data-testid"];
      if (typeof name === "string") return name;
    }
    return "an unnamed canvas";
  };

  const readFrame = (data: Json, where: string) => {
    const id = Number(data["id"]);
    const host = hostOf(id);
    const strip = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(strip);
      if (!isRecord(value)) return value;
      if (value["rr_type"] !== "ArrayBuffer" || typeof value["base64"] !== "string")
        return Object.fromEntries(
          Object.entries(value).map(([name, entry]) => [name, strip(entry)]),
        );
      const { base64, ...others } = value;
      const bytes = decoded(base64);
      search(latin1(bytes), `${where} (decoded picture)`);
      report.images.push({ canvas: id, host, base64: base64, bytes });
      if (host !== slideHost) report.strayImages.push(`${where} from ${host}`);
      if (!isRaster(bytes)) report.leaks.push(`unknown bytes in ${where}`);
      return others;
    };
    readAll(strip(data), where);
  };

  events.forEach((event, index) => {
    if (!isRecord(event)) return;
    const where = `event ${index}`;
    if (event["k"] === "key" && typeof event["key"] === "string") {
      typed += event["key"] === "Space" ? " " : event["key"].length === 1 ? event["key"] : "";
    }
    const screen = event["k"] === "screen" && isRecord(event["event"]) ? event["event"] : undefined;
    const data = screen !== undefined && isRecord(screen["data"]) ? screen["data"] : undefined;
    if (screen?.["type"] === 2 && isRecord(data?.["node"])) {
      nodes.clear();
      learn(data["node"], undefined);
    }
    if (screen?.["type"] === 3 && data?.["source"] === 0)
      for (const add of listOf(data["adds"]))
        if (isRecord(add["node"])) learn(add["node"], Number(add["parentId"]));
    if (screen?.["type"] === 3 && data?.["source"] === 9) readFrame(data, where);
    else readAll(event, where);
  });
  search(typed, "the logged keys");
  return report;
}
