import assert from "node:assert/strict";
import { test } from "node:test";
import { supportHref } from "../src/upload/ingest-failure.ts";

test("the support link writes to support and names the refused upload", () => {
  assert.equal(
    supportHref("zeiss-czi"),
    "mailto:support@parfocal.eu?subject=Refused%20upload%20zeiss-czi",
  );
});
