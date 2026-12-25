import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../src/components/loader.tsx", import.meta.url), "utf8");
const markSource = readFileSync(
  new URL("../src/components/brand-mark.tsx", import.meta.url),
  "utf8",
);
const css = readFileSync(new URL("../src/styles/globals.css", import.meta.url), "utf8");

test("the loader is a status with a label for screen readers", () => {
  assert.match(source, /role="status"/);
  assert.match(source, /<span className="sr-only">\{label\}<\/span>/);
});

test("the loader has inline, block and page sizes", () => {
  assert.match(source, /"inline" \| "block" \| "page"/);
});

test("the one animation has keyframes and is switched off for reduced motion", () => {
  assert.match(css, /@keyframes pf-breathe\b/);
  assert.match(markSource, /animationName: "pf-breathe"/);
  assert.match(markSource, /motion-reduce:\[animation:none\]/);
});

test("the loader draws the shared mark and names the product on the page size", () => {
  assert.match(source, /<BrandMark /);
  assert.match(
    source,
    /\{size === "page" \? \(\s*<span[^>]*>\s*<Trans>Parfocal<\/Trans>\s*<\/span>\s*\) : null\}/,
  );
});
