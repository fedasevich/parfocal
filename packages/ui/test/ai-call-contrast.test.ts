import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { classColors } from "@parfocal/tokens";
import { parseHex, type Rgb, wcagContrast } from "@parfocal/tokens/colour-check";
import { isLowCertainty, typeTintShare } from "../src/lib/ai-call.ts";

const css = readFileSync(new URL("../../tokens/src/tokens.css", import.meta.url), "utf8");
const blocks = {
  dark: css.indexOf('[data-theme="dark"]'),
  light: css.indexOf('[data-theme="light"]'),
};

function token(theme: keyof typeof blocks, name: string): Rgb {
  const found = new RegExp(`--${name}: (#[0-9a-f]{6})`, "i").exec(css.slice(blocks[theme]));
  assert.ok(found?.[1], `${theme} has no --${name}`);
  return parseHex(found[1]);
}

const mix = (colour: Rgb, under: Rgb): Rgb => {
  const share = typeTintShare / 100;
  return [0, 1, 2].map((at) =>
    Math.round((colour[at] ?? 0) * share + (under[at] ?? 0) * (1 - share)),
  ) as unknown as Rgb;
};

const colours = { ...classColors, black: "#000000", white: "#ffffff", yellow: "#ffff00" };

for (const theme of ["dark", "light"] as const) {
  test(`the type name reads on every class colour in ${theme}`, () => {
    for (const [name, colour] of Object.entries(colours)) {
      const contrast = wcagContrast(
        token(theme, "fg"),
        mix(parseHex(colour), token(theme, "chrome")),
      );
      assert.ok(contrast >= 4.5, `${name} has ${contrast.toFixed(2)}`);
    }
  });

  test(`high and fair certainty read on the card in ${theme}`, () => {
    for (const name of ["fg", "fg-dim"]) {
      assert.ok(wcagContrast(token(theme, name), token(theme, "chrome")) >= 4.5, name);
    }
  });

  test(`low certainty reads in amber in ${theme}`, () => {
    assert.ok(wcagContrast(token(theme, "warn"), token(theme, "chrome")) >= 4.5);
  });
}

test("only unsure and doubtful count as low", () => {
  assert.deepEqual(
    (["confident", "likely", "unsure", "doubtful"] as const).filter(isLowCertainty),
    ["unsure", "doubtful"],
  );
});
