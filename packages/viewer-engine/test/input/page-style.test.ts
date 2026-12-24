import assert from "node:assert/strict";
import { test } from "node:test";
import { bindViewerInput, type InputTarget } from "../../src/index.ts";

const still: InputTarget = {
  startDrag: () => {},
  dragTo: () => {},
  endDrag: () => {},
  stopMotion: () => {},
  panBy: () => {},
  zoomBy: () => {},
};

function page(overscrollBehavior: string) {
  const root = { style: { overscrollBehavior } };
  const ownerDocument = Object.assign(new EventTarget(), {
    defaultView: new EventTarget(),
    documentElement: root,
    visibilityState: "visible",
  });
  const pane = () =>
    Object.assign(new EventTarget(), {
      ownerDocument,
      style: { setProperty: () => {}, removeProperty: () => {} },
    }) as unknown as HTMLElement;
  return { root, pane };
}

for (const order of ["in the order they were made", "in the reverse order"]) {
  test(`two panes disposed ${order} give the page its own overscroll back`, () => {
    const { root, pane } = page("contain");
    const bindings = [bindViewerInput(pane(), still), bindViewerInput(pane(), still)];
    if (order === "in the reverse order") bindings.reverse();
    bindings[0]?.dispose();
    assert.equal(root.style.overscrollBehavior, "none");
    bindings[1]?.dispose();
    assert.equal(root.style.overscrollBehavior, "contain");
  });
}

test("a pane mounted before the old one goes leaves nothing behind", () => {
  const { root, pane } = page("");
  const old = bindViewerInput(pane(), still);
  const next = bindViewerInput(pane(), still);
  old.dispose();
  old.dispose();
  const last = bindViewerInput(pane(), still);
  next.dispose();
  assert.equal(root.style.overscrollBehavior, "none");
  last.dispose();
  assert.equal(root.style.overscrollBehavior, "");
});
