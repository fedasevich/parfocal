import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { csvCell } from "../src/csv-cell.ts";

const source = join(import.meta.dirname, "../src");

test("text that a spreadsheet reads as a formula is guarded like on the server", () => {
  for (const value of ["=1+1", "+1", "-1", "@SUM(A1)", "\tTumor"]) {
    assert.equal(csvCell(value), `'${value}`);
  }
  assert.equal(csvCell("\rTumor"), '"\'\rTumor"');
  assert.equal(csvCell('=HYPERLINK("x","y")'), '"\'=HYPERLINK(""x"",""y"")"');
});

test("numbers, plain text and empty values stay as they are", () => {
  assert.deepEqual(
    [csvCell(-3.5), csvCell(true), csvCell("T1 = a"), csvCell(null)],
    ["-3.5", "true", "T1 = a", ""],
  );
});

test("the web app has one writer of CSV cells", () => {
  const others = readdirSync(source, { recursive: true, encoding: "utf8" }).filter(
    (file) =>
      /\.tsx?$/.test(file) &&
      file !== "csv-cell.ts" &&
      /replace(All)?\((\/"\/g|'"'), ['"`]""/.test(readFileSync(join(source, file), "utf8")),
  );
  assert.deepEqual(others, []);
});
