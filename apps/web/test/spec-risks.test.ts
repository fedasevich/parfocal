import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { stillRisky } from "./spec-risks-allowed.ts";
import { adviceOf, readSpec, risks, risksOf, type SpecFile } from "./spec-risks-scan.ts";

const root = fileURLToPath(new URL("../e2e/", import.meta.url));

const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : null);

const beside = (from: string, path: string) => join(dirname(path), from);

const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((path) =>
  path.endsWith(".ts"),
);

const seen = new Map<string, SpecFile>();

const problems = (path: string) => {
  const found = risksOf(readSpec(join(root, path), read, beside, seen));
  return risks.flatMap((risk) => {
    const count = found[risk] ?? 0;
    const allowed = stillRisky[path]?.[risk] ?? 0;
    if (count > allowed) {
      return [`e2e/${path} has ${count} ${risk}, ${allowed} allowed: ${adviceOf[risk]}`];
    }
    return count < allowed
      ? [`e2e/${path} has ${count} ${risk}, lower its number in spec-risks-allowed.ts`]
      : [];
  });
};

const risksIn = (source: string, others: Record<string, string> = {}) => {
  const all: Record<string, string> = { "sample.spec.ts": source, ...others };
  return risksOf(
    readSpec(
      "sample.spec.ts",
      (path) => all[path] ?? null,
      (from) => from.replace("./", ""),
    ),
  );
};

const inTest = (body: string) => `test("a", async ({ page }) => { ${body} });`;

test("a test without a check is found, and a check in a helper or an imported helper counts", () => {
  assert.deepEqual(risksIn(inTest("await page.goto('/');")), { noCheck: 1 });
  assert.deepEqual(
    risksIn(`async function open(page) { await expect(page).toHaveURL("/"); }
      const go = async (page) => { await open(page); };
      ${inTest("await go(page);")}`),
    {},
  );
  const spec = `import { open } from "./helper.ts"; ${inTest("await open(page);")}`;
  const checked = "export async function open(page) { await expect(page).toHaveURL('/'); }";
  const unchecked = "export async function open(page) { await page.goto('/'); }";
  assert.deepEqual(risksIn(spec, { "helper.ts": checked }), {});
  assert.deepEqual(risksIn(spec, { "helper.ts": unchecked }), { noCheck: 1 });
});

test("a value read once right after an action is found, and a waiting check is not", () => {
  assert.deepEqual(risksIn(inTest("await b.click(); expect(await b.count()).toBe(1);")), {
    readOnce: 1,
  });
  assert.deepEqual(risksIn(inTest("await b.click(); expect(page.url()).toBe('/');")), {
    readOnce: 1,
  });
  assert.deepEqual(risksIn(inTest("await b.click(); await expect(b).toHaveCount(1);")), {});
  assert.deepEqual(risksIn(inTest("await b.click(); expect((await sent).status()).toBe(1);")), {});
  assert.deepEqual(
    risksIn(inTest("await b.click(); await expect.poll(() => b.count()).toBe(1);")),
    {},
  );
  assert.deepEqual(
    risksIn(
      inTest(
        "await expect(async () => { await b.click(); expect(await b.count()).toBe(1); }).toPass();",
      ),
    ),
    {},
  );
});

test("a fixed wait right before a check is found, and one inside a repeated check is not", () => {
  assert.deepEqual(
    risksIn(inTest("await page.waitForTimeout(500); await expect(b).toBeVisible();")),
    {
      waitThenCheck: 1,
    },
  );
  assert.deepEqual(
    risksIn(
      inTest(
        "await expect(async () => { await page.waitForTimeout(9); expect(await b.count()).toBe(1); }).toPass();",
      ),
    ),
    {},
  );
});

test("a check that something is absent right after a page load is found", () => {
  for (const check of ["toHaveCount(0)", "toBeHidden()", "not.toBeVisible()"]) {
    for (const load of ["goto('/')", "reload()"]) {
      assert.deepEqual(risksIn(inTest(`await page.${load}; await expect(b).${check};`)), {
        absentTooSoon: 1,
      });
    }
  }
  assert.deepEqual(
    risksIn(
      inTest("await page.reload(); await expect(a).toBeVisible(); await expect(b).toHaveCount(0);"),
    ),
    {},
  );
  assert.deepEqual(risksIn(inTest("await page.reload(); await expect(b).toHaveCount(2);")), {});
});

test("answers held in a list are found, and one gate for all of them is not", () => {
  assert.deepEqual(
    risksIn(`const free = []; const hold = () => new Promise((resolve) => free.push(resolve));`),
    { heldAnswer: 1 },
  );
  assert.deepEqual(
    risksIn(
      `const free = []; const hold = () => new Promise((resolve) => { free.push(() => resolve()); });`,
    ),
    { heldAnswer: 1 },
  );
  assert.deepEqual(
    risksIn(`let open; const gate = new Promise((resolve) => { open = resolve; });`),
    {},
  );
});

test("two titles that share an output folder are found", () => {
  const body = "async ({ page }) => { await expect(page).toHaveURL('/'); }";
  assert.deepEqual(
    risksIn(`for (const typed of ["A1 C1", "A1/C1"]) test(\`typing \${typed}\`, ${body});`),
    { sameFolder: 1 },
  );
  assert.deepEqual(
    risksIn(`for (const typed of ["A1", "C1"]) test(\`typing \${typed}\`, ${body});`),
    {},
  );
  assert.deepEqual(
    risksIn(
      `test.describe("dark", () => { test("a", ${body}); }); test.describe("light", () => { test("a", ${body}); });`,
    ),
    {},
  );
});

test("no browser test adds a pattern that fails by chance, and the list only shrinks", () => {
  assert.ok(files.length > 400);
  assert.deepEqual(files.flatMap(problems), []);
});

test("every file on the list exists", () => {
  assert.deepEqual(
    Object.keys(stillRisky).filter((path) => !files.includes(path)),
    [],
  );
});
