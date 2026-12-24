import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { drawnByHand, stillToReplace } from "./raw-tags-allowed.ts";
import { countRawTags, rawTags } from "./raw-tags-scan.ts";

const root = new URL("../src/", import.meta.url);

const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((path) =>
  path.endsWith(".tsx"),
);

const problems = (path: string) => {
  const found = countRawTags(readFileSync(new URL(path, root), "utf8"), path);
  return rawTags.flatMap((tag) => {
    const count = found[tag] ?? 0;
    const allowed = (drawnByHand[path]?.[0][tag] ?? 0) + (stillToReplace[path]?.[tag] ?? 0);
    if (count > allowed) {
      return [`${path} has ${count} <${tag}>, ${allowed} allowed, use the @parfocal/ui component`];
    }
    return count < allowed
      ? [`${path} has ${count} <${tag}>, lower its number in raw-tags-allowed.ts from ${allowed}`]
      : [];
  });
};

test("raw tags are counted, and components and words in text are not", () => {
  const source = `const a = <div title="<button>"><button /><Button /><table><input /></table></div>;`;
  assert.deepEqual(countRawTags(source, "sample.tsx"), { button: 1, table: 1, input: 1 });
});

test("no screen adds a raw button, input, select, table or textarea, and the list only shrinks", () => {
  assert.ok(files.length > 100);
  assert.deepEqual(files.flatMap(problems), []);
});

test("every file on the list exists", () => {
  const listed = [...Object.keys(drawnByHand), ...Object.keys(stillToReplace)];
  assert.deepEqual(
    listed.filter((path) => !files.includes(path)),
    [],
  );
});
