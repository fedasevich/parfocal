import assert from "node:assert/strict";
import { test } from "node:test";
import { createSlideSteps, type SlideStep } from "../src/viewer/slide-steps.ts";

const order = ["a", "b", "c", "d"];

function setup(slideId: string) {
  const opened: string[] = [];
  let address = slideId;
  let blocked = false;
  const steps = createSlideSteps({
    slideId,
    open: (next) => {
      opened.push(next);
      if (!blocked) address = next;
    },
    leadsTo: (next) => address === next,
  });
  return {
    steps,
    opened,
    block: (on: boolean) => {
      blocked = on;
    },
    answer: (id: string) =>
      steps.settle({
        slideId: id,
        neighbour: (step: SlideStep) => order[order.indexOf(id) + step],
      }),
  };
}

test("a press waits for the place of the slide and then opens the right one", () => {
  const { steps, opened, answer } = setup("a");
  steps.press(1);
  assert.deepEqual(opened, []);
  answer("a");
  assert.deepEqual(opened, ["b"]);
});

test("three quick presses open three slides, each from its own answer", () => {
  const { steps, opened, answer } = setup("a");
  answer("a");
  steps.press(1);
  steps.press(1);
  steps.press(1);
  assert.deepEqual(opened, ["b"]);
  steps.arrive("b");
  assert.deepEqual(opened, ["b"], "the answer of slide a is not used for slide b");
  answer("b");
  steps.arrive("c");
  answer("c");
  steps.arrive("d");
  answer("d");
  assert.deepEqual(opened, ["b", "c", "d"]);
});

test("a press past the end is dropped and the one after it still counts", () => {
  const { steps, opened, answer } = setup("d");
  steps.press(1);
  steps.press(1);
  steps.press(-1);
  answer("d");
  assert.deepEqual(opened, ["c"]);
});

test("opening another slide by hand drops the presses that wait", () => {
  const { steps, opened, answer } = setup("a");
  steps.press(1);
  steps.arrive("d");
  answer("d");
  assert.deepEqual(opened, []);
});

test("a step that was refused does not block the next press", () => {
  const { steps, opened, answer, block } = setup("a");
  answer("a");
  block(true);
  steps.press(1);
  block(false);
  steps.press(1);
  assert.deepEqual(opened, ["b", "b"]);
});

test("presses do not count while the steps are off", () => {
  const { steps, opened, answer } = setup("a");
  steps.press(1);
  const turnOn = steps.turnOff();
  steps.press(1);
  turnOn();
  answer("a");
  assert.deepEqual(opened, []);
  steps.press(1);
  assert.deepEqual(opened, ["b"]);
});
