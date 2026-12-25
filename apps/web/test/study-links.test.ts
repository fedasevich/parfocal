import assert from "node:assert/strict";
import { test } from "node:test";
import { joinToken } from "../src/study/study-links.ts";

test("only a plain token in the fragment counts as a join token", () => {
  assert.equal(
    joinToken("#abcdefghijklmnopqrstuvwxyz_-0123456789"),
    "abcdefghijklmnopqrstuvwxyz_-0123456789",
  );
  assert.equal(joinToken(""), undefined);
  assert.equal(joinToken("#short"), undefined);
  assert.equal(joinToken("#has space in the token value!!"), undefined);
});
