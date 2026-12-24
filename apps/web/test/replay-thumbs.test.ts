import assert from "node:assert/strict";
import { test } from "node:test";
import { withStudyThumbs } from "../src/study/trace/replay-thumbs.ts";

const slide = "4c5d2a2c-09e1-4e3b-8647-d237458a0b08";
const event = (src: string) => ({
  type: 3,
  data: { attributes: [{ id: 1, attributes: { src } }] },
});

test("a recorded slide picture is asked for as the moderator and other events stay", () => {
  const shown = withStudyThumbs(event(`https://app.test/api/slides/${slide}/thumbnail`));
  assert.deepEqual(shown, event(`https://app.test/api/tenant/study-slides/${slide}/thumbnail`));
  const other = event(`https://app.test/api/slides/${slide}/tissue`);
  assert.equal(withStudyThumbs(other), other);
});
