import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { classChecker, repo, undefinedClasses } from "./class-names-scan.ts";

const roots = ["apps/web/src", "packages/ui/src", "packages/ui/stories"];

const notClasses = new Set(["border-box", "outline-shape", "accent-fill", "to-check"]);

const check = await classChecker();

const undefinedIn = (source: string) =>
  undefinedClasses(source, "sample.tsx", check).map(({ name }) => name);

const sources = roots.flatMap((root) =>
  readdirSync(new URL(root, repo), { recursive: true, encoding: "utf8" })
    .filter((path) => /\.tsx?$/.test(path) && !path.startsWith("locales"))
    .map((path) => `${root}/${path}`),
);

test("a class the theme does not define is found wherever it is written", () => {
  assert.deepEqual(undefinedIn('const a = <p className="m-0 text-danger" />;'), ["text-danger"]);
  assert.deepEqual(undefinedIn('const a = <p className={cn(bad ? "text-good" : "text-ok")} />;'), [
    "text-good",
  ]);
  assert.deepEqual(undefinedIn('const tone = { bad: "bg-surface" };'), ["bg-surface"]);
  assert.deepEqual(undefinedIn("const a = <p className={`flex ${b} hover:text-nope`} />;"), [
    "hover:text-nope",
  ]);
  assert.deepEqual(undefinedIn('const a = <p className="rounded-control p-2" />;'), [
    "rounded-control",
  ]);
});

test("defined classes, test ids and plain words are left alone", () => {
  assert.deepEqual(
    undefinedIn(
      'const a = <p data-testid="text-layer" className="group/row text-bad" title="a to-do list" />;',
    ),
    [],
  );
  assert.deepEqual(
    undefinedIn('const a = <p className={kind === "to-check" ? "p-2" : ""} />;'),
    [],
  );
});

test("every class name in the app and the kit is one the theme defines", () => {
  assert.ok(sources.length > 100);
  const found = sources.flatMap((path) =>
    undefinedClasses(readFileSync(new URL(path, repo), "utf8"), path, check)
      .filter(({ name }) => !notClasses.has(name))
      .map(({ line, name }) => `${path}:${line} ${name}`),
  );
  assert.deepEqual(found, []);
});
