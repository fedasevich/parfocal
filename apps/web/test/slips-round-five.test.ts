import assert from "node:assert/strict";
import { test } from "node:test";
import { resultSetName } from "../src/screens/viewer/result-set-name.ts";

test("a result set shows its model version once", () => {
  assert.equal(resultSetName("PathoSAM + HoVer-NeXt", "v1.2"), "PathoSAM + HoVer-NeXt v1.2");
  assert.equal(resultSetName("PathoSAM + HoVer-NeXt v1.2", "v1.2"), "PathoSAM + HoVer-NeXt v1.2");
  assert.equal(resultSetName("Imported cells", null), "Imported cells");
});
