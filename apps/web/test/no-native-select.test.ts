import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const plugin = fileURLToPath(new URL("../../../scripts/lint/no-native-select.js", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "select-lint-"));
after(() => rmSync(folder, { recursive: true, force: true }));

writeFileSync(
  join(folder, "oxlintrc.json"),
  JSON.stringify({
    categories: { correctness: "off" },
    jsPlugins: [plugin],
    rules: { "parfocal-ui/no-native-select": "error" },
  }),
);

function lint(name: string, source: string) {
  const file = join(folder, name);
  writeFileSync(file, source);
  const run = spawnSync(
    "pnpm",
    ["-s", "oxlint", "--quiet", "-c", join(folder, "oxlintrc.json"), file],
    { cwd: repoRoot, encoding: "utf8" },
  );
  const output = `${run.stdout}\n${run.stderr}`;
  return { status: run.status, found: output.split("no-native-select").length - 1, output };
}

test("a native select element fails the lint", () => {
  const result = lint("bad.tsx", "export const A = () => <select><option>One</option></select>;\n");
  assert.equal(result.status, 1, result.output);
  assert.equal(result.found, 1);
});

test("the Select component passes the lint", () => {
  const result = lint(
    "good.tsx",
    "export const A = ({ Select }: { Select: () => null }) => <Select />;\n",
  );
  assert.equal(result.status, 0, result.output);
});
