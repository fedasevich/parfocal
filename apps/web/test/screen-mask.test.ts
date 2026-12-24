import assert from "node:assert/strict";
import { test } from "node:test";
import { maskAttributes, maskScreenEvent } from "../src/study/trace/screen-mask.ts";

const secret = "Jane Doe 1970-01-01";
const isPrivate = (id: number) => id === 2;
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
  const masked = dump(maskScreenEvent(event, isPrivate));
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
    isPrivate,
  );
  assert.ok(!dump(change).includes("Jane"));
  assert.ok(dump(change).includes("Ready") && dump(change).includes("Saved"));
  const typed = { type: 3, timestamp: 1, data: { source: 5, id: 7, text: secret } };
  assert.ok(!dump(maskScreenEvent(typed, isPrivate)).includes("Jane"));
});

test("events without page content pass through unchanged", () => {
  for (const event of [
    { type: 4, timestamp: 1, data: { href: "/a", width: 10, height: 10 } },
    { type: 3, timestamp: 1, data: { source: 1, positions: [] } },
    { type: 0, timestamp: 1 },
  ])
    assert.equal(maskScreenEvent(event, isPrivate), event);
});
