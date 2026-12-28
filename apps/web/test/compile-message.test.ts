import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { formatter } from "@lingui/format-po";
import { compileMessage as original } from "@lingui/message-utils/compileMessage";
import { compileMessage } from "../src/i18n/compile-message.ts";

const plain = (compiled: unknown): unknown => JSON.parse(JSON.stringify(compiled));

const texts = async (locale: string): Promise<string[]> => {
  const path = new URL(`../src/locales/${locale}.po`, import.meta.url);
  const catalogue = await formatter({ lineNumbers: false }).parse(await readFile(path, "utf8"), {
    locale,
    sourceLocale: "en",
    filename: path.pathname,
  });
  return Object.values(catalogue).flatMap(({ message, translation }) =>
    [message, translation].filter((text): text is string => Boolean(text)),
  );
};

test("every text of the app compiles to what the full parser makes of it", async (context) => {
  context.mock.method(console, "error", () => undefined);
  for (const locale of ["en", "cs", "en-XA"]) {
    const all = await texts(locale);
    assert.ok(all.length > 1000);
    for (const text of all)
      assert.deepEqual(plain(compileMessage(text)), plain(original(text)), text);
  }
});

test("quotes, nested choices and exact numbers read like the full parser reads them", () => {
  for (const text of [
    "",
    "It's {name}'s slide",
    "Write '{'name'}' as it is",
    "A '{quoted ''part'''}' here",
    "{n, plural, =0 {none} one {# of {total}} other {# '#' of {total}}}",
    "{who, select, me {{n, plural, one {# of mine} other {# of mine}}} other {theirs # here}}",
    "{n, selectordinal, one {#st} two {#nd} other {#th}}",
    "Item # {n}",
    "<0>{name}</0> and <1/>",
    '{ "kind": { "is": 1 } } for {name}',
    "{ n , plural , one { # } other { ## } }",
    "Lines\n{name}\n'{'\n",
  ]) {
    assert.deepEqual(plain(compileMessage(text)), plain(original(text)), text);
  }
});

test("a text is read once", () => {
  assert.equal(compileMessage("Once {name}"), compileMessage("Once {name}"));
});

test("a text that cannot be read is shown as it is and reported", (context) => {
  const reported = context.mock.method(console, "error", () => undefined);
  for (const text of [
    "{n, number}",
    "{n",
    "{n, plural, offset:1 other {#}}",
    "{n, plural, one {}",
  ]) {
    assert.deepEqual(compileMessage(text), [text]);
  }
  assert.equal(reported.mock.callCount(), 4);
});
