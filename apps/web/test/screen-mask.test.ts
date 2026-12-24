import assert from "node:assert/strict";
import { test } from "node:test";
import { maskAttributes, maskScreenEvent } from "../src/study/trace/screen-mask.ts";
import { maskAddress } from "../src/study/trace/trace-model.ts";
import { createTypedText } from "../src/study/trace/typed-text.ts";

const secret = "Jane Doe 1970-01-01";
const rules = {
  isPrivate: (id: number) => id === 2,
  isSlideCanvas: (id: number) => id === 20,
  hideTyped: (text: string) => text.replaceAll("typed words", "•••"),
};
const dump = (value: unknown) => JSON.stringify(value);

const everyAttribute = Object.fromEntries(
  [
    "title",
    "aria-label",
    "aria-description",
    "placeholder",
    "alt",
    "value",
    "id",
    "name",
    "data-value",
    "data-anything-new",
    "href",
    "src",
    "srcset",
    "rr_dataURL",
  ].map((name) => [name, secret]),
);

const attributes = {
  ...everyAttribute,
  class: "text-fg",
  "aria-hidden": "true",
  style: `--name: ${secret}; width: 10px; content: "${secret}"`,
};

test("no attribute of a private element carries its text", () => {
  const masked = maskAttributes(attributes);
  assert.ok(!dump(masked).includes("Jane"));
  assert.ok(!dump(masked).includes("1970"));
  assert.equal(masked["class"], "text-fg");
  assert.equal(masked["aria-hidden"], "true");
  assert.match(String(masked["style"]), /width: 10px/);
  assert.ok(
    !dump(maskAttributes({ style: { "--name": secret, content: `"${secret}"` } })).includes("Jane"),
  );
});

test("a full snapshot masks a private element and everything inside it", () => {
  const event = {
    type: 2,
    timestamp: 1,
    data: {
      node: {
        id: 1,
        childNodes: [
          {
            id: 2,
            attributes,
            childNodes: [
              { id: 3, textContent: secret },
              { id: 4, attributes: { title: secret }, childNodes: [] },
            ],
          },
          { id: 5, attributes: { title: "Open the slide" }, childNodes: [] },
        ],
      },
    },
  };
  const masked = dump(maskScreenEvent(event, rules));
  assert.ok(!masked.includes("Jane"));
  assert.ok(masked.includes("Open the slide"));
  assert.ok(dump(event).includes("Jane"));
});

test("later changes and typed text of a private element are masked", () => {
  const change = maskScreenEvent(
    {
      type: 3,
      timestamp: 1,
      data: {
        source: 0,
        adds: [{ parentId: 2, node: { id: 9, attributes: { title: secret }, childNodes: [] } }],
        texts: [
          { id: 2, value: secret },
          { id: 5, value: "Ready" },
        ],
        attributes: [
          { id: 2, attributes: { title: secret } },
          { id: 5, attributes: { title: "Saved" } },
        ],
      },
    },
    rules,
  );
  assert.ok(!dump(change).includes("Jane"));
  assert.ok(dump(change).includes("Ready") && dump(change).includes("Saved"));
  const typed = { type: 3, timestamp: 1, data: { source: 5, id: 7, text: secret } };
  assert.ok(!dump(maskScreenEvent(typed, rules)).includes("Jane"));
});

test("events without page content pass through unchanged", () => {
  for (const event of [
    { type: 3, timestamp: 1, data: { source: 1, positions: [] } },
    { type: 0, timestamp: 1 },
  ])
    assert.equal(maskScreenEvent(event, rules), event);
});

test("pictures are kept only from the slide canvas", () => {
  const frame = (id: number) => ({ type: 3, timestamp: 1, data: { source: 9, id, commands: [] } });
  const slide = frame(20);
  assert.equal(maskScreenEvent(slide, rules), slide);
  assert.equal(maskScreenEvent(frame(21), rules), undefined);
  const webp = "data:image/webp;base64,UklGRg==";
  const attributes = {
    rr_dataURL: webp,
    src: webp,
    style: `background: url("${webp}")`,
    alt: "Overview",
  };
  const shown = dump([
    maskScreenEvent(
      { type: 2, timestamp: 1, data: { node: { id: 1, attributes, childNodes: [] } } },
      rules,
    ),
    maskScreenEvent(
      {
        type: 3,
        timestamp: 1,
        data: { source: 0, adds: [], texts: [], attributes: [{ id: 5, attributes }] },
      },
      rules,
    ),
    maskScreenEvent({ type: 3, timestamp: 1, data: { source: 13, set: { value: webp } } }, rules),
  ]);
  assert.ok(!shown.includes("UklGRg"));
  assert.ok(shown.includes("Overview"));
});

test("typed words are hidden where the page repeats them and in addresses", () => {
  const shown = dump([
    maskScreenEvent(
      {
        type: 2,
        timestamp: 1,
        data: {
          node: {
            id: 1,
            attributes: { title: "typed words", class: "typed words", href: "/s?q=typed&tab=x" },
            childNodes: [{ id: 5, textContent: "Nothing matches typed words" }],
          },
        },
      },
      rules,
    ),
    maskScreenEvent(
      {
        type: 3,
        timestamp: 1,
        data: { source: 0, texts: [{ id: 5, value: "All of typed words" }] },
      },
      rules,
    ),
    maskScreenEvent({ type: 4, timestamp: 1, data: { href: "/search?q=typed+words" } }, rules),
  ]);
  assert.equal(shown.split("typed words").length, 2);
  assert.ok(shown.includes("Nothing matches •••") && shown.includes("All of •••"));
  assert.ok(shown.includes("/s?q=•&tab=x") && shown.includes("/search?q=•"));
});

test("typed text is remembered as it was finished, not letter by letter", () => {
  const typed = createTypedText();
  const field = {};
  for (const value of ["t", "th", "the", "the ", "the Jane"]) typed.type(field, value);
  assert.equal(typed.hide("the report of the Jane"), "the report of ••• ••••");
  typed.type(field, "");
  typed.type(field, "ab");
  assert.equal(typed.hide("ab, the Jane"), "ab, ••• ••••");
  assert.equal(typed.hide("No Ann Lee", "?q=Ann+Lee"), "No ••• •••");
});

test("a typed search leaves the address and a slide link stays", () => {
  assert.equal(maskAddress("/search?scope=all&q=Jane%20Doe#x"), "/search?scope=all&q=•#x");
  assert.equal(maskAddress("/projects/1?taskq=Jane&tab=tasks"), "/projects/1?taskq=•&tab=tasks");
  assert.equal(maskAddress("/projects/1/slides/2?with=3"), "/projects/1/slides/2?with=3");
});
