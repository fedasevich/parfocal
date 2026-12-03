import assert from "node:assert/strict";
import { test } from "node:test";
import {
  catalogue,
  type SettingEntry,
  type SettingKey,
} from "../src/settings/catalogue.generated.ts";
import {
  resolveSetting,
  resolveSettings,
  type SettingLayers,
  type Source,
} from "../src/settings/resolve.ts";

const keys = Object.keys(catalogue) as SettingKey[];

const other = (entry: SettingEntry): unknown => {
  switch (entry.kind) {
    case "choice":
      return (entry.options ?? []).at(-1);
    case "switch":
      return !entry.default;
    case "whole":
      return entry.minimum;
    case "id":
      return "0b0c6d3e-6a55-4d2f-9d3e-5d8d7d1c9a10";
    case "names":
      return ["Tumor first"];
    case "keys":
      return { ruler: ["R"] };
    case "alignments":
      return { "a:b": { x: 1, y: 2, zoom: 0, rotation: 15 } };
  }
};

const empty = (): SettingLayers => ({ lab: { values: {}, locked: [] }, personal: {}, device: {} });

type Combination = { lab: boolean; locked: boolean; personal: boolean; device: boolean };

const combinations: Combination[] = [false, true].flatMap((lab) =>
  [false, true].flatMap((locked) =>
    [false, true].flatMap((personal) =>
      [false, true].map((device) => ({ lab, locked, personal, device })),
    ),
  ),
);

const expected = (entry: SettingEntry, given: Combination): Source => {
  const allows = (layer: "lab" | "personal" | "device") => entry.layers.includes(layer);
  if (given.lab && given.locked && allows("lab")) return "lab-locked";
  if (given.personal && allows("personal")) return "personal";
  if (given.device && allows("device")) return "device";
  if (given.lab && allows("lab")) return "lab";
  return "default";
};

test("every key resolves in the order lab locked, personal, device, lab, default", () => {
  for (const key of keys) {
    const entry = catalogue[key];
    for (const given of combinations) {
      const layers = empty();
      const value = other(entry);
      if (given.lab) layers.lab.values[key] = value;
      if (given.locked) layers.lab.locked = [key];
      if (given.personal) layers.personal[key] = value;
      if (given.device) layers.device[key] = value;
      const resolved = resolveSetting(key, layers);
      const source = expected(entry, given);
      assert.equal(resolved.source, source, `${key} ${JSON.stringify(given)}`);
      assert.equal(resolved.value, source === "default" ? entry.default : value);
      assert.equal(resolved.locked, source === "lab-locked");
    }
  }
});

test("a locked lab value reports lab-locked", () => {
  const layers = empty();
  layers.lab = { values: { decision_cutoff: 75 }, locked: ["decision_cutoff"] };
  assert.deepEqual(resolveSetting("decision_cutoff", layers), {
    value: 75,
    source: "lab-locked",
    locked: true,
  });
});

test("an unlocked lab value reports lab as its source", () => {
  const layers = empty();
  layers.lab.values = { decision_cutoff: 75 };
  assert.deepEqual(resolveSetting("decision_cutoff", layers), {
    value: 75,
    source: "lab",
    locked: false,
  });
});

test("a value in a layer the key does not allow is ignored", () => {
  const layers = empty();
  layers.personal = { theme: "dark", decision_cutoff: 10 };
  layers.device = { decision_cutoff: 20 };
  assert.equal(resolveSetting("theme", layers).source, "default");
  assert.equal(resolveSetting("decision_cutoff", layers).value, 50);
});

test("a stale or mistyped device value falls back", () => {
  const layers = empty();
  layers.device = { theme: "sepia", slide_brightness: 400, invert_zoom: "yes" };
  assert.equal(resolveSetting("theme", layers).value, "system");
  assert.equal(resolveSetting("slide_brightness", layers).value, 100);
  assert.equal(resolveSetting("invert_zoom", layers).value, false);
});

test("resolving everything gives a value for every key", () => {
  const all = resolveSettings(empty());
  assert.deepEqual(Object.keys(all).sort(), [...keys].sort());
  for (const key of keys) assert.equal(all[key], catalogue[key].default);
});

test("the minimap resolves each of its modes and drops a stale corner or hidden", () => {
  assert.equal(resolveSetting("minimap", empty()).value, "useful");
  for (const mode of ["useful", "always", "never"] as const) {
    const resolved = resolveSetting("minimap", { ...empty(), personal: { minimap: mode } });
    assert.deepEqual([resolved.value, resolved.source], [mode, "personal"]);
  }
  for (const stale of ["corner", "hidden"]) {
    const resolved = resolveSetting("minimap", { ...empty(), personal: { minimap: stale } });
    assert.deepEqual([resolved.value, resolved.source], ["useful", "default"]);
  }
});

test("confidence wording resolves frequency and keeps words as the default", () => {
  assert.equal(resolveSetting("confidence_wording", empty()).value, "words");
  const resolved = resolveSetting("confidence_wording", {
    ...empty(),
    personal: { confidence_wording: "frequency" },
  });
  assert.deepEqual([resolved.value, resolved.source], ["frequency", "personal"]);
});
